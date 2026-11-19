import { NextResponse, type NextRequest } from 'next/server';
import { bootstrapServer } from '@/server/bootstrap';
import { requestContextStorage } from '@/server/http/context';
import { isCronAuthorized, runJob } from '@/server/jobs';
import { cronJob } from '@/server/core/cron';

/**
 * GET /api/cron/<job> — runs one scheduled job (backend: @Cron methods).
 * Called by Vercel Cron with `Authorization: Bearer $CRON_SECRET`; anything
 * else gets a 404, so the jobs are not reachable from outside.
 */
export const maxDuration = 300;
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, ctx: { params: Promise<{ job: string }> }) {
  const { job } = await ctx.params;
  if (!isCronAuthorized(req.headers.get('authorization')) || !cronJob(job)) {
    return NextResponse.json({ statusCode: 404, message: 'Not Found' }, { status: 404 });
  }
  bootstrapServer();
  return requestContextStorage.run({}, async () => {
    const started = Date.now();
    const outcome = await runJob(job);
    return NextResponse.json({ job, ...outcome, durationMs: Date.now() - started });
  });
}
