import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import type { Response } from 'express';
import { JwtSubscriptionGuard } from '../../auth/guards/jwt-subscription.guard';
import { CreateRecordingDto } from '../dto/create-recording.dto';
import { StartRecordingDto } from '../dto/start-recording.dto';
import { StopRecordingDto } from '../dto/stop-recording.dto';
import type { RecordingMode } from '../schemas/recording.schema';
import { RecordingsService } from '../services/recordings.service';
import { RecordingJobsService } from '../services/recording-jobs.service';

type AuthedRequest = Request & { user?: { id?: string } };

@UseGuards(JwtSubscriptionGuard)
@Controller('recordings')
export class RecordingsController {
  constructor(
    private readonly recordingsService: RecordingsService,
    private readonly recordingJobsService: RecordingJobsService,
  ) {}

  private getUserId(req: AuthedRequest): string {
    const userId = req.user?.id;
    if (!userId) throw new UnauthorizedException();
    return userId;
  }

  @Get()
  async list(
    @Req() req: AuthedRequest,
    @Query('mode') mode?: RecordingMode,
    @Query('cameraId') cameraId?: string,
  ) {
    const userId = this.getUserId(req);
    const safeMode = mode === 'detection' || mode === 'manual' || mode === 'scheduled' ? mode : undefined;
    const safeCameraId = typeof cameraId === 'string' && cameraId.trim() ? cameraId.trim() : undefined;
    return this.recordingsService.listForUser(userId, { mode: safeMode, cameraId: safeCameraId });
  }

  @Post('start')
  async start(@Req() req: AuthedRequest, @Body() dto: StartRecordingDto) {
    const userId = this.getUserId(req);
    return this.recordingJobsService.start(userId, dto);
  }

  @Post('stop')
  async stop(@Req() req: AuthedRequest, @Body() dto: StopRecordingDto) {
    const userId = this.getUserId(req);
    return this.recordingJobsService.stop(userId, dto.sessionId);
  }

  @Get(':id/file')
  async downloadFile(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const userId = this.getUserId(req);
    const record = await this.recordingsService.getForUser(userId, id);
    if (!record?.filePath) throw new NotFoundException();

    const absPath = this.recordingJobsService.resolveAndValidateFilePath(record.filePath);
    return res.download(absPath);
  }

  @Post()
  async create(@Req() req: AuthedRequest, @Body() dto: CreateRecordingDto) {
    const userId = this.getUserId(req);
    return this.recordingsService.createForUser(userId, dto);
  }
}
