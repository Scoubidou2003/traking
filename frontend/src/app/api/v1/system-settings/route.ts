import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { SystemSettingsService } from '@/server/modules/system-settings/system-settings.service';
import { UpsertSystemSettingDto } from '@/server/modules/system-settings/dto/system-settings.dto';
import { AuditAction } from '@/server/modules/audit/audit-actions';

/** GET /api/v1/system-settings — backend: SystemSettingsController.list. */
export const GET = route({
  id: 'SystemSettingsController.list',
  method: 'GET',
  path: '/api/v1/system-settings',
  access: { permissions: ['system:settings:read'] },
  doc: { tag: 'System settings' },
  handler: ({ user }) =>
    inject(SystemSettingsService).list(user!.permissions.includes('system:settings:manage')),
});

/** PUT /api/v1/system-settings — backend: SystemSettingsController.upsert. */
export const PUT = route<UpsertSystemSettingDto>({
  id: 'SystemSettingsController.upsert',
  method: 'PUT',
  path: '/api/v1/system-settings',
  access: { permissions: ['system:settings:manage'] },
  audit: { action: AuditAction.SYSTEM_SETTING_UPDATED, resource: 'system-setting' },
  body: UpsertSystemSettingDto,
  doc: { tag: 'System settings' },
  handler: ({ body, user }) => inject(SystemSettingsService).upsert(body, user!.id),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
