import { Inject, Injectable } from '@/server/core/nest';
import { ConfigService } from '@/server/config';
import { OnEvent } from '@/server/core/events';
import { Cron, CronExpression } from '@/server/core/cron';
import { NotificationChannel, NotificationStatus, Prisma } from '@prisma/client';
import { PrismaService } from '@/server/db/prisma';
import { EmailService } from '@/server/modules/email/email.service';
import { SMS_PROVIDER, type SmsProvider } from '@/server/modules/sms/sms.types';
import { LoggerService } from '@/server/logging/logger';
import { RequestUser } from '@/server/common/authz/types';
import { requireTenantId } from '@/server/common/authz/tenant-context';
import { clampPagination } from '@/server/common/utils/pagination.util';
import {
  SHIPMENT_STATUS_CHANGED,
  type ShipmentStatusChangedEvent,
} from '@/server/modules/shipments/shipment-lifecycle.service';
import { resolveOrganizationSettings } from '@/server/modules/organizations/organization-settings';
import {
  NOTIFIABLE_STATUSES,
  notificationCopy,
} from '@/server/modules/notifications/notification-messages';

const BATCH_SIZE = 50;
const MAX_ATTEMPTS = 5;

/**
 * Customer notifications, outbox style:
 *
 * 1. `enqueue` runs AFTER the status change committed (event published by
 *    ShipmentLifecycleService) and writes PENDING rows. `dedupeKey` (one per
 *    event × channel) makes a replayed event a no-op.
 * 2. `dispatch` (cron) claims due rows, sends, and records SENT / retry with
 *    exponential backoff / FAILED after MAX_ATTEMPTS. A provider outage only
 *    delays notifications — it never blocks or rolls back a delivery.
 *
 * Honest dev mode: with NOTIFICATIONS_ENABLED unset/false, or a channel without
 * a configured provider, rows are marked SKIPPED with the reason — never
 * reported as SENT.
 */
