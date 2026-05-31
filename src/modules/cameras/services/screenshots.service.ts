import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { isAbsolute, relative, resolve } from 'path';
import { Screenshot, ScreenshotDocument } from '../schemas/screenshot.schema';
import { resolveUploadsDir } from '../../../common/utils/uploads-dir';

export type ScreenshotRecord = {
  id: string;
  cameraId: string;
  title: string;
  roomLabel?: string;
  capturedAt: string;
  sizeBytes: number;
  fileUrl: string;
};

type ListFilter = {
  cameraId?: string;
  limit?: number;
};

type NewScreenshotInput = {
  cameraId: string;
  title: string;
  roomLabel?: string;
  capturedAt: string;
  sizeBytes: number;
  filePath: string;
};

function screenshotsRootDir(): string {
  return resolveUploadsDir('screenshots');
}

@Injectable()
export class ScreenshotsService {
  constructor(
    @InjectModel(Screenshot.name) private readonly screenshotModel: Model<ScreenshotDocument>,
  ) {}

  async listForUser(userId: string, filter: ListFilter = {}): Promise<ScreenshotRecord[]> {
    const query: any = { userId };
    if (filter.cameraId) query.cameraId = filter.cameraId;

    const safeLimit = Math.max(1, Math.min(200, Number(filter.limit) || 20));

    const list = await this.screenshotModel
      .find(query)
      .sort({ capturedAt: -1 })
      .limit(safeLimit)
      .lean()
      .exec();

    return list.map((s) => this.toRecord(s));
  }

  async getForUser(userId: string, id: string): Promise<(ScreenshotRecord & { filePath: string }) | null> {
    const found = await this.screenshotModel.findOne({ _id: id, userId }).lean().exec();
    if (!found) return null;

    const record = this.toRecord(found);
    return {
      ...record,
      filePath: String(found.filePath ?? ''),
    };
  }

  async createForUser(userId: string, input: NewScreenshotInput): Promise<ScreenshotRecord> {
    const created = await this.screenshotModel.create({
      userId,
      cameraId: input.cameraId.trim(),
      title: input.title.trim(),
      roomLabel: input.roomLabel?.trim() || undefined,
      capturedAt: new Date(input.capturedAt),
      sizeBytes: Number(input.sizeBytes ?? 0),
      filePath: input.filePath.trim(),
    });

    const saved = await created.save();
    return this.toRecord(saved.toObject());
  }

  resolveAndValidateFilePath(filePath: string): string {
    const root = screenshotsRootDir();
    const abs = resolve(filePath);
    const rel = relative(root, abs);
    if (rel.startsWith('..') || isAbsolute(rel)) throw new BadRequestException('Invalid file path');
    return abs;
  }

  private toRecord(raw: any): ScreenshotRecord {
    const id = String(raw._id ?? raw.id);
    return {
      id,
      cameraId: String(raw.cameraId ?? ''),
      title: String(raw.title ?? ''),
      roomLabel: raw.roomLabel ? String(raw.roomLabel) : undefined,
      capturedAt: new Date(raw.capturedAt ?? raw.createdAt ?? Date.now()).toISOString(),
      sizeBytes: Number(raw.sizeBytes ?? 0),
      fileUrl: `/api/screenshots/${id}/file`,
    };
  }
}
