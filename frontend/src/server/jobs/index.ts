import { timingSafeEqual } from 'crypto';
import { inject } from '../core/di';
import { cronJob, cronJobs, type CronJob } from '../core/cron';
import { kv } from '../core/kv';
import { logger } from '../logging/logger';
// Every class with @Cron methods, so the registry is complete when this loads.
import { AuditArchiveJob } from '../modules/jobs/audit-archive.job';
import { LogArchiveJob } from '../modules/jobs/log-archive.job';
import { LogBucketPurgeJob } from '../modules/jobs/log-bucket-purge.job';
import { TokenCleanupJob } from '../modules/jobs/token-cleanup.job';
import { LocationsService } from '../modules/locations/locations.service';
import { NotificationsService } from '../modules/notifications/notifications.service';
import { DemoDriveService } from '../modules/dispatch/demo-drive.service';

/**
 * Scheduled jobs of the backend (@nestjs/schedule), run on serverless:
 * Vercel Cron calls GET /api/cron/<name> on the schedules of vercel.json;
 * outside Vercel the in-process scheduler (src/instrumentation.ts) does.
 * A job never runs twice at the same time across instances (lock in the
 * shared store), as the single NestJS process guaranteed.
 */
export const JOB_CLASSES = [
  AuditArchiveJob,
  LogArchiveJob,
  LogBucketPurgeJob,
  TokenCleanupJob,
  LocationsService,
  NotificationsService,
  DemoDriveService,
];

export function listJobs(): CronJob[] {
  return cronJobs();
}

/** Max run time of a job (the cron route's maxDuration is 300 s). */
const LOCK_MS = 300_000;

export async function runJob(name: string): Promise<{ ran: boolean; result?: unknown }> {
  const job = cronJob(name);
  if (!job) throw new Error(`Unknown job ${name}`);
  const lockKey = `cron-lock:${name}`;
  if (!(await kv().setIfAbsent(lockKey, Date.now(), LOCK_MS))) return { ran: false };
  const started = Date.now();
  try {
    const instance = inject(job.cls) as Record<string, () => Promise<unknown>>;
    const result = await instance[job.method]();
    return { ran: true, result };
  } catch (err) {
    logger.error(`Job ${name} failed: ${(err as Error).message}`, (err as Error).stack, 'Cron');
    throw err;
  } finally {
    await kv().del(lockKey);
    logger.debug(`Job ${name} finished in ${Date.now() - started}ms`, 'Cron');
  }
}

/** Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`. */
export function isCronAuthorized(header: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || !header) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(header);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
