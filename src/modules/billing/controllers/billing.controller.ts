import { Body, Controller, Post, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { BillingService } from '../services/billing.service';
import { CreateCheckoutSessionDto } from '../dto/create-checkout-session.dto';

@Controller('billing')
export class BillingController {
  constructor(private readonly billingService: BillingService) {}

  @UseGuards(JwtAuthGuard)
  @Post('checkout-session')
  async createCheckoutSession(@Req() req: Request, @Body() dto: CreateCheckoutSessionDto) {
    const userId = (req.user as { id?: string } | undefined)?.id;
    if (!userId) {
      throw new UnauthorizedException();
    }

    return this.billingService.createSubscriptionCheckoutSession(userId, dto.planId);
  }
}
