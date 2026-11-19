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
import { RolesService } from './roles.service';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { RequestUser } from '../../common/authz/types';
import { Audit } from '../audit/decorators/audit.decorator';

import { CreateRoleDto, SetRolePermissionsDto, UpdateRoleDto } from './dto/roles.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { AuditAction } from '../audit/audit-actions';
import { ApiPaginatedResponse } from '../../common/dto/paginated.dto';
import { ErrorResponseDto } from '../../common/dto/api-error.dto';
import {
  ApiAuthErrors,
  ApiNotFound,
  ApiValidationError,
} from '../../common/decorators/api-responses.decorator';
import { RoleDto } from './dto/roles.dto';

@ApiTags('Roles')
@ApiAuthErrors()
@ApiBearerAuth('JWT')
@Controller('roles')
export class RolesController {
  constructor(private readonly service: RolesService) {}

  @RequirePermissions('roles:read')
  @Get()
  @ApiOperation({ summary: 'List roles (paginated)' })
  @ApiPaginatedResponse(RoleDto, 'Active roles with their permissions.')
  list(@Query() query: PaginationDto) {
    return this.service.list({ page: query.page, limit: query.limit });
  }

  @RequirePermissions('roles:read')
  @Get(':id')
  @ApiOperation({ summary: 'Get a role with its permissions' })
  @ApiOkResponse({ description: 'The role with its permissions.', type: RoleDto })
  @ApiNotFound('role')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.findOne(id);
  }

  @RequirePermissions('roles:create')
  @Audit({ action: AuditAction.ROLE_CREATED, resource: 'role' })
  @Post()
  @ApiOperation({ summary: 'Create a non-system role' })
  @ApiCreatedResponse({ description: 'The created role.', type: RoleDto })
  @ApiValidationError()
  @ApiConflictResponse({
    description: 'A role with this name already exists.',
    type: ErrorResponseDto,
  })
  create(@Body() dto: CreateRoleDto, @CurrentUser() actor: RequestUser) {
    return this.service.create(dto, actor);
  }

  @RequirePermissions('roles:update')
  @Audit({ action: AuditAction.ROLE_UPDATED, resource: 'role' })
  @Patch(':id')
  @ApiOperation({ summary: 'Update name or description of a non-system role' })
  @ApiOkResponse({ description: 'The updated role.', type: RoleDto })
  @ApiValidationError()
  @ApiNotFound('role')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRoleDto) {
    return this.service.update(id, dto);
  }

  @RequirePermissions('roles:delete')
  @Audit({ action: AuditAction.ROLE_DELETED, resource: 'role' })
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete a non-system role' })
  @ApiNoContentResponse({ description: 'Role deleted. No body is returned.' })
  @ApiNotFound('role')
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.service.remove(id);
  }

  @RequirePermissions('permissions:assign')
  @Audit({ action: AuditAction.PERMISSION_ASSIGNED, resource: 'role' })
  @Put(':id/permissions')
  @ApiOperation({ summary: 'Replace the permissions attached to a non-system role' })
  @ApiOkResponse({ description: 'The role with its updated permissions.', type: RoleDto })
  @ApiValidationError()
  @ApiNotFound('role or permission')
  setPermissions(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetRolePermissionsDto,
    @CurrentUser() actor: RequestUser,
  ) {
    return this.service.setPermissions(id, dto, actor);
  }
}
