import { IsEmail, IsIn, IsString, MaxLength, MinLength } from 'class-validator';
import type { SubscriptionMemberRole } from '../schemas/subscription.schema';

const ROLES: readonly SubscriptionMemberRole[] = ['spouse', 'child', 'parent', 'guest'] as const;

export class AddSubscriptionMemberDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  fullName: string;

  @IsEmail()
  @MaxLength(254)
  email: string;

  @IsString()
  @IsIn(ROLES)
  role: SubscriptionMemberRole;
}
