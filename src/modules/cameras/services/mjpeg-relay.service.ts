import { Injectable } from '@nestjs/common';
import type { Response } from 'express';

type RelayClient = {
  res: Response;
};

type RelayState = {
  streamUrl: string;
  clients: Set<RelayClient>;
  abort: (() => void) | null;
  hasData: boolean;
  bytes: number;
  buffer: Buffer;
};

function getHttpClient(url: URL) {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return url.protocol === 'https:' ? require('https') : require('http');
}

@Injectable()
export class MjpegRelayService {
  private readonly relays = new Map<string, RelayState>();

  attach(streamUrl: string, res: Response): void {
    const url = streamUrl.trim();
    if (!url) {
      res.status(503).json({ message: 'Camera streamUrl is not configured' });
      return;
    }

    const relay = this.getOrCreateRelay(url);

    // eslint-disable-next-line no-console
    console.log(`[relay] client attached url=${url}`);

    res.status(200);
    res.setHeader('Content-Type', 'multipart/x-mixed-replace; boundary=frame');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Connection', 'close');

    const client: RelayClient = { res };
    relay.clients.add(client);

    res.on('close', () => {
      relay.clients.delete(client);
      // eslint-disable-next-line no-console
      console.log(`[relay] client disconnected url=${url} remaining=${relay.clients.size}`);
      if (relay.clients.size === 0) {
        relay.abort?.();
        relay.abort = null;
        this.relays.delete(url);
      }
    });

    if (!relay.abort) {
      this.startRelay(relay);
    }
  }

  private getOrCreateRelay(streamUrl: string): RelayState {
    const existing = this.relays.get(streamUrl);
    if (existing) return existing;

    const relay: RelayState = {
      streamUrl,
      clients: new Set<RelayClient>(),
      abort: null,
      hasData: false,
      bytes: 0,
      buffer: Buffer.alloc(0),
    };
    this.relays.set(streamUrl, relay);
    return relay;
  }

  private startRelay(relay: RelayState): void {
    const url = new URL(relay.streamUrl);
    const http = getHttpClient(url);

    const req = http.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port,
        path: url.pathname + url.search,
        method: 'GET',
        headers: {
          Accept: 'multipart/x-mixed-replace,image/jpeg,*/*',
          'User-Agent': 'sh-api/1.0',
        },
      },
      (upRes: any) => {
        if (upRes?.statusCode && upRes.statusCode >= 400) {
          // eslint-disable-next-line no-console
          console.error(`[relay] upstream HTTP ${upRes.statusCode} url=${relay.streamUrl}`);
        }
        upRes.on('data', (chunk: Buffer) => {
          if (!Buffer.isBuffer(chunk)) return;
          if (!relay.hasData) {
            relay.hasData = true;
            // eslint-disable-next-line no-console
            console.log(`[relay] first data chunk url=${relay.streamUrl}`);
          }
          relay.bytes += chunk.length;
          relay.buffer = Buffer.concat([relay.buffer, chunk]);
          this.flushFrames(relay);
        });

        upRes.on('error', (err: any) => {
          // eslint-disable-next-line no-console
          console.error(`[relay] upstream error url=${relay.streamUrl} err=${String(err?.message ?? err)}`);
          this.endRelay(relay);
        });

        upRes.on('end', () => {
          // eslint-disable-next-line no-console
          console.error(`[relay] upstream ended url=${relay.streamUrl}`);
          this.endRelay(relay);
        });
      },
    );

    req.on('error', (err: any) => {
      // eslint-disable-next-line no-console
      console.error(`[relay] request error url=${relay.streamUrl} err=${String(err?.message ?? err)}`);
      this.endRelay(relay);
    });

    req.end();
    relay.abort = () => {
      try {
        req.destroy();
      } catch {
        // ignore
      }
      this.endRelay(relay);
    };
  }

  private endRelay(relay: RelayState): void {
    relay.clients.forEach((client) => {
      try {
        client.res.end();
      } catch {
        // ignore
      }
    });
    relay.clients.clear();
    relay.abort = null;
    relay.buffer = Buffer.alloc(0);
    this.relays.delete(relay.streamUrl);
  }

  private flushFrames(relay: RelayState): void {
    const maxBuffer = 8 * 1024 * 1024;
    if (relay.buffer.length > maxBuffer) {
      // Drop buffer if it grows too large.
      relay.buffer = Buffer.alloc(0);
      return;
    }

    while (true) {
      const start = relay.buffer.indexOf(Buffer.from([0xff, 0xd8]));
      if (start < 0) return;
      const end = relay.buffer.indexOf(Buffer.from([0xff, 0xd9]), start + 2);
      if (end < 0) return;

      const jpeg = relay.buffer.subarray(start, end + 2);
      relay.buffer = relay.buffer.subarray(end + 2);

      const header =
        `\r\n--frame\r\nContent-Type: image/jpeg\r\nContent-Length: ${jpeg.length}\r\n\r\n`;

      relay.clients.forEach((client) => {
        try {
          client.res.write(header);
          client.res.write(jpeg);
        } catch {
          // ignore write errors
        }
      });
    }
  }
}
