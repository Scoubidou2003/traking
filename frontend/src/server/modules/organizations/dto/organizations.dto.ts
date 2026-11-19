import { ApiProperty, ApiPropertyOptional } from '@/server/openapi/decorators';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsNumber,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  Validate,
  ValidateNested,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { PaginationDto } from '@/server/common/dto/pagination.dto';
import { ORGANIZATION_ROLE_NAMES } from '@/server/common/authz/logistics-rbac';
import {
  MAX_LOCATION_RETENTION_DAYS,
  PROOF_POLICIES,
  type ProofPolicy,
} from '@/server/modules/organizations/organization-settings';
import { IsCountryCode } from '@/server/modules/countries/countries';

@ValidatorConstraint({ name: 'ianaTimezone' })
export class IsIanaTimezone implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    if (typeof value !== 'string') return false;
    try {
      new Intl.DateTimeFormat('en', { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }
  defaultMessage(): string {
    return 'timezone must be a valid IANA time zone (e.g. Europe/Paris, Africa/Douala)';
  }
}

const CURRENCY = /^[A-Z]{3}$/;
const LOCALES = ['fr', 'en'];
const PHONE = /^\+[1-9]\d{5,14}$/;

export class NotificationSettingsDto {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() email?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() sms?: boolean;
}

export class PublicBookingSettingsDto {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() enabled?: boolean;

  @ApiPropertyOptional({ type: [String], example: ['FR', 'BE'] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(60)
  @IsCountryCode({ each: true })
  servedCountries?: string[];

  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) @Max(60) standardDays?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) @Max(30) expressDays?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) @Max(1_000_000) base?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) @Max(1_000_000) perKg?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(1) @Max(10) expressMultiplier?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) @Max(90) relayDiscountPct?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0.1) @Max(1000) maxWeightKg?: number;
}

export class OrganizationSettingsDto {
  @ApiPropertyOptional({ type: PublicBookingSettingsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PublicBookingSettingsDto)
  publicBooking?: PublicBookingSettingsDto;

  @ApiPropertyOptional({ enum: PROOF_POLICIES })
  @IsOptional()
  @IsIn(PROOF_POLICIES as unknown as string[])
  proofPolicy?: ProofPolicy;

  @ApiPropertyOptional() @IsOptional() @IsBoolean() requireRecipientName?: boolean;
  @ApiPropertyOptional({ description: 'Public live map needs the postal code / phone check.' })
  @IsOptional()
  @IsBoolean()
  liveTrackingRequiresCode?: boolean;

  @ApiPropertyOptional({ type: NotificationSettingsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => NotificationSettingsDto)
  notifications?: NotificationSettingsDto;

  @ApiPropertyOptional({ minimum: 1, maximum: MAX_LOCATION_RETENTION_DAYS })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_LOCATION_RETENTION_DAYS)
  locationRetentionDays?: number;

  @ApiPropertyOptional({ example: 'HXT', description: '2-6 uppercase letters.' })
  @IsOptional()
  @Matches(/^[A-Z]{2,6}$/)
  trackingPrefix?: string;
}

export class UpdateCurrentOrganizationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @IsNotEmpty() @MaxLength(120) name?: string;
  @ApiPropertyOptional({ example: 'FR' }) @IsOptional() @IsCountryCode() countryCode?: string;
  @ApiPropertyOptional({ example: 'Europe/Paris' })
  @IsOptional()
  @Validate(IsIanaTimezone)
  timezone?: string;
  @ApiPropertyOptional({ enum: LOCALES }) @IsOptional() @IsIn(LOCALES) defaultLocale?: string;
  @ApiPropertyOptional({ example: 'EUR' })
  @IsOptional()
  @Matches(CURRENCY)
  defaultCurrency?: string;

  @ApiPropertyOptional({ type: OrganizationSettingsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => OrganizationSettingsDto)
  settings?: OrganizationSettingsDto;
}

export class CreateMemberDto {
  @ApiProperty() @IsEmail() @MaxLength(160) email: string;
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(80) firstName: string;
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(80) lastName: string;
  @ApiPropertyOptional() @IsOptional() @Matches(PHONE) phone?: string;

  @ApiProperty({ enum: ORGANIZATION_ROLE_NAMES })
  @IsIn(ORGANIZATION_ROLE_NAMES as string[])
  role: string;
}

export class UpdateMemberDto {
  @ApiPropertyOptional({ enum: ORGANIZATION_ROLE_NAMES })
  @IsOptional()
  @IsIn(ORGANIZATION_ROLE_NAMES as string[])
  role?: string;

  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
}

export class OwnerInputDto {
  @ApiProperty() @IsEmail() @MaxLength(160) email: string;
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(80) firstName: string;
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(80) lastName: string;
}

/** What describes an organization, shared by direct creation and request approval. */
export class OrganizationFieldsDto {
  @ApiProperty({ example: 'Rapide Express' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @ApiProperty({ example: 'rapide-express' })
  @Matches(/^[a-z][a-z0-9-]{1,62}$/, {
    message: 'slug must be lowercase letters, digits and hyphens',
  })
  slug: string;

  @ApiProperty({ example: 'FR' }) @IsCountryCode() countryCode: string;
  @ApiProperty({ example: 'Europe/Paris' }) @Validate(IsIanaTimezone) timezone: string;
  @ApiProperty({ enum: LOCALES }) @IsIn(LOCALES) defaultLocale: string;
  @ApiProperty({ example: 'EUR' }) @Matches(CURRENCY) defaultCurrency: string;
}

export class CreateOrganizationDto extends OrganizationFieldsDto {
  @ApiProperty({ type: OwnerInputDto })
  @ValidateNested()
  @Type(() => OwnerInputDto)
  owner: OwnerInputDto;
}

export class OwnerNameDto {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(80) firstName: string;
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(80) lastName: string;
}

/**
 * Approve a business account request: the organization is created and the
 * requester becomes its owner (their existing individual account is converted,
 * or a new account is opened). `owner` only names a NEW account.
 */
export class ApproveBusinessRequestDto extends OrganizationFieldsDto {
  @ApiPropertyOptional({ type: OwnerNameDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => OwnerNameDto)
  owner?: OwnerNameDto;
}

export class SetOrganizationStatusDto {
  @ApiProperty() @IsBoolean() active: boolean;

  @ApiPropertyOptional({ description: 'Required when suspending.' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class ListOrganizationsQueryDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) search?: string;
}
