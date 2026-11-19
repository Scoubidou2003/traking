import {
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
  PartialType,
} from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ApiAuthErrors } from '../../common/decorators/api-responses.decorator';
import { RequestUser } from '../../common/authz/types';
import { requireTenantId } from '../../common/authz/tenant-context';
import { LogisticsPermission as P } from '../../common/authz/logistics-rbac';
import { ConflictException, NotFoundException } from '../../common/exceptions/custom-exceptions';
import { stampCreate, stampUpdate } from '../../common/utils/actor-stamp.util';
import { t } from '../../common/i18n/translate.util';
import { IsCountryCode } from '../countries/countries';

export class CreateAgencyDto {
  @ApiProperty({ example: 'Paris Nord' }) @IsString() @IsNotEmpty() @MaxLength(120) name: string;

  @ApiProperty({ example: 'PAR-01', description: 'Unique within the organization.' })
  @Matches(/^[A-Z0-9][A-Z0-9-]{1,19}$/, {
    message: 'code must be 2-20 uppercase letters, digits or hyphens',
  })
  code: string;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) addressLine1?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) addressLine2?: string;
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(100) city: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) postalCode?: string;
  @ApiProperty({ example: 'FR' }) @IsCountryCode() countryCode: string;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(-90) @Max(90) latitude?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(-180) @Max(180) longitude?: number;
  @ApiPropertyOptional() @IsOptional() @Matches(/^\+[1-9]\d{5,14}$/) phone?: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() email?: string;
}

export class UpdateAgencyDto extends PartialType(CreateAgencyDto) {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
}

export class ListAgenciesQueryDto {
  @ApiPropertyOptional({ description: 'Include inactive agencies.' })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  includeInactive?: boolean;
}

@Injectable()
export class AgenciesService {
  constructor(private readonly prisma: PrismaService) {}

  list(user: RequestUser, includeInactive = false) {
    const tenantId = requireTenantId(user);
    return this.prisma.agency.findMany({
      where: { tenantId, ...(!includeInactive && { isActive: true }) },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    });
  }

  async findOne(id: string, user: RequestUser) {
    const agency = await this.prisma.agency.findFirst({
      where: { id, tenantId: requireTenantId(user) },
    });
    if (!agency) throw new NotFoundException(t('logistics.agencies.notFound', 'Agency not found'));
    return agency;
  }

  async create(dto: CreateAgencyDto, user: RequestUser) {
    const tenantId = requireTenantId(user);
    try {
      return await this.prisma.agency.create({
        data: { ...dto, tenantId, ...stampCreate(user.id) },
      });
    } catch (err) {
      throw this.mapConflict(err);
    }
  }

  async update(id: string, dto: UpdateAgencyDto, user: RequestUser) {
    await this.findOne(id, user);
    try {
      return await this.prisma.agency.update({
        where: { id },
        data: { ...dto, ...stampUpdate(user.id) },
      });
    } catch (err) {
      throw this.mapConflict(err);
    }
  }

  private mapConflict(err: unknown) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return new ConflictException(
        t('logistics.agencies.codeExists', 'An agency with this code already exists'),
      );
    }
    return err;
  }
}

@ApiTags('Agencies')
@ApiAuthErrors()
@ApiBearerAuth('JWT')
@Controller('agencies')
export class AgenciesController {
  constructor(private readonly service: AgenciesService) {}

  @RequirePermissions(P.AGENCIES_READ)
  @Get()
  @ApiOperation({ summary: "List the organization's agencies" })
  list(@Query() query: ListAgenciesQueryDto, @CurrentUser() user: RequestUser) {
    return this.service.list(user, query.includeInactive);
  }

  @RequirePermissions(P.AGENCIES_READ)
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser) {
    return this.service.findOne(id, user);
  }

  @RequirePermissions(P.AGENCIES_MANAGE)
  @Post()
  @ApiOperation({ summary: 'Create an agency' })
  create(@Body() dto: CreateAgencyDto, @CurrentUser() user: RequestUser) {
    return this.service.create(dto, user);
  }

  @RequirePermissions(P.AGENCIES_MANAGE)
  @Patch(':id')
  @ApiOperation({ summary: 'Edit or (de)activate an agency' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAgencyDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.service.update(id, dto, user);
  }
}

@Module({
  controllers: [AgenciesController],
  providers: [AgenciesService],
  exports: [AgenciesService],
})
export class AgenciesModule {}
