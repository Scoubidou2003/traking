import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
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
import { PermissionsService } from './permissions.service';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { Audit } from '../audit/decorators/audit.decorator';

import { CreatePermissionDto } from './dto/permissions.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { AuditAction } from '../audit/audit-actions';
import { ApiPaginatedResponse } from '../../common/dto/paginated.dto';
import { ErrorResponseDto } from '../../common/dto/api-error.dto';
import {
  ApiAuthErrors,
  ApiNotFound,
  ApiValidationError,
} from '../../common/decorators/api-responses.decorator';
import { PermissionDto } from './dto/permissions.dto';

@ApiTags('Permissions')
@ApiAuthErrors()
@ApiBearerAuth('JWT')
@Controller('permissions')
export class PermissionsController {
  constructor(private readonly service: PermissionsService) {}

  @RequirePermissions('permissions:read')
  @Get()
  @ApiOperation({ summary: 'List permissions (paginated)' })
  @ApiPaginatedResponse(PermissionDto, 'The permission catalogue.')
  list(@Query() query: PaginationDto) {
    return this.service.list({ page: query.page, limit: query.limit });
  }

  @RequirePermissions('permissions:read')
  @Get(':id')
  @ApiOperation({ summary: 'Get a permission by id' })
  @ApiOkResponse({ description: 'The permission.', type: PermissionDto })
  @ApiNotFound('permission')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.findOne(id);
  }

  @RequirePermissions('permissions:create')
  @Audit({ action: AuditAction.PERMISSION_CREATED, resource: 'permission' })
  @Post()
  @ApiOperation({ summary: 'Create a non-system permission' })
  @ApiCreatedResponse({ description: 'The created permission.', type: PermissionDto })
  @ApiValidationError()
  @ApiConflictResponse({
    description: 'A permission with this name already exists.',
    type: ErrorResponseDto,
  })
  create(@Body() dto: CreatePermissionDto) {
    return this.service.create(dto);
  }

  @RequirePermissions('permissions:delete')
  @Audit({ action: AuditAction.PERMISSION_DELETED, resource: 'permission' })
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a non-system permission' })
  @ApiNoContentResponse({ description: 'Permission deleted. No body is returned.' })
  @ApiNotFound('permission')
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.service.remove(id);
  }
}
