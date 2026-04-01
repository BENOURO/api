import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Subscription, SubscriptionDocument } from '../schemas/subscription.schema';

export type StripeSubscriptionPatch = {
  stripeCustomerId?: string;
  status?: string;
  planId?: string;
  priceId?: string;
  currentPeriodEnd?: Date;
  cancelAtPeriodEnd?: boolean;
};

@Injectable()
export class SubscriptionsService {
  constructor(
    @InjectModel(Subscription.name)
    private readonly subscriptionModel: Model<SubscriptionDocument>,
  ) {}

  findByStripeSubscriptionId(stripeSubscriptionId: string): Promise<SubscriptionDocument | null> {
    return this.subscriptionModel.findOne({ stripeSubscriptionId }).exec();
  }

  findLatestByUserId(userId: string): Promise<SubscriptionDocument | null> {
    return this.subscriptionModel
      .findOne({ userId: new Types.ObjectId(userId) })
      .sort({ createdAt: -1 })
      .exec();
  }

  async upsertByStripeSubscriptionId(
    stripeSubscriptionId: string,
    userId: string,
    patch: StripeSubscriptionPatch,
  ): Promise<SubscriptionDocument> {
    const now = new Date();

    return this.subscriptionModel
      .findOneAndUpdate(
        { stripeSubscriptionId },
        {
          $setOnInsert: {
            stripeSubscriptionId,
            userId: new Types.ObjectId(userId),
            createdAt: now,
          },
          $set: {
            ...patch,
            updatedAt: now,
          },
        },
        { new: true, upsert: true },
      )
      .exec();
  }

  async updateByStripeSubscriptionId(
    stripeSubscriptionId: string,
    patch: StripeSubscriptionPatch,
  ): Promise<SubscriptionDocument | null> {
    const now = new Date();
    return this.subscriptionModel
      .findOneAndUpdate(
        { stripeSubscriptionId },
        { $set: { ...patch, updatedAt: now } },
        { new: true },
      )
      .exec();
  }
}
