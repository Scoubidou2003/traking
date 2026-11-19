import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { FeatureFlagsService } from './feature-flags.service';
import { Authenticated } from '../../common/decorators/authenticated.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { StepUp } from '../auth/decorators/step-up.decorator';
import { Audit } from '../audit/decorators/audit.decorator';

import {
  CreateFeatureFlagDto,
  FeatureFlagDto,
  FeatureFlagOverrideDto,
  ListOverridesQueryDto,
  SetFeatureOverrideDto,
  UpdateFeatureFlagDto,
} from './dto/feature-flags.dto';
import { AuditAction } from '../audit/audit-actions';
import { ApiPaginatedResponse } from '../../common/dto/paginated.dto';
import {
  ApiAuthErrors,
  ApiNotFound,
  ApiValidationError,
} from '../../common/decorators/api-responses.decorator';
import { ErrorResponseDto } from '../../common/dto/api-error.dto';

@ApiTags('Feature Flags')
@ApiAuthErrors()
@ApiBearerAuth('JWT')
@Controller('features')
export class FeatureFlagsController {
  constructor(private readonly service: FeatureFlagsService) {}

  // ---------------------------------------------------------------------------
  // Bootstrap — any signed-in user. The frontend reads this once after login to
  // decide which modules/sub-features to render.
  // ---------------------------------------------------------------------------

  @Authenticated()
  @Get()
  @ApiOperation({
    summary: 'Resolved feature flags for the current user',
    description:
      'Returns `{ features: { "<key>": boolean } }` — the effective on/off state of every flag for the caller, after applying the module hierarchy and their per-account overrides. Poll or re-fetch after login.',
  })
  @ApiOkResponse({
    description:
      'Flag key to its effective value for the caller, with the key hierarchy ' +
      'and any per-account override already applied.',
    schema: {
      type: 'object',
      additionalProperties: { type: 'boolean' },
      example: { beta: false, 'beta.new-dashboard': true },
    },
  })
  async myFeatures(@CurrentUser('id') userId: string) {
    return { features: await this.service.resolveForUser(userId) };
  }

  // ---------------------------------------------------------------------------
  // Administration — flag definitions
  // ---------------------------------------------------------------------------

  @RequirePermissions('features:read')
  @Get('definitions')
  @ApiOperation({ summary: 'List all feature flag definitions with override counts' })
  @ApiOkResponse({ description: 'Every flag definition.', type: [FeatureFlagDto] })
  listFlags() {
    return this.service.listFlags();
  }

  @RequirePermissions('features:manage')
  @StepUp()
  @Audit({ action: AuditAction.FEATURE_FLAG_CREATED, resource: 'feature-flag' })
  @Post('definitions')
  @ApiOperation({ summary: 'Create a feature flag' })
  @ApiCreatedResponse({ description: 'The created flag.', type: FeatureFlagDto })
  @ApiValidationError()
  @ApiConflictResponse({
    description: 'A flag with this key already exists.',
    type: ErrorResponseDto,
  })
  create(@Body() dto: CreateFeatureFlagDto, @CurrentUser('id') actorId: string) {
    return this.service.createFlag(dto, actorId);
  }

  @RequirePermissions('features:manage')
  @StepUp()
  @Audit({ action: AuditAction.FEATURE_FLAG_UPDATED, resource: 'feature-flag' })
  @Patch('definitions/:key')
  @ApiOperation({ summary: 'Update a flag description or toggle its global default (kill-switch)' })
  @ApiOkResponse({ description: 'The updated flag.', type: FeatureFlagDto })
  @ApiValidationError()
  @ApiNotFound('flag')
  update(
    @Param('key') key: string,
    @Body() dto: UpdateFeatureFlagDto,
    @CurrentUser('id') actorId: string,
  ) {
    return this.service.updateFlag(key, dto, actorId);
  }

  @RequirePermissions('features:manage')
  @StepUp()
  @Audit({ action: AuditAction.FEATURE_FLAG_DELETED, resource: 'feature-flag' })
  @Delete('definitions/:key')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a non-system feature flag (its overrides cascade)' })
  @ApiNoContentResponse({ description: 'Flag deleted. No body is returned.' })
  @ApiNotFound('flag')
  async remove(@Param('key') key: string) {
    await this.service.deleteFlag(key);
  }

  // ---------------------------------------------------------------------------
  // Administration — per-account overrides ("enable this beta for these users")
  // ---------------------------------------------------------------------------

  @RequirePermissions('features:read')
  @Get('definitions/:key/overrides')
  @ApiOperation({ summary: 'List the per-account overrides on a flag' })
  @ApiPaginatedResponse(FeatureFlagOverrideDto, 'Per-account overrides for this flag.')
  @ApiNotFound('flag')
  listOverrides(@Param('key') key: string, @Query() query: ListOverridesQueryDto) {
    return this.service.listOverrides(key, { page: query.page, limit: query.limit });
  }

  @RequirePermissions('features:manage')
  @StepUp()
  @Audit({ action: AuditAction.FEATURE_FLAG_OVERRIDE_SET, resource: 'feature-flag' })
  @Put('definitions/:key/overrides')
  @ApiOperation({
    summary: 'Set an override — force the flag ON or OFF for one account',
    description:
      'Idempotent upsert. Use `enabled: true` with a globally-OFF flag to open a closed beta to specific test users.',
  })
  @ApiOkResponse({ description: 'The override.', type: FeatureFlagOverrideDto })
  @ApiValidationError()
  @ApiNotFound('flag or account')
  setOverride(
    @Param('key') key: string,
    @Body() dto: SetFeatureOverrideDto,
    @CurrentUser('id') actorId: string,
  ) {
    return this.service.setOverride(key, dto, actorId);
  }

  @RequirePermissions('features:manage')
  @StepUp()
  @Audit({ action: AuditAction.FEATURE_FLAG_OVERRIDE_REMOVED, resource: 'feature-flag' })
  @Delete('definitions/:key/overrides/:userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove an override — the account falls back to the global default' })
  @ApiNoContentResponse({ description: 'Override removed. No body is returned.' })
  @ApiNotFound('flag or override')
  async removeOverride(@Param('key') key: string, @Param('userId', ParseUUIDPipe) userId: string) {
    await this.service.removeOverride(key, userId);
  }
}
