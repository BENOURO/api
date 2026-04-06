import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { join } from 'path';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { RoomsModule } from './modules/rooms/rooms.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { DevicesModule } from './modules/devices/devices.module';
import { HistoryModule } from './modules/history/history.module';
import { WebhooksModule } from './modules/webhooks/webhooks.module';
import { BillingModule } from './modules/billing/billing.module';
import { SubscriptionsModule } from './modules/subscriptions/subscriptions.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [join(process.cwd(), '.env'), join(__dirname, '..', '.env')],
    }),
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        uri: (() => {
          const uri = configService.get<string>('MONGODB_URI');
          if (!uri) {
            throw new Error('MONGODB_URI is not set. Configure it (env var or .env) before starting the API.');
          }
          return uri;
        })(),
      }),
    }),
    UsersModule,
    AuthModule,
    RoomsModule,
    NotificationsModule,
    HistoryModule,
    DevicesModule,
    WebhooksModule,
    BillingModule,
    SubscriptionsModule,
  ],
})
export class AppModule {}