@Injectable()
export class NotificationsService {
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
    private readonly config: ConfigService,
    private readonly logger: LoggerService,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider
  ) {}

  private get enabled(): boolean {
    return this.config.get<string>('NOTIFICATIONS_ENABLED') === 'true';
  }

  @OnEvent(SHIPMENT_STATUS_CHANGED, { async: true, promisify: true })
  async enqueue(event: ShipmentStatusChangedEvent): Promise<void> {
    try {
      if (!NOTIFIABLE_STATUSES.includes(event.toStatus)) return;
      const shipment = await this.prisma.shipment.findUnique({
        where: { id: event.shipmentId },
        select: {
          trackingNumber: true,
          recipient: { select: { email: true, phone: true, anonymizedAt: true } },
          tenant: { select: { name: true, settings: true, defaultLocale: true } },
        },
      });
      if (!shipment || shipment.recipient.anonymizedAt) return;
      const settings = resolveOrganizationSettings(shipment.tenant.settings);
      const payload = {
        status: event.toStatus,
        trackingNumber: shipment.trackingNumber,
        carrier: shipment.tenant.name,
        locale: shipment.tenant.defaultLocale,
      };
      const rows: Prisma.NotificationCreateManyInput[] = [];
      if (settings.notifications.email && shipment.recipient.email) {
        rows.push(this.row(event, NotificationChannel.EMAIL, shipment.recipient.email, payload));
      }
      if (settings.notifications.sms && shipment.recipient.phone) {
        rows.push(this.row(event, NotificationChannel.SMS, shipment.recipient.phone, payload));
      }
      if (rows.length) {
        await this.prisma.notification.createMany({ data: rows, skipDuplicates: true });
        // Serverless: no 30-second timer between requests. Deliver now, while
        // the request's background work is kept alive; the per-minute cron
        // retries what fails.
        await this.dispatch();
      }
    } catch (err) {
      this.logger.error(
        `Failed to enqueue notifications: ${(err as Error).message}`,
        undefined,
        'NotificationsService'
      );
    }
  }

  @Cron(CronExpression.EVERY_30_SECONDS, { name: 'notification-dispatch' })
  async dispatch(): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      const due = await this.prisma.notification.findMany({
        where: { status: NotificationStatus.PENDING, nextAttemptAt: { lte: new Date() } },
        orderBy: { nextAttemptAt: 'asc' },
        take: BATCH_SIZE,
      });
      for (const n of due) await this.deliver(n);
      return due.length;
    } finally {
      this.running = false;
    }
  }

  async list(user: RequestUser, page?: number, limit?: number) {
    const tenantId = requireTenantId(user);
    const p = clampPagination(page, limit);
    const where = { tenantId };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: p.skip,
        take: p.limit,
        select: {
          id: true,
          channel: true,
          template: true,
          status: true,
          attempts: true,
          lastError: true,
          sentAt: true,
          createdAt: true,
          shipment: { select: { id: true, trackingNumber: true } },
        },
      }),
      this.prisma.notification.count({ where }),
    ]);
    return { data, total, page: p.page, limit: p.limit };
  }

  private async deliver(n: {
    id: string;
    channel: NotificationChannel;
    destination: string | null;
    attempts: number;
    payload: Prisma.JsonValue;
  }) {
    // Claim: only one worker (or instance) may move this row forward.
    const claimed = await this.prisma.notification.updateMany({
      where: { id: n.id, status: NotificationStatus.PENDING, attempts: n.attempts },
      data: { attempts: { increment: 1 } },
    });
    if (claimed.count !== 1) return;

    const skip = (reason: string) =>
      this.prisma.notification.update({
        where: { id: n.id },
        data: { status: NotificationStatus.SKIPPED, lastError: reason },
      });

    if (!this.enabled)
      return skip('Notifications disabled in this environment (NOTIFICATIONS_ENABLED=false)');
    if (!n.destination) return skip('No destination (recipient anonymised)');
    if (n.channel === NotificationChannel.SMS && !this.sms.isConfigured())
      return skip('SMS provider not configured');

    const payload = (n.payload ?? {}) as {
      status: never;
      trackingNumber: string;
      carrier: string;
      locale: string;
    };
    const copy = notificationCopy(payload.locale, payload.status);
    if (!copy) return skip('No message for this status');
    const base = this.config
      .get<string>('app.frontendUrl', 'http://localhost:3010')
      .replace(/\/$/, '');
    const trackingUrl = `${base}/track/${payload.trackingNumber}`;
    const brand = this.config.get<string>('BRAND_NAME', 'HexaTrace');

    try {
      if (n.channel === NotificationChannel.EMAIL) {
        const res = await this.email.sendEmail({
          to: n.destination,
          subject: `${copy.headline} — ${payload.trackingNumber}`,
          template: 'shipment-status',
          context: {
            ...copy,
            trackingNumber: payload.trackingNumber,
            carrier: payload.carrier,
            trackingUrl,
            brand,
          },
        });
        if (!res.success) throw new Error(res.error ?? 'Email provider error');
      } else {
        await this.sms.send({
          to: n.destination,
          body: `${payload.carrier}: ${copy.headline} (${payload.trackingNumber}). ${trackingUrl}`,
        });
      }
      await this.prisma.notification.update({
        where: { id: n.id },
        data: { status: NotificationStatus.SENT, sentAt: new Date(), lastError: null },
      });
    } catch (err) {
      const attempts = n.attempts + 1;
      const final = attempts >= MAX_ATTEMPTS;
      await this.prisma.notification.update({
        where: { id: n.id },
        data: {
          status: final ? NotificationStatus.FAILED : NotificationStatus.PENDING,
          lastError: (err as Error).message.slice(0, 500),
          nextAttemptAt: new Date(Date.now() + 2 ** attempts * 60_000),
        },
      });
    }
  }

  private row(
    event: ShipmentStatusChangedEvent,
    channel: NotificationChannel,
    destination: string,
    payload: Record<string, string>
  ): Prisma.NotificationCreateManyInput {
    return {
      tenantId: event.tenantId,
      shipmentId: event.shipmentId,
      channel,
      template: `shipment.${event.toStatus}`,
      destination,
      dedupeKey: `${event.eventId}:${channel}`,
      payload,
    };
  }
}
