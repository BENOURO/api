import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import { UsersService } from '../../users/services/users.service';
import type { PlanId } from '../dto/create-checkout-session.dto';
import { SubscriptionsService } from '../../subscriptions/services/subscriptions.service';

@Injectable()
export class BillingService {
  constructor(
    private readonly configService: ConfigService,
    private readonly usersService: UsersService,
    private readonly subscriptionsService: SubscriptionsService,
  ) {}

  private getStripeClient(): Stripe {
    const secretKey = this.configService.get<string>('STRIPE_SECRET_KEY');
    if (!secretKey) {
      throw new BadRequestException('STRIPE_SECRET_KEY is not configured');
    }
    return new Stripe(secretKey);
  }

  private getClientUrl(): string {
    const clientUrl = this.configService.get<string>('CLIENT_URL');
    if (!clientUrl) {
      throw new BadRequestException('CLIENT_URL is not configured');
    }
    return clientUrl.replace(/\/+$/, '');
  }

  private getPriceId(planId: PlanId): string {
    const envKeyByPlan: Record<PlanId, string> = {
      basic: 'STRIPE_PRICE_BASIC',
      'premium-plus': 'STRIPE_PRICE_PREMIUM_PLUS',
      'extended-pro': 'STRIPE_PRICE_EXTENDED_PRO',
    };

    const envKey = envKeyByPlan[planId];
    const priceId = this.configService.get<string>(envKey);
    if (!priceId) {
      throw new BadRequestException(`${envKey} is not configured`);
    }
    return priceId;
  }

  private getPlanIdFromPriceId(priceId: string | undefined): PlanId | undefined {
    if (!priceId) return undefined;

    const mappings: Array<{ planId: PlanId; envKey: string }> = [
      { planId: 'basic', envKey: 'STRIPE_PRICE_BASIC' },
      { planId: 'premium-plus', envKey: 'STRIPE_PRICE_PREMIUM_PLUS' },
      { planId: 'extended-pro', envKey: 'STRIPE_PRICE_EXTENDED_PRO' },
    ];

    for (const mapping of mappings) {
      const configured = this.configService.get<string>(mapping.envKey);
      if (configured && configured === priceId) return mapping.planId;
    }
    return undefined;
  }

  async createSubscriptionCheckoutSession(userId: string, planId: PlanId): Promise<{ url: string }> {
    if (!userId) {
      throw new UnauthorizedException();
    }

    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new UnauthorizedException();
    }

    const stripe = this.getStripeClient();
    const clientUrl = this.getClientUrl();
    const priceId = this.getPriceId(planId);

