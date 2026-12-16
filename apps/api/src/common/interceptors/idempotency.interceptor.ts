import {
  CallHandler,
  ConflictException,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { and, eq, gt } from 'drizzle-orm';
import { Observable, of, tap } from 'rxjs';
import { DbService } from '../../db/db.service';
import { idempotencyKeys } from '../../db/schema';
import { sha256Hex } from '../crypto.util';

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(private readonly dbService: DbService) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const req = context.switchToHttp().getRequest();
    const res = context.switchToHttp().getResponse();

    if (!['POST', 'PUT', 'PATCH'].includes(req.method)) {
      return next.handle();
    }

    const key = req.headers['idempotency-key'] as string | undefined;
    if (!key) {
      return next.handle();
    }

    const actorKey = req.user?.userId || req.ip || 'anon';
    const path = req.originalUrl || req.url;
    const requestHash = sha256Hex(JSON.stringify(req.body ?? {}));

    const existing = await this.dbService.withSystemContext(async (tx) => {
      const rows = await tx
        .select()
        .from(idempotencyKeys)
        .where(
          and(
            eq(idempotencyKeys.key, key),
            eq(idempotencyKeys.method, req.method),
            eq(idempotencyKeys.path, path),
            eq(idempotencyKeys.actorKey, actorKey),
            gt(idempotencyKeys.expiresAt, new Date()),
          ),
        )
        .limit(1);
      return rows[0];
    });

    if (existing) {
      if (existing.requestHash !== requestHash) {
        throw new ConflictException('IDEMPOTENCY_KEY_PAYLOAD_MISMATCH');
      }
      res.status(existing.responseStatus);
      return of(existing.responseBody);
    }

    return next.handle().pipe(
      tap(async (body) => {
        try {
          const status = res.statusCode || 200;
          await this.dbService.withSystemContext(async (tx) => {
            await tx
              .insert(idempotencyKeys)
              .values({
                key,
                method: req.method,
                path,
                actorKey,
                requestHash,
                responseStatus: status,
                responseBody: body ?? {},
                expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
              })
              .onConflictDoNothing();
          });
        } catch {
          // Non-fatal if concurrent replay already stored it
        }
      }),
    );
  }
}
