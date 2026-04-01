import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import { UsersService } from '../../users/services/users.service';
import type { PlanId } from '../dto/create-checkout-session.dto';

@Injectable()
export class BillingService {
  constructor(
    private readonly configService: ConfigService,
    private readonly usersService: UsersService,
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
}
