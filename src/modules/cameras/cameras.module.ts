import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CamerasController } from './controllers/cameras.controller';
import { Camera, CameraSchema } from './schemas/camera.schema';
import { CamerasService } from './services/cameras.service';

@Module({
  imports: [MongooseModule.forFeature([{ name: Camera.name, schema: CameraSchema }])],
  controllers: [CamerasController],
  providers: [CamerasService],
  exports: [CamerasService],
})
export class CamerasModule {}
