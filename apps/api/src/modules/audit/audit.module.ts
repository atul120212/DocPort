import { Global, Injectable, Module } from '@nestjs/common';
import { DbService } from '../../db/db.service';
import { auditLogs } from '../../db/schema';

@Injectable()
export class AuditService {
  constructor(private readonly dbService: DbService) {}

  async log(params: {
    actorId?: string | null;
    action: string;
    entity: string;
    entityId: string;
    ip?: string | null;
    meta?: Record<string, unknown>;
  }): Promise<void> {
    try {
      await this.dbService.withSystemContext(async (tx) => {
        await tx.insert(auditLogs).values({
          actorId: params.actorId ?? null,
          action: params.action,
          entity: params.entity,
          entityId: params.entityId,
          ip: params.ip ?? null,
          meta: params.meta ?? {},
        });
      });
    } catch {
      // Do not crash core flow on non-critical audit insert edge cases; log error without PII
      process.stderr.write(JSON.stringify({ level: 'error', msg: 'AUDIT_LOG_WRITE_FAILED', action: params.action }) + '\n');
    }
  }
}

@Global()
@Module({
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
