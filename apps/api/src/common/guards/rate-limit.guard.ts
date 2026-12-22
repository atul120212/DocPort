import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RedisService } from '../../providers/redis.service';
import { RATE_LIMIT_KEY, RateLimitOptions } from '../decorators';

@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly memoryFallback = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly reflector: Reflector,
    private readonly redis: RedisService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const opts = this.reflector.getAllAndOverride<RateLimitOptions>(RATE_LIMIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!opts) return true;

    const req = context.switchToHttp().getRequest();
    const ip = req.ip || 'unknown';
    const routeKey = `${req.method}:${req.route?.path || req.path}`;
    const keys = [`rl:${routeKey}:ip:${ip}`];
    if (opts.keyBy === 'ip_and_phone' && req.body?.phone) {
      keys.push(`rl:${routeKey}:phone:${String(req.body.phone)}`);
    }

    for (const key of keys) {
      const count = await this.increment(key, opts.windowSeconds);
      if (count > opts.limit) {
        throw new HttpException('RATE_LIMIT_EXCEEDED', HttpStatus.TOO_MANY_REQUESTS);
      }
    }
    return true;
  }

  private async increment(key: string, windowSeconds: number): Promise<number> {
    if (process.env.DISABLE_REDIS === 'true' || process.env.DISABLE_QUEUES === 'true') {
      return this.incrementMemory(key, windowSeconds);
    }
    try {
      const count = await this.redis.client.incr(key);
      if (count === 1) {
        await this.redis.client.expire(key, windowSeconds);
      }
      return count;
    } catch {
      if (process.env.NODE_ENV === 'production' || process.env.VERCEL) {
        throw new HttpException('RATE_LIMIT_UNAVAILABLE', HttpStatus.SERVICE_UNAVAILABLE);
      }
      return this.incrementMemory(key, windowSeconds);
    }
  }

  private incrementMemory(key: string, windowSeconds: number): number {
    const now = Date.now();
    const existing = this.memoryFallback.get(key);
    if (!existing || existing.resetAt < now) {
      this.memoryFallback.set(key, { count: 1, resetAt: now + windowSeconds * 1000 });
      return 1;
    }
    existing.count += 1;
    return existing.count;
  }
}
