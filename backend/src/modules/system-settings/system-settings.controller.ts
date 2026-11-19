import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Put } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import { SystemSettingsService } from './system-settings.service';
import { SystemSettingDto, UpsertSystemSettingDto } from './dto/system-settings.dto';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequestUser } from '../../common/authz/types';
import { Audit } from '../audit/decorators/audit.decorator';
import { AuditAction } from '../audit/audit-actions';
import { ErrorResponseDto } from '../../common/dto/api-error.dto';
import {
  ApiAuthErrors,
  ApiNotFound,
  ApiValidationError,
} from '../../common/decorators/api-responses.decorator';

/**
 * Platform-wide settings (control plane).
 *
 * Read needs `system:settings:read`, writes need `system:settings:manage` —
 * both held by SYSTEM_ADMIN only, never by a tenant SUPER_ADMIN.
 *
 * This is runtime configuration an operator flips without a deploy. Deployment
 * configuration (database URL, JWT secrets, SMTP credentials) stays in env vars
 * where it is validated at boot and never exposed over the API.
 */
@ApiTags('Admin · System settings')
@ApiAuthErrors()
@ApiBearerAuth('JWT')
@Controller('system-settings')
export class SystemSettingsController {
  constructor(private readonly service: SystemSettingsService) {}

  /** Whether this caller may see secret values. */
  private canManage(user: RequestUser): boolean {
    return user.permissions.includes('system:settings:manage');
  }

  @RequirePermissions('system:settings:read')
  @Get()
  @ApiOperation({
    summary: 'List every system setting',
    description:
      'Values of settings flagged `isSecret` are returned as null unless the ' +
      'caller also holds system:settings:manage.',
  })
  @ApiOkResponse({ type: [SystemSettingDto] })
  list(@CurrentUser() user: RequestUser) {
    return this.service.list(this.canManage(user));
  }

  @RequirePermissions('system:settings:read')
  @Get(':key')
  @ApiOperation({ summary: 'Read one system setting by key' })
  @ApiOkResponse({ type: SystemSettingDto })
  @ApiNotFound('setting')
  findOne(@Param('key') key: string, @CurrentUser() user: RequestUser) {
    return this.service.findByKey(key, this.canManage(user));
  }

  @RequirePermissions('system:settings:manage')
  @Audit({ action: AuditAction.SYSTEM_SETTING_UPDATED, resource: 'system-setting' })
  @Put()
  @ApiOperation({
    summary: 'Create or update a setting by key',
    description: 'Idempotent upsert. Omitted metadata fields keep their current values.',
  })
  @ApiOkResponse({ description: 'The created or updated setting.', type: SystemSettingDto })
  @ApiValidationError()
  @ApiBadRequestResponse({
    description: 'The value does not match the declared valueType.',
    type: ErrorResponseDto,
  })
  upsert(@Body() dto: UpsertSystemSettingDto, @CurrentUser('id') actorId: string) {
    return this.service.upsert(dto, actorId);
  }

  @RequirePermissions('system:settings:manage')
  @Audit({ action: AuditAction.SYSTEM_SETTING_DELETED, resource: 'system-setting' })
  @Delete(':key')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a setting' })
  @ApiNoContentResponse({ description: 'Setting deleted. No body is returned.' })
  @ApiBadRequestResponse({
    description: 'Seeded system settings cannot be deleted.',
    type: ErrorResponseDto,
  })
  @ApiNotFound('setting')
  async remove(@Param('key') key: string) {
    await this.service.remove(key);
  }
}
