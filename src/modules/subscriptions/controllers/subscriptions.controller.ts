import { BadRequestException, Body, Controller, Delete, Get, Param, Post, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { AddSubscriptionMemberDto } from '../dto/add-subscription-member.dto';
import { SubscriptionsService } from '../services/subscriptions.service';
import type { SubscriptionMemberRole } from '../schemas/subscription.schema';

type AuthedRequest = Request & { user?: { id?: string } };

type SubscriptionMemberRecord = {
  fullName: string;
  email: string;
  role: SubscriptionMemberRole;
  isActive: boolean;
  addedAt: string;
};

type SubscriptionMeRecord = {
  status?: string;
  planId?: string;
  priceId?: string;
  priceUnitAmount?: number;
  priceCurrency?: string;
  priceInterval?: string;
  priceIntervalCount?: number;
  currentPeriodEnd?: string;
  cancelAtPeriodEnd?: boolean;
  members: SubscriptionMemberRecord[];
};

function toMemberRecord(m: any): SubscriptionMemberRecord {
  return {
    fullName: typeof m?.fullName === 'string' ? m.fullName : '',
    email: typeof m?.email === 'string' ? m.email : '',
    role: m?.role as SubscriptionMemberRole,
    isActive: !!m?.isActive,
    addedAt: m?.addedAt instanceof Date ? m.addedAt.toISOString() : new Date(0).toISOString(),
  };
}

function toMeRecord(sub: any): SubscriptionMeRecord {
  const rawMembers = Array.isArray(sub?.members) ? sub.members : [];
  return {
    status: typeof sub?.status === 'string' ? sub.status : undefined,
    planId: typeof sub?.planId === 'string' ? sub.planId : undefined,
    priceId: typeof sub?.priceId === 'string' ? sub.priceId : undefined,
    priceUnitAmount: typeof sub?.priceUnitAmount === 'number' ? sub.priceUnitAmount : undefined,
    priceCurrency: typeof sub?.priceCurrency === 'string' ? sub.priceCurrency : undefined,
    priceInterval: typeof sub?.priceInterval === 'string' ? sub.priceInterval : undefined,
    priceIntervalCount: typeof sub?.priceIntervalCount === 'number' ? sub.priceIntervalCount : undefined,
    currentPeriodEnd: sub?.currentPeriodEnd instanceof Date ? sub.currentPeriodEnd.toISOString() : undefined,
    cancelAtPeriodEnd: typeof sub?.cancelAtPeriodEnd === 'boolean' ? sub.cancelAtPeriodEnd : undefined,
    members: rawMembers.map(toMemberRecord),
  };
}

@UseGuards(JwtAuthGuard)
@Controller('subscriptions')
export class SubscriptionsController {
  constructor(private readonly subscriptionsService: SubscriptionsService) {}

  private getUserId(req: AuthedRequest): string {
    const userId = req.user?.id;
    if (!userId) throw new UnauthorizedException();
    return userId;
  }

  @Get('me')
  async me(@Req() req: AuthedRequest): Promise<{ subscription: SubscriptionMeRecord | null }> {
    const userId = this.getUserId(req);
    const sub = await this.subscriptionsService.findLatestByUserId(userId);
    return { subscription: sub ? toMeRecord(sub.toObject()) : null };
  }

  @Post('me/members')
  async addMember(@Req() req: AuthedRequest, @Body() dto: AddSubscriptionMemberDto) {
    const userId = this.getUserId(req);

    const fullName = dto.fullName.trim();
    const email = dto.email.trim().toLowerCase();
    if (!fullName || !email) throw new BadRequestException('Invalid member input');

    const updated = await this.subscriptionsService.addMemberForUser(userId, {
      fullName,
      email,
      role: dto.role,
    });

    return { subscription: toMeRecord(updated.toObject()) };
  }

  @Delete('me/members/:email')
  async removeMember(@Req() req: AuthedRequest, @Param('email') emailParam: string) {
    const userId = this.getUserId(req);

    const email = (emailParam ?? '').trim().toLowerCase();
    if (!email || !email.includes('@')) throw new BadRequestException('Invalid member input');

    const updated = await this.subscriptionsService.removeMemberForUser(userId, email);
    return { subscription: toMeRecord(updated.toObject()) };
  }
}
