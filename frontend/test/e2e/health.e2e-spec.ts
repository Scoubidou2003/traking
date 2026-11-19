import request from 'supertest';
import { createTestApp, TestContext } from './utils/app.factory';

describe('Health (e2e)', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.close();
  });

  // The memory_rss / disk thresholds are environment-sensitive (a jest worker
  // alone can exceed the 150MB RSS budget), so the aggregate status may be 503.
  // The invariant we assert is that the endpoint is reachable + public and that
  // the database connection is healthy regardless of the memory/disk verdict.
  it('GET /api/v1/health is public and reports the database as healthy', async () => {
    const res = await request(ctx.app.getHttpServer()).get('/api/v1/health');

    expect([200, 503]).toContain(res.status);

    // HealthController.run() returns the same `{ status, details }` shape for
    // both outcomes — it catches Terminus's ServiceUnavailableException so the
    // global filter never rewrites the body. So the DB assertion is the same
    // either way; only the aggregate status differs.
    expect(res.body.details.database.status).toBe('up');
    expect(res.body.status).toBe(res.status === 200 ? 'ok' : 'error');
  });
});
