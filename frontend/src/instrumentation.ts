/**
 * Next.js startup hook (once per server instance).
 *
 * Outside Vercel (development, self-hosted `next start`) the scheduled jobs of
 * the API run in-process, as they did in the NestJS backend. On Vercel they
 * are triggered by Vercel Cron (vercel.json) and nothing is started here.
 * SCHEDULER_ENABLED=false turns the in-process scheduler off. Sentry is
 * initialized here too (backend: main.ts).
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { initializeSentry } = await import('./server/monitoring/sentry');
  await initializeSentry();
  if (process.env.VERCEL || process.env.NODE_ENV === 'test') return;
  if (process.env.SCHEDULER_ENABLED === 'false') return;
  const { startScheduler } = await import('./server/jobs/scheduler');
  startScheduler();
}
