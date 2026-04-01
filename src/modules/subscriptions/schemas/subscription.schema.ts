import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type SubscriptionDocument = HydratedDocument<Subscription> & {
  createdAt: Date;
  updatedAt: Date;
};

@Schema({ timestamps: true })
export class Subscription {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ required: true, unique: true, index: true })
  stripeSubscriptionId: string;

  @Prop({ required: false, index: true })
  stripeCustomerId?: string;

  @Prop({ required: false })
  status?: string;

  @Prop({ required: false })
  planId?: string;

  @Prop({ required: false })
  priceId?: string;

  @Prop({ required: false })
  currentPeriodEnd?: Date;

  @Prop({ required: false })
  cancelAtPeriodEnd?: boolean;
}

export const SubscriptionSchema = SchemaFactory.createForClass(Subscription);
