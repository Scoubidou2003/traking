import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { SystemSettingsService } from '@/server/modules/system-settings/system-settings.service';
import { AuditAction } from '@/server/modules/audit/audit-actions';

/** GET /api/v1/system-settings/:key — backend: SystemSettingsController.findOne. */
export const GET = route({
  id: 'SystemSettingsController.findOne',
  method: 'GET',
  path: '/api/v1/system-settings/:key',
  access: { permissions: ['system:settings:read'] },
  doc: { tag: 'System settings' },
  handler: ({ params, user }) =>
    inject(SystemSettingsService).findByKey(
      params.key as string,
      user!.permissions.includes('system:settings:manage')
    ),
});

/** DELETE /api/v1/system-settings/:key — backend: SystemSettingsController.remove. */
export const DELETE = route({
  id: 'SystemSettingsController.remove',
  method: 'DELETE',
  path: '/api/v1/system-settings/:key',
  access: { permissions: ['system:settings:manage'] },
  audit: { action: AuditAction.SYSTEM_SETTING_DELETED, resource: 'system-setting' },
  status: 204,
  doc: { tag: 'System settings' },
  handler: async ({ params }) => {
    await inject(SystemSettingsService).remove(params.key as string);
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
