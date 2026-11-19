import type { Constructor } from './di';

/**
 * Scheduled jobs — the equivalent of @nestjs/schedule's @Cron.
 *
 * Serverless: nothing runs in the background between requests. Each job is
 * registered here and run by Vercel Cron, which calls
 * GET /api/cron/<name> on the schedule declared in vercel.json (authenticated
 * with CRON_SECRET). src/server/jobs/__tests__ verifies vercel.json matches this registry. Vercel's finest schedule is one minute.
 */
export enum CronExpression {
  EVERY_30_SECONDS = '*/30 * * * * *',
  EVERY_MINUTE = '*/1 * * * *',
  EVERY_HOUR = '0 0-23/1 * * *',
  EVERY_DAY_AT_2AM = '0 02 * * *',
  EVERY_DAY_AT_3AM = '0 03 * * *',
}

export interface CronJob {
  /** Unique name, used in the cron route URL. */
  name: string;
  /** Schedule of the backend (seconds field allowed). */
  expression: string;
  cls: Constructor;
  method: string;
}

const jobs = new Map<string, CronJob>();

/** `name` is required: it is the job's URL, and class names are minified in production. */
export function Cron(expression: string, options: { name: string }): MethodDecorator {
  return (target, key) => {
    const cls = (target as { constructor: Constructor }).constructor;
    jobs.set(options.name, { name: options.name, expression, cls, method: String(key) });
  };
}

export function cronJobs(): CronJob[] {
  return [...jobs.values()];
}

export function cronJob(name: string): CronJob | undefined {
  return jobs.get(name);
}

/**
 * Vercel Cron schedule for a backend expression: 5 fields, at most once a
 * minute (a 6-field "every 30 seconds" becomes every minute).
 */
export function toVercelSchedule(expression: string): string {
  const fields = expression.trim().split(/\s+/);
  if (fields.length === 6)
    return fields[0].startsWith('*/') ? '* * * * *' : fields.slice(1).join(' ');
  return expression;
}
