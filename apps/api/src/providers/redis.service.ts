import { Injectable, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleDestroy {
  public readonly client: Redis;
  private readonly disabled: boolean;

  constructor() {
    this.disabled = process.env.DISABLE_REDIS === 'true' || process.env.DISABLE_QUEUES === 'true';
    const url = process.env.REDIS_URL || 'redis://localhost:6379';
    this.client = new Redis(url, {
      maxRetriesPerRequest: this.disabled ? 0 : 2,
      connectTimeout: 1000,
      enableReadyCheck: !this.disabled,
      lazyConnect: true,
      retryStrategy: this.disabled ? () => null : undefined,
    });
    this.client.on('error', () => {
      // Redis is optional/cache only; handled gracefully on operations
    });
  }

  async onModuleDestroy(): Promise<void> {
    try {
      await this.client.quit();
    } catch {
      this.client.disconnect();
    }
  }

  async getJson<T>(key: string): Promise<T | null> {
    if (this.disabled) return null;
    try {
      const raw = await this.client.get(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }

  async setJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    if (this.disabled) return;
    try {
      await this.client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
    } catch {
      // Redis is cache only, never source of truth
    }
  }

  async delPattern(pattern: string): Promise<void> {
    if (this.disabled) return;
    try {
      const keys = await this.client.keys(pattern);
      if (keys.length > 0) {
        await this.client.del(...keys);
      }
    } catch {
      // ignore
    }
  }
}
