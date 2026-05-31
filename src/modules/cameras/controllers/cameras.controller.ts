import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { isValidObjectId } from 'mongoose';
import { JwtSubscriptionGuard } from '../../auth/guards/jwt-subscription.guard';
import { CreateCameraDto } from '../dto/create-camera.dto';
import { UpdateCameraDto } from '../dto/update-camera.dto';
import { CamerasService } from '../services/cameras.service';
import { MjpegRelayService } from '../services/mjpeg-relay.service';

type AuthedRequest = Request & { user?: { id?: string } };

@UseGuards(JwtSubscriptionGuard)
@Controller('cameras')
export class CamerasController {
  constructor(
    private readonly camerasService: CamerasService,
    private readonly relayService: MjpegRelayService,
  ) {}

  private getUserId(req: AuthedRequest): string {
    const userId = req.user?.id;
    if (!userId) throw new UnauthorizedException();
    return userId;
  }

  @Get()
  async list(@Req() req: AuthedRequest) {
    const userId = this.getUserId(req);
    return this.camerasService.listForUser(userId);
  }

  @Post()
  async create(@Req() req: AuthedRequest, @Body() dto: CreateCameraDto) {
    const userId = this.getUserId(req);
    return this.camerasService.createForUser(userId, dto);
  }

  @Patch(':id')
  async update(@Req() req: AuthedRequest, @Param('id') id: string, @Body() dto: UpdateCameraDto) {
    const userId = this.getUserId(req);
    const updated = await this.camerasService.updateForUser(userId, id, dto);
    if (!updated) throw new NotFoundException();
    return updated;
  }

  @Get(':id/stream')
  async stream(@Req() req: AuthedRequest, @Param('id') id: string, @Res() res: Response) {
    const userId = this.getUserId(req);

    const camera = isValidObjectId(id) ? await this.camerasService.getForUser(userId, id) : null;
    const streamUrl = (camera?.streamUrl ?? '').trim() || (process.env.ESP32_STREAM_URL ?? '').trim();
    if (!streamUrl) throw new NotFoundException('Camera streamUrl is not configured');
    this.relayService.attach(streamUrl, res);
  }
}
