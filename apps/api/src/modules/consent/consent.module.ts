import { Body, Controller, Delete, Get, Injectable, Module, Param, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CURRENT_PRIVACY_VERSION, recordConsentSchema } from '../../shared';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { Request } from 'express';
import { z } from 'zod';
import { AuthUser, CurrentUser, Public } from '../../common/decorators';
import { DbService } from '../../db/db.service';
import { consents } from '../../db/schema';
import { AuditService } from '../audit/audit.module';

@Injectable()
export class ConsentService {
  constructor(
    private readonly dbService: DbService,
    private readonly audit: AuditService,
  ) {}

  async grantConsent(
    user: AuthUser,
    purpose: string,
    version: string,
    ip?: string,
  ) {
    const row = await this.dbService.withRlsContext(user, async (tx) => {
      const [created] = await tx
        .insert(consents)
        .values({
          userId: user.userId,
          purpose,
          version,
        })
        .returning();
      return created;
    });
    await this.audit.log({
      actorId: user.userId,
      action: 'CONSENT_GRANTED',
      entity: 'consent',
      entityId: row.id,
      ip,
      meta: { purpose, version },
    });
    return row;
  }

  async listMyConsents(user: AuthUser) {
    return this.dbService.withRlsContext(user, async (tx) => {
      return tx
        .select()
        .from(consents)
        .where(eq(consents.userId, user.userId))
        .orderBy(desc(consents.grantedAt));
    });
  }

  async revokeConsent(user: AuthUser, purpose: string, ip?: string) {
    const updated = await this.dbService.withRlsContext(user, async (tx) => {
      return tx
        .update(consents)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(consents.userId, user.userId),
            eq(consents.purpose, purpose),
            isNull(consents.revokedAt),
          ),
        )
        .returning();
    });
    await this.audit.log({
      actorId: user.userId,
      action: 'CONSENT_REVOKED',
      entity: 'consent',
      entityId: user.userId,
      ip,
      meta: { purpose, count: updated.length },
    });
    return { revoked: updated.length };
  }
}

@ApiTags('Consent & Privacy')
@Controller()
export class ConsentController {
  constructor(private readonly consentService: ConsentService) {}

  @Public()
  @Get('privacy-notice')
  getPrivacyNotice() {
    return {
      version: CURRENT_PRIVACY_VERSION,
      grievanceOfficer: {
        name: 'Grievance Officer - Aligarh Doctor Finder',
        email: process.env.NEXT_PUBLIC_GRIEVANCE_EMAIL || 'grievance@aligarhdoctorfinder.in',
        phone: process.env.NEXT_PUBLIC_SUPPORT_PHONE || '+91-571-0000000',
        responseTargetHours: 48,
      },
      retentionDays: 1825,
    };
  }

  @ApiBearerAuth()
  @Get('me/consents')
  list(@CurrentUser() user: AuthUser) {
    return this.consentService.listMyConsents(user);
  }

  @ApiBearerAuth()
  @Post('me/consents')
  grant(
    @CurrentUser() user: AuthUser,
    @Body() body: z.infer<typeof recordConsentSchema>,
    @Req() req: Request,
  ) {
    const parsed = recordConsentSchema.parse(body);
    return this.consentService.grantConsent(user, parsed.purpose, parsed.version, req.ip);
  }

  @ApiBearerAuth()
  @Delete('me/consents/:purpose')
  revoke(
    @CurrentUser() user: AuthUser,
    @Param('purpose') purpose: string,
    @Req() req: Request,
  ) {
    return this.consentService.revokeConsent(user, purpose, req.ip);
  }
}

@Module({
  controllers: [ConsentController],
  providers: [ConsentService],
  exports: [ConsentService],
})
export class ConsentModule {}
