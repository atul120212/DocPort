import { Global, Injectable, Module, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';

export const QUEUE_NAMES = {
  HOLD_EXPIRY: 'hold-expiry',
  REMINDERS: 'reminders',
  MESSAGING: 'messaging',
  LEAVE_IMPACT: 'leave-impact',
} as const;

@Injectable()
export class QueuesService implements OnModuleDestroy {
  private readonly queues = new Map<string, Queue>();
  private readonly enabled: boolean;

  constructor() {
    this.enabled = process.env.DISABLE_QUEUES !== 'true' && process.env.DISABLE_REDIS !== 'true';
  }

  private getQueue(name: string): Queue | null {
    if (!this.enabled) return null;
    if (!this.queues.has(name)) {
      const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
      const parsed = new URL(redisUrl);
      const q = new Queue(name, {
        connection: {
          host: parsed.hostname,
          port: Number(parsed.port || 6379),
          username: decodeURIComponent(parsed.username) || undefined,
          password: decodeURIComponent(parsed.password) || undefined,
          db: Number(parsed.pathname.slice(1) || 0),
          ...(parsed.protocol === 'rediss:' ? { tls: {} } : {}),
          maxRetriesPerRequest: 1,
          connectTimeout: 800,
          enableOfflineQueue: true,
          retryStrategy: (times: number) => (times > 1 ? null : 200),
        },
      });
      q.on('error', () => {
        // Non-fatal when Redis is offline
      });
      this.queues.set(name, q);
    }
    return this.queues.get(name)!;
  }

  private async safeAdd(q: Queue | null, name: string, data: unknown, opts?: Record<string, unknown>) {
    if (!q) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        q.add(name, data, opts),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('Queue timeout')), 3000);
        }),
      ]);
    } catch {
      console.error('Queue submission failed or timed out', { queue: q.name, name });
    } finally {
      clearTimeout(timer);
    }
  }

  async scheduleHoldExpiry(appointmentId: string, delayMs: number): Promise<void> {
    const q = this.getQueue(QUEUE_NAMES.HOLD_EXPIRY);
    await this.safeAdd(
      q,
      'expire-hold',
      { appointmentId },
      { jobId: `hold-${appointmentId}`, delay: Math.max(1000, delayMs), removeOnComplete: true },
    );
  }

  async scheduleReminders(appointmentId: string, slotStartUtc: Date): Promise<void> {
    const q = this.getQueue(QUEUE_NAMES.REMINDERS);
    if (!q) return;
    const now = Date.now();
    const delay24h = slotStartUtc.getTime() - 24 * 60 * 60 * 1000 - now;
    const delay2h = slotStartUtc.getTime() - 2 * 60 * 60 * 1000 - now;

    if (delay24h > 0) {
      await this.safeAdd(
        q,
        'reminder-24h',
        { appointmentId, kind: 'reminder_24h' },
        { jobId: `rem24h-${appointmentId}`, delay: delay24h, removeOnComplete: true },
      );
    }
    if (delay2h > 0) {
      await this.safeAdd(
        q,
        'reminder-2h',
        { appointmentId, kind: 'reminder_2h' },
        { jobId: `rem2h-${appointmentId}`, delay: delay2h, removeOnComplete: true },
      );
    }
  }

  async cancelReminders(appointmentId: string): Promise<void> {
    try {
      const q = this.getQueue(QUEUE_NAMES.REMINDERS);
      if (!q) return;
      await Promise.race([
        (async () => {
          for (const id of [`rem24h-${appointmentId}`, `rem2h-${appointmentId}`]) {
            const job = await q.getJob(id);
            if (job) await job.remove();
          }
        })(),
        new Promise((resolve) => setTimeout(resolve, 1000)),
      ]);
    } catch {
      // ignore
    }
  }

  async enqueueReviewRequest(appointmentId: string): Promise<void> {
    const q = this.getQueue(QUEUE_NAMES.REMINDERS);
    await this.safeAdd(
      q,
      'review-request',
      { appointmentId, kind: 'review_request' },
      { jobId: `review-${appointmentId}`, delay: 60 * 60 * 1000, removeOnComplete: true },
    );
  }

  async enqueueNotification(notificationId: string): Promise<void> {
    const q = this.getQueue(QUEUE_NAMES.MESSAGING);
    await this.safeAdd(
      q,
      'dispatch-notification',
      { notificationId },
      { attempts: 4, backoff: { type: 'exponential', delay: 5000 }, removeOnComplete: true },
    );
  }

  async enqueueLeaveImpact(doctorClinicId: string, appointmentIds: string[]): Promise<void> {
    const q = this.getQueue(QUEUE_NAMES.LEAVE_IMPACT);
    await this.safeAdd(q, 'notify-leave-impact', { doctorClinicId, appointmentIds }, { removeOnComplete: true });
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all([...this.queues.values()].map((q) => q.close().catch(() => {})));
  }
}

@Global()
@Module({
  providers: [QueuesService],
  exports: [QueuesService],
})
export class QueuesModule {}
