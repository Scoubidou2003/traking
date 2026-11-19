import {
  Body,
  Controller,
  DefaultValuePipe,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseEnumPipe,
  ParseIntPipe,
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
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { UserType } from '@prisma/client';
import { UsersService } from './users.service';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { Authenticated } from '../../common/decorators/authenticated.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequestUser } from '../../common/authz/types';
import { Audit } from '../audit/decorators/audit.decorator';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { CreateUserDto, SetUserRolesDto, UpdateUserDto, UserDto } from './dto/user-management.dto';
import { ApiPaginatedResponse } from '../../common/dto/paginated.dto';
import { ErrorResponseDto } from '../../common/dto/api-error.dto';
import {
  ApiAuthErrors,
  ApiNotFound,
  ApiValidationError,
} from '../../common/decorators/api-responses.decorator';
import { MessageResponseDto } from '../auth/dto/auth-response.dto';
import { t } from '../../common/i18n/translate.util';
import { AuditAction } from '../audit/audit-actions';

@ApiTags('Users')
@ApiAuthErrors()
@ApiBearerAuth('JWT')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  // ---------------------------------------------------------------------------
  // Self endpoints (any signed-in account). Declared before :id so that the
  // literal `me` segment is never captured by the :id route.
  // ---------------------------------------------------------------------------

  @Authenticated()
  @Get('me')
  @ApiOperation({ summary: 'Get your own profile (works for users and admins alike)' })
  @ApiOkResponse({ description: 'Your own profile.', type: UserDto })
  async getOwn(@CurrentUser('id') userId: string) {
    return this.usersService.getOwnProfile(userId);
  }

  @RequirePermissions('profile:update:own')
  @Patch('me')
  @ApiOperation({ summary: 'Update your own profile fields' })
  @ApiOkResponse({ description: 'Profile updated.', type: MessageResponseDto })
  @ApiValidationError()
  async updateOwn(
    @CurrentUser('id') userId: string,
    @Body() dto: UpdateProfileDto,
  ): Promise<MessageResponseDto> {
    await this.usersService.updateOwnProfile(userId, dto);
    return { message: t('common.messages.profileUpdated', 'Profile updated.') };
  }

  // ---------------------------------------------------------------------------
  // User management (permission-guarded)
  // ---------------------------------------------------------------------------

  @RequirePermissions('users:read')
  @Get()
  @ApiOperation({ summary: 'List accounts (users + admins) with their roles' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'type', required: false, enum: UserType })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiPaginatedResponse(UserDto, 'Accounts with their roles, newest first.')
  list(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
    @Query('type', new ParseEnumPipe(UserType, { optional: true })) type?: UserType,
    @Query('search') search?: string,
  ) {
    return this.usersService.list({ page, limit, type, search });
  }

  @RequirePermissions('users:read')
  @Get(':id')
  @ApiOperation({ summary: 'Get one account by id' })
  @ApiOkResponse({ description: 'The account with its roles.', type: UserDto })
  @ApiNotFound('account')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.usersService.findOne(id);
  }

  @RequirePermissions('users:create')
  @Audit({ action: AuditAction.ACCOUNT_CREATED, resource: 'account' })
  @Post()
  @ApiOperation({
    summary: 'Create a USER or ADMIN account (admin invite email is sent for non-USER)',
  })
  @ApiCreatedResponse({ description: 'The created account.', type: UserDto })
  @ApiValidationError()
  @ApiConflictResponse({
    description: 'An account with this email already exists.',
    type: ErrorResponseDto,
  })
  create(@Body() dto: CreateUserDto, @CurrentUser() actor: RequestUser) {
    return this.usersService.create(dto, actor);
  }

  @RequirePermissions('users:update')
  @Patch(':id')
  @ApiOperation({ summary: 'Update profile fields or active status' })
  @ApiOkResponse({ description: 'The updated account.', type: UserDto })
  @ApiValidationError()
  @ApiNotFound('account')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser() actor: RequestUser,
  ) {
    return this.usersService.update(id, dto, actor);
  }

  @RequirePermissions('users:disable')
  @Audit({ action: AuditAction.ACCOUNT_DISABLED, resource: 'account' })
  @Post(':id/disable')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Disable the account and revoke all refresh tokens' })
  @ApiOkResponse({ description: 'The disabled account.', type: UserDto })
  @ApiNotFound('account')
  disable(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: RequestUser) {
    return this.usersService.disable(id, actor);
  }

  @RequirePermissions('users:disable')
  @Audit({ action: AuditAction.ACCOUNT_ENABLED, resource: 'account' })
  @Post(':id/enable')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Re-enable a disabled account' })
  @ApiOkResponse({ description: 'The re-enabled account.', type: UserDto })
  @ApiNotFound('account')
  enable(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: RequestUser) {
    return this.usersService.enable(id, actor);
  }

  @RequirePermissions('users:delete')
  @Audit({ action: AuditAction.ACCOUNT_DELETED, resource: 'account' })
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Hard-delete the account row' })
  @ApiNoContentResponse({ description: 'Account deleted. No body is returned.' })
  @ApiNotFound('account')
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: RequestUser) {
    await this.usersService.hardDelete(id, actor);
  }

  @RequirePermissions('roles:assign')
  @Audit({ action: AuditAction.ROLE_GRANTED, resource: 'account' })
  @Put(':id/roles')
  @ApiOperation({ summary: 'Replace the account roles' })
  @ApiOkResponse({ description: 'The account with its updated roles.', type: UserDto })
  @ApiValidationError()
  @ApiNotFound('account or role')
  setRoles(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetUserRolesDto,
    @CurrentUser() actor: RequestUser,
  ) {
    return this.usersService.setRoles(id, dto, actor);
  }
}
