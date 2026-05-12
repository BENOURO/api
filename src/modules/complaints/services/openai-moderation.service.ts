import { HttpException, HttpStatus, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { createHash } from 'crypto';

type OpenAiModerationResponse = {
  results?: Array<{
    flagged?: boolean;
    categories?: Record<string, boolean>;
    category_scores?: Record<string, number>;
  }>;
};

type OpenAiErrorResponse = {
  error?: {
    message?: string;
    type?: string;
    code?: string;
  };
};

@Injectable()
export class OpenAiModerationService {
  private readonly logger = new Logger(OpenAiModerationService.name);
  private readonly apiKey = process.env.OPENAI_API_KEY;

  // Free-tier / low-tier limits can be extremely small. Keep calls under control.
  private readonly minIntervalMs = 21_000; // ~3 RPM => >= 20s between calls
  private nextAllowedAt = 0;

  private readonly cacheTtlMs = 10 * 60_000; // 10 minutes
  private readonly cache = new Map<string, { value: boolean; expiresAt: number }>();
  private readonly inFlight = new Map<string, Promise<boolean>>();

  /**
   * Returns true when OpenAI flags the content as disallowed.
   * Uses OpenAI Moderations API (language-agnostic; works across French/English).
   */
  async isFlagged(text: string): Promise<boolean> {
    if (!this.apiKey) {
      throw new ServiceUnavailableException(
        'Moderation is not configured on the server (missing OPENAI_API_KEY).',
      );
    }

    const input = (text ?? '').trim();
    if (!input) return false;

    const key = createHash('sha256').update(input).digest('hex');
    const now = Date.now();

    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > now) {
      return cached.value;
    }

    const existing = this.inFlight.get(key);
    if (existing) {
      return existing;
    }

    if (now < this.nextAllowedAt) {
      const waitMs = this.nextAllowedAt - now;
      const waitSeconds = Math.max(1, Math.ceil(waitMs / 1000));
      throw new HttpException(
        `Moderation is rate-limited. Please try again in ${waitSeconds}s.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // Reserve a slot before the network call.
    this.nextAllowedAt = now + this.minIntervalMs;

    const promise = this.callOpenAiModeration(input)
      .then((flagged) => {
        this.cache.set(key, { value: flagged, expiresAt: Date.now() + this.cacheTtlMs });
        return flagged;
      })
      .finally(() => {
        this.inFlight.delete(key);
      });

    this.inFlight.set(key, promise);
    return promise;
  }

  private async callOpenAiModeration(input: string): Promise<boolean> {

    this.logger.debug(
      `Calling OpenAI moderation (inputLength=${input.length}, keyPresent=${Boolean(this.apiKey)})`,
    );

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    let res: Response;
    try {
      res = await fetch('https://api.openai.com/v1/moderations', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'omni-moderation-latest',
          input,
        }),
        signal: controller.signal,
      });
    } catch (err: any) {
      const name = typeof err?.name === 'string' ? err.name : 'Error';
      const message = typeof err?.message === 'string' ? err.message : '';
      const cause = err?.cause;
      const causeCode = typeof cause?.code === 'string' ? cause.code : null;

      this.logger.warn(
        `OpenAI moderation request failed (network): ${name}${message ? `: ${message}` : ''}${causeCode ? ` code=${causeCode}` : ''}`,
      );

      throw new ServiceUnavailableException('Moderation service is temporarily unavailable.');
    } finally {
      clearTimeout(timeout);
    }

    if (!res.ok) {
      const status = res.status;
      let details: any = null;
      try {
        details = (await res.json()) as OpenAiErrorResponse;
      } catch {
        // ignore
      }

      const apiMessage =
        typeof details?.error?.message === 'string'
          ? details.error.message
          : typeof details?.message === 'string'
            ? details.message
            : null;

      const apiType = typeof details?.error?.type === 'string' ? details.error.type : null;
      const apiCode = typeof details?.error?.code === 'string' ? details.error.code : null;

      this.logger.warn(
        `OpenAI moderation failed: status=${status}${apiMessage ? ` message=${apiMessage}` : ''}`,
      );

      if (status === 401 || status === 403) {
        throw new ServiceUnavailableException(
          'Moderation is not configured correctly on the server (invalid OPENAI_API_KEY or missing access).',
        );
      }

      if (status === 429) {
        // 429 can mean either "too many requests" OR "insufficient quota" depending on account state.
        if (apiCode === 'insufficient_quota' || apiType === 'insufficient_quota') {
          throw new ServiceUnavailableException(
            'Moderation failed: your OpenAI project has no available quota/credits (insufficient quota). Use another key/project with credits, or enable billing.',
          );
        }

        // OpenAI rate limits are rolling windows and are shared across the whole project/key.
        // Even a single click can 429 if the key was used recently (other tests, other apps, other instances).
        const backoffMs = 60_000;
        this.nextAllowedAt = Math.max(this.nextAllowedAt, Date.now() + backoffMs);
        throw new HttpException(
          'Moderation rate limit reached (OpenAI 429). Please wait ~60 seconds and try again.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      throw new ServiceUnavailableException('Moderation service is temporarily unavailable.');
    }

    const data = (await res.json()) as OpenAiModerationResponse;
    const flagged = Boolean(data?.results?.[0]?.flagged);
    return flagged;
  }
}
