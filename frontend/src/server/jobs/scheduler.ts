import { CronJob as Schedule } from 'cron';
import { bootstrapServer } from '../bootstrap';
import { requestContextStorage } from '../http/context';
import { logger } from '../logging/logger';
import { listJobs, runJob } from './index';

/**
 * In-process scheduler for long-running servers (local development, or a
 * self-hosted `next start`): the backend's schedules, with the same `cron`
 * library @nestjs/schedule used — seconds included. On Vercel, Vercel Cron
 * calls the cron route instead and this never starts.
 */
let started = false;

export function startScheduler(): void {
  if (started) return;
  started = true;
  bootstrapServer();
  for (const job of listJobs()) {
    Schedule.from({
      cronTime: job.expression,
      start: true,
      onTick: () =>
        void requestContextStorage.run({}, () =>
          runJob(job.name).catch(err =>
            logger.error(`Scheduled job ${job.name} failed: ${(err as Error).message}`, undefined, 'Scheduler')
          )
        ),
    });
  }
  logger.log(`In-process scheduler started (${listJobs().length} jobs)`, 'Scheduler');
}
