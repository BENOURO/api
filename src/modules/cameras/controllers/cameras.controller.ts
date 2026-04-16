import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CreateCameraDto } from '../dto/create-camera.dto';
import { UpdateCameraDto } from '../dto/update-camera.dto';
import { CamerasService } from '../services/cameras.service';

type AuthedRequest = Request & { user?: { id?: string } };

@UseGuards(JwtAuthGuard)
@Controller('cameras')
export class CamerasController {
  constructor(private readonly camerasService: CamerasService) {}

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
}
