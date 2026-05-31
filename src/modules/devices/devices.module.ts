import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { HistoryModule } from '../history/history.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { DevicesController } from './controllers/devices.controller';
import { Device, DeviceSchema } from './schemas/device.schema';
import { DeviceReading, DeviceReadingSchema } from './schemas/device-reading.schema';
import { DevicesService } from './services/devices.service';
import { MqttIngestService } from './iot/mqtt/mqtt-ingest.service';

@Module({
  imports: [
    AuthModule,
    HistoryModule,
    NotificationsModule,
    MongooseModule.forFeature([
      { name: Device.name, schema: DeviceSchema },
      { name: DeviceReading.name, schema: DeviceReadingSchema },
    ]),
  ],
  controllers: [DevicesController],
  providers: [DevicesService, MqttIngestService],
  exports: [DevicesService],
})
export class DevicesModule {}
