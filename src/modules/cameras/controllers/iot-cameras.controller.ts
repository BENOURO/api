import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Headers,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { randomUUID } from 'crypto';
import { mkdirSync } from 'fs';
import { diskStorage } from 'multer';
import { join, resolve } from 'path';
import { ScreenshotsService } from '../services/screenshots.service';
import { resolveUploadsDir } from '../../../common/utils/uploads-dir';

type MulterUploadedFile = {
  path?: string;
  size?: number;
  mimetype?: string;
  originalname?: string;
  filename?: string;
};

function safeFilename(value: string): string {
  return String(value ?? '').replace(/[^a-zA-Z0-9._-]/g, '_');
}

function screenshotsRootDir(): string {
  return resolveUploadsDir('screenshots');
}

@Controller('iot')
export class IotCamerasController {
  constructor(private readonly screenshotsService: ScreenshotsService) {}

  private getEnv(requiredKey: string, legacyKey?: string): string {
    const value = process.env[requiredKey] ?? (legacyKey ? process.env[legacyKey] : undefined);
    if (!value) {
      const keys = legacyKey ? `${requiredKey} (or legacy ${legacyKey})` : requiredKey;
      throw new ForbiddenException(`${keys} is not configured`);
    }
    return value;
  }

  @Post('camera/screenshot')
  @UseInterceptors(
    FileInterceptor('photo', {
      storage: diskStorage({
        destination: (req, file, cb) => {
          try {
            const userId = process.env.IOT_INGEST_USER_ID ?? process.env.IOT_USER_ID;
            const cameraId = String((req as any)?.body?.cameraId ?? 'default');

            const root = screenshotsRootDir();
            const dir = join(root, safeFilename(userId ?? 'unknown'), safeFilename(cameraId || 'default'));
            mkdirSync(dir, { recursive: true });
            cb(null, dir);
          } catch (err: any) {
            cb(err, '');
          }
        },
        filename: (req, file, cb) => {
          const ts = new Date().toISOString().replace(/[:.]/g, '-');
          cb(null, `${ts}-${randomUUID()}.jpg`);
        },
      }),
      limits: { fileSize: 5 * 1024 * 1024 },
      fileFilter: (req, file, cb) => {
        if (file.mimetype !== 'image/jpeg') {
          return cb(new BadRequestException('Only image/jpeg is supported') as any, false);
        }
        cb(null, true);
      },
    }),
  )
  async ingestScreenshot(
    @UploadedFile() file: MulterUploadedFile,
    @Body() body: { cameraId?: string; title?: string; roomLabel?: string },
    @Headers('x-api-key') apiKey?: string,
  ) {
    const expectedKey = this.getEnv('IOT_INGEST_API_KEY', 'IOT_API_KEY');
    if (!apiKey || apiKey !== expectedKey) throw new ForbiddenException('Invalid API key');

    const userId = this.getEnv('IOT_INGEST_USER_ID', 'IOT_USER_ID');

    if (!file) throw new BadRequestException('Missing photo');

    const cameraId = typeof body?.cameraId === 'string' && body.cameraId.trim() ? body.cameraId.trim() : 'default';
    const title = typeof body?.title === 'string' && body.title.trim() ? body.title.trim() : 'Motion screenshot';
    const roomLabel = typeof body?.roomLabel === 'string' && body.roomLabel.trim() ? body.roomLabel.trim() : undefined;

    // Multer diskStorage sets this.
    const filePath = String(file.path ?? '');
    if (!filePath) throw new BadRequestException('Upload failed');

    const capturedAt = new Date().toISOString();

    return this.screenshotsService.createForUser(userId, {
      cameraId,
      title,
      roomLabel,
      capturedAt,
      sizeBytes: Number(file.size ?? 0),
      filePath,
    });
  }
}
