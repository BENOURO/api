import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Recording, RecordingDocument, RecordingMode } from '../schemas/recording.schema';

export type RecordingRecord = {
  id: string;
  cameraId: string;
  mode: RecordingMode;
  title: string;
  roomLabel?: string;
  startedAt: string;
  durationSeconds: number;
  sizeBytes: number;
  fileUrl?: string;
  thumbnailUrl?: string;
};

type ListFilter = {
  mode?: RecordingMode;
  cameraId?: string;
};

type NewRecordingInput = Omit<RecordingRecord, 'id' | 'startedAt' | 'fileUrl'> & {
  startedAt: string;
  filePath?: string;
};

@Injectable()
export class RecordingsService {
  constructor(
    @InjectModel(Recording.name) private readonly recordingModel: Model<RecordingDocument>,
  ) {}

  async listForUser(userId: string, filter: ListFilter = {}): Promise<RecordingRecord[]> {
    const query: any = { userId };
    if (filter.mode) query.mode = filter.mode;
    if (filter.cameraId) query.cameraId = filter.cameraId;

    const list = await this.recordingModel
      .find(query)
      .sort({ startedAt: -1 })
      .lean()
      .exec();

    return list.map((r) => this.toRecord(r));
  }

  async getForUser(userId: string, id: string): Promise<(RecordingRecord & { filePath?: string }) | null> {
    const found = await this.recordingModel.findOne({ _id: id, userId }).lean().exec();
    if (!found) return null;
    const record = this.toRecord(found);
    return {
      ...record,
      filePath: found.filePath ? String(found.filePath) : undefined,
    };
  }

  async createForUser(userId: string, input: NewRecordingInput): Promise<RecordingRecord> {
    const created = await this.recordingModel.create({
      userId,
      cameraId: input.cameraId,
      mode: input.mode,
      title: input.title.trim(),
      roomLabel: input.roomLabel?.trim() || undefined,
      startedAt: new Date(input.startedAt),
      durationSeconds: input.durationSeconds,
      sizeBytes: input.sizeBytes,
      filePath: input.filePath?.trim() || undefined,
      thumbnailUrl: input.thumbnailUrl?.trim() || undefined,
    });

    const saved = await created.save();
    return this.toRecord(saved.toObject());
  }

  private toRecord(raw: any): RecordingRecord {
    const filePath = raw.filePath ? String(raw.filePath) : undefined;
    return {
      id: String(raw._id ?? raw.id),
      cameraId: String(raw.cameraId ?? ''),
      mode: (raw.mode as RecordingMode) ?? 'manual',
      title: String(raw.title ?? ''),
      roomLabel: raw.roomLabel ? String(raw.roomLabel) : undefined,
      startedAt: new Date(raw.startedAt ?? Date.now()).toISOString(),
      durationSeconds: Number(raw.durationSeconds ?? 0),
      sizeBytes: Number(raw.sizeBytes ?? 0),
      fileUrl: filePath ? `/api/recordings/${String(raw._id ?? raw.id)}/file` : undefined,
      thumbnailUrl: raw.thumbnailUrl ? String(raw.thumbnailUrl) : undefined,
    };
  }
}
