import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ApiAuthErrors } from '../../common/decorators/api-responses.decorator';
import { RequestUser } from '../../common/authz/types';
import { LogisticsPermission as P } from '../../common/authz/logistics-rbac';
import { StepUp } from '../auth/decorators/step-up.decorator';
import { OrganizationsService } from './organizations.service';
import { MembersService } from './members.service';
import { BusinessRequestsService } from './business-requests.service';
import {
  ApproveBusinessRequestDto,
  CreateMemberDto,
  CreateOrganizationDto,
  ListOrganizationsQueryDto,
  SetOrganizationStatusDto,
  UpdateCurrentOrganizationDto,
  UpdateMemberDto,
} from './dto/organizations.dto';

/** The caller's own organization ("current" = the tenant of the signed-in user). */
@ApiTags('Organization')
@ApiAuthErrors()
@ApiBearerAuth('JWT')
@Controller('organizations/current')
export class CurrentOrganizationController {
  constructor(
    private readonly organizations: OrganizationsService,
    private readonly members: MembersService,
  ) {}

  @RequirePermissions(P.ORG_READ)
  @Get()
  @ApiOperation({ summary: 'Your organization and its effective settings' })
  current(@CurrentUser() user: RequestUser) {
    return this.organizations.current(user);
  }

  @RequirePermissions(P.ORG_MANAGE)
  @Patch()
  @ApiOperation({ summary: 'Edit your organization (country, timezone, currency, proof policy…)' })
  update(@Body() dto: UpdateCurrentOrganizationDto, @CurrentUser() user: RequestUser) {
    return this.organizations.updateCurrent(dto, user);
  }

  @RequirePermissions(P.MEMBERS_READ)
  @Get('members')
  @ApiOperation({ summary: 'Members of your organization' })
  listMembers(@CurrentUser() user: RequestUser) {
    return this.members.list(user);
  }

  @RequirePermissions(P.MEMBERS_MANAGE)
  @Post('members')
  @ApiOperation({
    summary: 'Add a member',
    description: 'Returns a one-time temporary password the member must change at first sign-in.',
  })
  createMember(@Body() dto: CreateMemberDto, @CurrentUser() user: RequestUser) {
    return this.members.create(dto, user);
  }

  @RequirePermissions(P.MEMBERS_MANAGE)
  @Patch('members/:userId')
  @ApiOperation({ summary: 'Change the role of a member or (de)activate them' })
  updateMember(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: UpdateMemberDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.members.update(userId, dto, user);
  }

  @RequirePermissions(P.MEMBERS_MANAGE)
  @Post('members/:userId/reset-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Issue a new temporary password (revokes their sessions)' })
  resetPassword(@Param('userId', ParseUUIDPipe) userId: string, @CurrentUser() user: RequestUser) {
    return this.members.resetPassword(userId, user);
  }
}

/** Platform console — held by SYSTEM_ADMIN only (tenants:* permissions). */
@ApiTags('Platform')
@ApiAuthErrors()
@ApiBearerAuth('JWT')
@Controller('platform')
export class PlatformController {
  constructor(
    private readonly organizations: OrganizationsService,
    private readonly businessRequests: BusinessRequestsService,
  ) {}

  @RequirePermissions('tenants:read')
  @Get('stats')
  @ApiOperation({ summary: 'Platform-wide aggregate counters' })
  stats() {
    return this.organizations.platformStats();
  }

  @RequirePermissions('tenants:read')
  @Get('organizations')
  list(@Query() query: ListOrganizationsQueryDto) {
    return this.organizations.list(query);
  }

  @RequirePermissions('tenants:read')
  @Get('organizations/:id')
  @ApiOperation({ summary: 'Organization profile with aggregate statistics (no parcel data)' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.organizations.findOne(id);
  }

  @RequirePermissions('tenants:manage')
  @Post('organizations')
  @ApiOperation({ summary: 'Onboard a delivery company and its owner account' })
  create(@Body() dto: CreateOrganizationDto, @CurrentUser() user: RequestUser) {
    return this.organizations.create(dto, user);
  }

  @RequirePermissions('tenants:manage')
  @StepUp()
  @Post('organizations/:id/status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Suspend or reactivate an organization (step-up required, audited)' })
  setStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetOrganizationStatusDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.organizations.setStatus(id, dto, user);
  }

  @RequirePermissions('tenants:manage')
  @Post('requests/:id/approve')
  @ApiOperation({
    summary:
      'Approve a business account request: open the organization, the requester becomes its owner',
  })
  approveBusinessRequest(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApproveBusinessRequestDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.businessRequests.approve(id, dto, user);
  }
}