    let customerId = user.stripeCustomerId;

    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        name: `${user.firstName} ${user.lastName}`.trim(),
        metadata: { userId },
      });
      customerId = customer.id;

      await this.usersService.updateStripeBilling(userId, {
        stripeCustomerId: customerId,
      });
    }

    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer: customerId,
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${clientUrl}/dashboard/subscription?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${clientUrl}/dashboard/subscription?checkout=cancel`,
      client_reference_id: userId,
      metadata: {
        userId,
        planId,
      },
      subscription_data: {
        metadata: {
          userId,
          planId,
        },
      },
    });

    const url = session.url;
    if (!url) {
      throw new BadRequestException('Stripe Checkout session has no URL');
    }

    return { url };
  }

  async syncCheckoutSession(userId: string, sessionId: string): Promise<{ synced: boolean }> {
    const normalizedSessionId = (sessionId ?? '').trim();
    if (!normalizedSessionId) {
      throw new BadRequestException('Missing sessionId');
    }

    const stripe = this.getStripeClient();

    const session = (await stripe.checkout.sessions.retrieve(normalizedSessionId)) as Stripe.Checkout.Session;

    if (session.mode !== 'subscription') {
      throw new BadRequestException('Checkout session is not a subscription');
    }

    const sessionUserId = session.metadata?.['userId'];
    const clientRef = typeof session.client_reference_id === 'string' ? session.client_reference_id : undefined;
    if (sessionUserId && sessionUserId !== userId) {
      throw new UnauthorizedException();
    }
    if (!sessionUserId && clientRef && clientRef !== userId) {
      throw new UnauthorizedException();
    }

    const subscriptionId =
      typeof session.subscription === 'string'
        ? session.subscription
        : typeof (session.subscription as any)?.id === 'string'
          ? (session.subscription as any).id
          : null;
    const customerId = typeof session.customer === 'string' ? session.customer : null;

    if (!subscriptionId) {
      throw new BadRequestException('Checkout session has no subscription');
    }

    const subscription = (await stripe.subscriptions.retrieve(subscriptionId)) as unknown as Stripe.Subscription;

    const status = subscription.status;
    const anySub = subscription as any;
    const unix = anySub?.current_period_end;
    const currentPeriodEnd = typeof unix === 'number' ? new Date(unix * 1000) : undefined;
    const cancelAtPeriodEnd = typeof anySub?.cancel_at_period_end === 'boolean' ? anySub.cancel_at_period_end : undefined;

    const price = anySub?.items?.data?.[0]?.price;
    const priceId = typeof price?.id === 'string' ? price.id : undefined;
    const priceUnitAmount = typeof price?.unit_amount === 'number' ? price.unit_amount : undefined;
    const priceCurrency = typeof price?.currency === 'string' ? price.currency : undefined;
    const priceInterval = typeof price?.recurring?.interval === 'string' ? price.recurring.interval : undefined;
    const priceIntervalCount = typeof price?.recurring?.interval_count === 'number' ? price.recurring.interval_count : undefined;

    const planIdFromSession = session.metadata?.['planId'];
    const planIdFromSub = (subscription as any)?.metadata?.planId;
    const inferredPlanId = this.getPlanIdFromPriceId(priceId);
    const planId =
      (typeof planIdFromSession === 'string' && planIdFromSession ? planIdFromSession : undefined) ??
      (typeof planIdFromSub === 'string' && planIdFromSub ? planIdFromSub : undefined) ??
      inferredPlanId;

    await this.subscriptionsService.upsertByStripeSubscriptionId(subscriptionId, userId, {
      stripeCustomerId: customerId ?? undefined,
      status,
      planId,
      priceId,
      priceUnitAmount,
      priceCurrency,
      priceInterval,
      priceIntervalCount,
      currentPeriodEnd,
      cancelAtPeriodEnd,
    });

    await this.usersService.updateStripeBilling(userId, {
      stripeCustomerId: customerId ?? undefined,
      stripeSubscriptionId: subscriptionId,
      subscriptionStatus: status,
      currentPlanId: planId,
      currentPeriodEnd,
    });

    // Enforce a single Stripe subscription per user.
    // Safe to do here because this method runs after a successful Checkout.
    if (customerId) {
      try {
        const list = await stripe.subscriptions.list({ customer: customerId, status: 'all', limit: 100 });
        const userIdStr = String(userId);

        for (const s of list.data ?? []) {
          if (!s?.id || s.id === subscriptionId) continue;

          const metaUserId = typeof (s as any)?.metadata?.userId === 'string' ? (s as any).metadata.userId : '';
          if (metaUserId !== userIdStr) continue;

          const sStatus = (s as any)?.status;
          if (sStatus === 'canceled' || sStatus === 'incomplete_expired') continue;

          try {
            await stripe.subscriptions.cancel(s.id);
          } catch {
            // Ignore cancellation errors (already canceled, not found, etc.).
          }

          try {
            await this.subscriptionsService.updateByStripeSubscriptionId(s.id, {
              status: 'canceled',
              cancelAtPeriodEnd: false,
            });
          } catch {
            // Ignore local sync errors.
          }
        }
      } catch {
        // Ignore Stripe list errors.
      }
    }

    return { synced: true };
  }
}
