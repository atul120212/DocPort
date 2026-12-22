import { Inject, Injectable, Module } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { DbService } from '../../db/db.service';
import { appointments, notifications, notificationTemplates, patientAuth, patientProfiles, users } from '../../db/schema';
import { formatIstDisplay } from '../../shared';
import { EmailProvider, SmsProvider, WhatsAppProvider } from '../../providers/messaging.provider';
import { EMAIL_PROVIDER, SMS_PROVIDER, WHATSAPP_PROVIDER } from '../../providers/providers.module';
import { QueuesService } from '../queues/queues.module';

export function renderTemplate(templateBody: string, vars: Record<string, string>): string {
  return templateBody.replace(/\{\{(\w+)\}\}/g, (_m, k) => vars[k] ?? '');
}

@Injectable()
export class MessagingService {
  constructor(
    private readonly dbService: DbService,
    private readonly queues: QueuesService,
    @Inject(WHATSAPP_PROVIDER) private readonly whatsapp: WhatsAppProvider,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider,
    @Inject(EMAIL_PROVIDER) private readonly email: EmailProvider,
  ) {}

  // Run after commit so a provider outage never rolls back a confirmed slot.
  async sendConfirmation(appointmentId: string) {
    if (process.env.EMAIL_PROVIDER !== 'resend') return;
    try {
      const delivery = await this.dbService.withSystemContext(async (tx) => {
        const [patient] = await tx.select({ id: users.id, email: users.email, slot: appointments.slotStartUtc })
          .from(appointments)
          .innerJoin(patientProfiles, eq(patientProfiles.id, appointments.patientProfileId))
          .innerJoin(users, eq(users.id, patientProfiles.userId))
          .innerJoin(patientAuth, eq(patientAuth.userId, users.id))
          .where(and(eq(appointments.id, appointmentId), eq(appointments.status, 'CONFIRMED'),
            eq(users.role, 'PATIENT'), eq(users.status, 'ACTIVE')));
        if (!patient?.email) return;
        const [notice] = await tx.insert(notifications).values({
          userId: patient.id, recipient: patient.email, channel: 'email', template: 'booking_confirmed',
          payload: { appointmentId }, status: 'SENDING', attempts: 1,
        }).returning({ id: notifications.id });
        return { id: notice.id, toEmail: patient.email, slot: patient.slot };
      });
      if (!delivery) return;
      const result = await this.email.sendEmail({
        toEmail: delivery.toEmail,
        idempotencyKey: 'booking-confirmed/' + appointmentId,
        subject: 'Your appointment is confirmed',
        body: 'Your appointment is confirmed for ' + formatIstDisplay(delivery.slot, 'en') +
          ' IST.\n\nSign in to My Bookings to view or manage your appointment.\n\nAligarh Doctor Finder',
      });
      await this.dbService.withSystemContext(tx => tx.update(notifications).set({
        status: result.delivered ? 'SENT' : 'FAILED', providerMsgId: result.providerMsgId || null,
        sentAt: result.delivered ? new Date() : null, errorMessage: result.error || null,
      }).where(eq(notifications.id, delivery.id)));
    } catch {
      console.error('Booking email requires review', { appointmentId });
    }
  }

