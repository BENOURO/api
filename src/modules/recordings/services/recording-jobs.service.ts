import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { mkdir, stat } from 'fs/promises';
import { dirname, isAbsolute, join, relative, resolve } from 'path';
import { spawn, type ChildProcessWithoutNullStreams } from 'child_process';
import { once } from 'events';
import type { RecordingMode } from '../schemas/recording.schema';
import { RecordingsService, type RecordingRecord } from './recordings.service';
import { CamerasService } from '../../cameras/services/cameras.service';
import type { StartRecordingDto } from '../dto/start-recording.dto';

type Session = {
  sessionId: string;
  userId: string;
  cameraId: string;
  mode: RecordingMode;
  title: string;
  roomLabel?: string;
  startedAt: Date;
  streamUrl: string;
  filePath: string;
  proc: ChildProcessWithoutNullStreams;
};

function safeFilename(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function recordingsRootDir(): string {
  return resolve(process.cwd(), 'uploads', 'recordings');
}

@Injectable()
export class RecordingJobsService {
  private readonly sessions = new Map<string, Session>();

  constructor(
    private readonly recordingsService: RecordingsService,
    private readonly camerasService: CamerasService,
  ) {}

  async start(userId: string, dto: StartRecordingDto): Promise<{ sessionId: string; startedAt: string }> {
    let streamUrl = (dto.streamUrl ?? '').trim();
    if (!streamUrl) {
      const camera = await this.camerasService.getForUser(userId, dto.cameraId);
      if (!camera) throw new NotFoundException('Camera not found');
      streamUrl = (camera.streamUrl ?? '').trim();
    }
    if (!streamUrl) {
      throw new BadRequestException('Camera streamUrl is not configured');
    }

    const startedAt = new Date();
    const ts = safeFilename(startedAt.toISOString());
    const sessionId = randomUUID();

    const root = recordingsRootDir();
    const filePath = join(root, safeFilename(userId), safeFilename(dto.cameraId), `${ts}.mp4`);

    await mkdir(dirname(filePath), { recursive: true });

    const title = (dto.title ?? `Recording ${ts}`).trim();

    const args = [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-i',
      streamUrl,
      '-an',
      // MJPEG -> H.264 MP4
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-pix_fmt',
      'yuv420p',
      filePath,
    ];

    const ffmpegPath = (process.env.FFMPEG_PATH ?? '').trim() || 'ffmpeg';
    const proc = spawn(ffmpegPath, args, { windowsHide: true });

    try {
      await Promise.race([
        once(proc, 'spawn'),
        once(proc, 'error').then(([err]) => {
          throw err;
        }),
      ]);
    } catch (err: any) {
      throw new ServiceUnavailableException(
        `Failed to start ffmpeg. Ensure ffmpeg is installed and available in PATH. Details: ${String(err?.message ?? err)}`,
      );
    }

    this.sessions.set(sessionId, {
      sessionId,
      userId,
      cameraId: dto.cameraId,
      mode: dto.mode,
      title,
      roomLabel: dto.roomLabel?.trim() || undefined,
      startedAt,
      streamUrl,
      filePath,
      proc,
    });

    proc.once('exit', () => {
      // If ffmpeg exits unexpectedly, drop the session.
      const s = this.sessions.get(sessionId);
      if (s && s.proc === proc) this.sessions.delete(sessionId);
    });

    return { sessionId, startedAt: startedAt.toISOString() };
  }

  async stop(userId: string, sessionId: string): Promise<RecordingRecord> {
    const session = this.sessions.get(sessionId);
    if (!session || session.userId !== userId) throw new NotFoundException('Recording session not found');

    this.sessions.delete(sessionId);

    // Ask ffmpeg to finalize the MP4 and exit.
    session.proc.kill('SIGINT');

    try {
      await Promise.race([
        once(session.proc, 'exit'),
        once(session.proc, 'error').then(([err]) => {
          throw err;
        }),
      ]);
    } catch {
      // Even if ffmpeg errors, we still try to stat the file and store what we have.
    }

    const endedAt = new Date();
    const durationSeconds = Math.max(1, Math.round((endedAt.getTime() - session.startedAt.getTime()) / 1000));

    let sizeBytes = 0;
    try {
      const s = await stat(session.filePath);
      sizeBytes = Number(s.size ?? 0);
    } catch {
      sizeBytes = 0;
    }

    return this.recordingsService.createForUser(userId, {
      cameraId: session.cameraId,
      mode: session.mode,
      title: session.title,
      roomLabel: session.roomLabel,
      startedAt: session.startedAt.toISOString(),
      durationSeconds,
      sizeBytes,
      thumbnailUrl: undefined,
      filePath: session.filePath,
    });
  }

  resolveAndValidateFilePath(filePath: string): string {
    const root = recordingsRootDir();
    const abs = resolve(filePath);
    const rel = relative(root, abs);
    if (rel.startsWith('..') || isAbsolute(rel)) throw new BadRequestException('Invalid file path');
    return abs;
  }
}
