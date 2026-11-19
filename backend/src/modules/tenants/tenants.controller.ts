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
import { TenantsService } from './tenants.service';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { StepUp } from '../auth/decorators/step-up.decorator';
import { CreateTenantDto, ListTenantsQueryDto, UpdateTenantDto } from './dto/tenants.dto';
import { ApiPaginatedResponse } from '../../common/dto/paginated.dto';
import { ErrorResponseDto } from '../../common/dto/api-error.dto';
import {
  ApiAuthErrors,
  ApiNotFound,
  ApiValidationError,
} from '../../common/decorators/api-responses.decorator';
import { TenantDto } from './dto/tenants.dto';

/**
 * Tenant registry — a system-level entity. Every route is control-plane and
 * gated by tenants:* (held only by SYSTEM_ADMIN).
 */
@ApiTags('Tenants')
@ApiAuthErrors()
@ApiBearerAuth('JWT')
@Controller('tenants')
export class TenantsController {
  constructor(private readonly service: TenantsService) {}

  @RequirePermissions('tenants:read')
  @Get()
  @ApiOperation({ summary: 'List tenants (paginated)' })
  @ApiPaginatedResponse(TenantDto, 'Active tenants, newest first.')
  list(@Query() query: ListTenantsQueryDto) {
    return this.service.list({ page: query.page, limit: query.limit });
  }

  @RequirePermissions('tenants:read')
  @Get(':id')
  @ApiOperation({ summary: 'Get a tenant by id' })
  @ApiOkResponse({ description: 'The tenant.', type: TenantDto })
  @ApiNotFound('tenant')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.findOne(id);
  }

  @RequirePermissions('tenants:manage')
  @StepUp()
  @Post()
  @ApiOperation({ summary: 'Create a tenant' })
  @ApiCreatedResponse({ description: 'The created tenant.', type: TenantDto })
  @ApiValidationError()
  @ApiConflictResponse({
    description: 'A tenant with this slug already exists.',
    type: ErrorResponseDto,
  })
  create(@Body() dto: CreateTenantDto, @CurrentUser('id') actorId: string) {
    return this.service.create(dto, actorId);
  }

  @RequirePermissions('tenants:manage')
  @StepUp()
  @Patch(':id')
  @ApiOperation({ summary: 'Update a tenant (rename / activate / deactivate)' })
  @ApiOkResponse({ description: 'The updated tenant.', type: TenantDto })
  @ApiValidationError()
  @ApiNotFound('tenant')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTenantDto) {
    return this.service.update(id, dto);
  }

  @RequirePermissions('tenants:manage')
  @StepUp()
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete (deactivate) a tenant' })
  @ApiNoContentResponse({ description: 'Tenant soft-deleted. No body is returned.' })
  @ApiNotFound('tenant')
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.service.remove(id);
  }
}
