import {
  Controller,
  Get,
  NotFoundException,
  Param,
  Query,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { ScreenshotsService } from '../services/screenshots.service';

type AuthedRequest = Request & { user?: { id?: string } };

@UseGuards(JwtAuthGuard)
@Controller('screenshots')
export class ScreenshotsController {
  constructor(private readonly screenshotsService: ScreenshotsService) {}

  private getUserId(req: AuthedRequest): string {
    const userId = req.user?.id;
    if (!userId) throw new UnauthorizedException();
    return userId;
  }

  @Get()
  async list(
    @Req() req: AuthedRequest,
    @Query('cameraId') cameraId?: string,
    @Query('limit') limit?: string,
  ) {
    const userId = this.getUserId(req);
    const safeCameraId = typeof cameraId === 'string' && cameraId.trim() ? cameraId.trim() : undefined;
    const safeLimit = typeof limit === 'string' ? Number(limit) : undefined;
    return this.screenshotsService.listForUser(userId, { cameraId: safeCameraId, limit: safeLimit });
  }

  @Get(':id/file')
  async viewFile(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const userId = this.getUserId(req);
    const record = await this.screenshotsService.getForUser(userId, id);
    if (!record?.filePath) throw new NotFoundException();

    const absPath = this.screenshotsService.resolveAndValidateFilePath(record.filePath);
    res.setHeader('Content-Type', 'image/jpeg');
    // Inline display.
    return res.sendFile(absPath);
  }
}
