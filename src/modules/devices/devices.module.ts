import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { HistoryModule } from '../history/history.module';
import { DevicesController } from './controllers/devices.controller';
import { IotController } from './controllers/iot.controller';
import { Device, DeviceSchema } from './schemas/device.schema';
import { DeviceReading, DeviceReadingSchema } from './schemas/device-reading.schema';
import { DevicesService } from './services/devices.service';

@Module({
  imports: [
    HistoryModule,
    MongooseModule.forFeature([
      { name: Device.name, schema: DeviceSchema },
      { name: DeviceReading.name, schema: DeviceReadingSchema },
    ]),
  ],
  controllers: [DevicesController, IotController],
  providers: [DevicesService],
  exports: [DevicesService],
})
export class DevicesModule {}
