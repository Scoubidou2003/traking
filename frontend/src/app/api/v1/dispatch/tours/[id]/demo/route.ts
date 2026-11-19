import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { DispatchService } from '@/server/modules/dispatch/dispatch.service';
import { DemoDto } from '@/server/modules/dispatch/dto/http.dto';
import { DEMO_RUN_MS, DemoDriveService } from '@/server/modules/dispatch/demo-drive.service';
import { after } from 'next/server';

/** POST /api/v1/dispatch/tours/:id/demo — backend: DispatchController.demo. */
export const POST = route<DemoDto>({
  id: 'DispatchController.demo',
  method: 'POST',
  path: '/api/v1/dispatch/tours/:id/demo',
  access: { permissions: [P.TOURS_MANAGE] },
  status: 200,
  params: { id: parseUUID },
  body: DemoDto,
  doc: { tag: 'Dispatch' },
  handler: async ({ params, body, user }) => {
    const status = await inject(DispatchService).demo(
      params.id as string,
      body.speedKmh ?? 40,
      user!
    );
    // Start driving now rather than at the next minute's cron run.
    const run = () => inject(DemoDriveService).runFor(DEMO_RUN_MS);
    try {
      after(run);
    } catch {
      void run();
    }
    return status;
  },
});

/** DELETE /api/v1/dispatch/tours/:id/demo — backend: DispatchController.stopDemo. */
export const DELETE = route({
  id: 'DispatchController.stopDemo',
  method: 'DELETE',
  path: '/api/v1/dispatch/tours/:id/demo',
  access: { permissions: [P.TOURS_MANAGE] },
  params: { id: parseUUID },
  doc: { tag: 'Dispatch' },
  handler: ({ params, user }) => inject(DispatchService).stopDemo(params.id as string, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
