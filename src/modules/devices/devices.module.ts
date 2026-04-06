import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { HistoryModule } from '../history/history.module';
import { DevicesController } from './controllers/devices.controller';
import { Device, DeviceSchema } from './schemas/device.schema';
import { DevicesService } from './services/devices.service';

@Module({
  imports: [HistoryModule, MongooseModule.forFeature([{ name: Device.name, schema: DeviceSchema }])],
  controllers: [DevicesController],
  providers: [DevicesService],
  exports: [DevicesService],
})
export class DevicesModule {}
