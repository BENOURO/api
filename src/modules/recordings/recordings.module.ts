import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { CamerasModule } from '../cameras/cameras.module';
import { RecordingsController } from './controllers/recordings.controller';
import { Recording, RecordingSchema } from './schemas/recording.schema';
import { RecordingsService } from './services/recordings.service';
import { RecordingJobsService } from './services/recording-jobs.service';

@Module({
  imports: [AuthModule, MongooseModule.forFeature([{ name: Recording.name, schema: RecordingSchema }]), CamerasModule],
  controllers: [RecordingsController],
  providers: [RecordingsService, RecordingJobsService],
  exports: [RecordingsService],
})
export class RecordingsModule {}
