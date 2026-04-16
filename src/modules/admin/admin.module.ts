import { Module } from '@nestjs/common';
import { AdminController } from './controllers/admin.controller';
import { UsersModule } from '../users/users.module';
import { DevicesModule } from '../devices/devices.module';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';
import { ComplaintsModule } from '../complaints/complaints.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [UsersModule, DevicesModule, SubscriptionsModule, ComplaintsModule, AuthModule],
  controllers: [AdminController],
})
export class AdminModule {}