  async queueAndSendNotification(params: {
    userId?: string | null;
    recipient: string;
    channel: 'whatsapp' | 'sms' | 'email';
    templateKey: string;
    language?: 'en' | 'hi';
    variables: Record<string, string>;
    isMarketing?: boolean;
  }) {
    const language = params.language || 'en';
    const created = await this.dbService.withSystemContext(async (tx) => {
      if (params.isMarketing && params.userId) {
        const [u] = await tx.select().from(users).where(eq(users.id, params.userId)).limit(1);
        if (u?.marketingOptOut) {
          const [optedOut] = await tx
            .insert(notifications)
            .values({
              userId: params.userId,
              recipient: params.recipient,
              channel: params.channel,
              template: params.templateKey,
              language,
              payload: params.variables,
              status: 'OPTED_OUT',
            })
            .returning();
          return optedOut;
        }
      }

      const [row] = await tx
        .insert(notifications)
        .values({
          userId: params.userId ?? null,
          recipient: params.recipient,
          channel: params.channel,
          template: params.templateKey,
          language,
          payload: params.variables,
          status: 'QUEUED',
        })
        .returning();
      return row;
    });

    if (created.status === 'OPTED_OUT') {
      return created;
    }

    // Dispatch immediately in-process when queues disabled (or enqueue for BullMQ worker)
    if (process.env.DISABLE_QUEUES === 'true' || process.env.SYNC_NOTIFICATIONS === 'true') {
      return this.dispatchNotification(created.id);
    }
    await this.queues.enqueueNotification(created.id);
    return created;
  }

  /**
   * Executes delivery with WhatsApp -> SMS fallback if WhatsApp fails.
   */
  async dispatchNotification(notificationId: string) {
    return this.dbService.withSystemContext(async (tx) => {
      const [notif] = await tx
        .select()
        .from(notifications)
        .where(eq(notifications.id, notificationId))
        .limit(1);
      if (!notif || notif.status === 'SENT' || notif.status === 'DELIVERED' || notif.status === 'OPTED_OUT') {
        return notif;
      }

      const tplRows = await tx
        .select()
        .from(notificationTemplates)
        .where(
          and(
            eq(notificationTemplates.key, notif.template),
            eq(notificationTemplates.channel, notif.channel),
            eq(notificationTemplates.language, notif.language),
            eq(notificationTemplates.isActive, true),
          ),
        )
        .limit(1);

      const vars = (notif.payload || {}) as Record<string, string>;
      const fallbackText = `${notif.template}: ${Object.values(vars).join(' ')}`.trim();
      const body = tplRows[0] ? renderTemplate(tplRows[0].body, vars) : fallbackText;

      let channelUsed = notif.channel;
      let result: { providerMsgId: string; delivered: boolean; error?: string };

      if (notif.channel === 'whatsapp') {
        result = await this.whatsapp.sendTemplate({
          toPhone: notif.recipient,
          templateKey: notif.template,
          language: notif.language,
          body,
          variables: vars,
        });
        if (!result.delivered) {
          // Automatic SMS fallback when WhatsApp fails
          const smsTplRows = await tx
            .select()
            .from(notificationTemplates)
            .where(
              and(
                eq(notificationTemplates.key, notif.template),
                eq(notificationTemplates.channel, 'sms'),
                eq(notificationTemplates.language, notif.language),
              ),
            )
            .limit(1);
          const smsBody = smsTplRows[0] ? renderTemplate(smsTplRows[0].body, vars) : body;
          result = await this.sms.sendSms({ toPhone: notif.recipient, body: smsBody });
          channelUsed = 'sms';
        }
      } else if (notif.channel === 'sms') {
        result = await this.sms.sendSms({ toPhone: notif.recipient, body });
      } else {
        result = await this.email.sendEmail({
          toEmail: notif.recipient,
          subject: tplRows[0]?.subject || 'Aligarh Doctor Finder Update',
          body,
        });
      }

      const [updated] = await tx
        .update(notifications)
        .set({
          channel: channelUsed,
          status: result.delivered ? 'SENT' : 'FAILED',
          providerMsgId: result.providerMsgId || null,
          errorMessage: result.error || null,
          attempts: notif.attempts + 1,
          sentAt: result.delivered ? new Date() : null,
        })
        .where(eq(notifications.id, notif.id))
        .returning();

      return updated;
    });
  }

  async listRecentLogs(limit = 100) {
    return this.dbService.withSystemContext(async (tx) => {
      return tx.select().from(notifications).orderBy(desc(notifications.createdAt)).limit(limit);
    });
  }
}

@Module({
  providers: [MessagingService],
  exports: [MessagingService],
})
export class MessagingModule {}
