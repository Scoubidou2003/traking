import { ApiProperty, ApiPropertyOptional } from '@/server/openapi/decorators';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ServiceLevel, ShipmentStatus } from '@prisma/client';
import { PaginationDto } from '@/server/common/dto/pagination.dto';
import { IsCountryCode } from '@/server/modules/countries/countries';

/** E.164-ish: a leading + and 6–15 digits. Formatting is the client's job. */
const PHONE = /^\+[1-9]\d{5,14}$/;

export class RecipientInputDto {
  @ApiProperty({ example: 'Claire Martin' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @ApiPropertyOptional({ example: '+33612345678', description: 'International format (E.164).' })
  @IsOptional()
  @Matches(PHONE, { message: 'phone must be in international format, e.g. +33612345678' })
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  @MaxLength(160)
  email?: string;

  @ApiProperty({ example: '12 rue des Lilas' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  addressLine1: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  addressLine2?: string;

  @ApiProperty({ example: 'Lyon' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  city: string;

  @ApiPropertyOptional({ description: 'Optional — not every country uses postal codes.' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  postalCode?: string;

  @ApiProperty({ example: 'FR' })
  @IsCountryCode()
  countryCode: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  instructions?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;
}

export class CreateShipmentDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Shipper (customer) of this parcel.' })
  @IsOptional()
  @IsUUID()
  customerId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Reuse an existing recipient.' })
  @IsOptional()
  @IsUUID()
  recipientId?: string;

  @ApiPropertyOptional({ type: RecipientInputDto, description: 'Or create a new recipient.' })
  @IsOptional()
  @ValidateNested()
  @Type(() => RecipientInputDto)
  recipient?: RecipientInputDto;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Agency the parcel leaves from (the departure point shown to the company and the recipient).',
  })
  @IsOptional()
  @IsUUID()
  originAgencyId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Arrival agency: the collection point for RELAY parcels, otherwise the agency the courier leaves from.',
  })
  @IsOptional()
  @IsUUID()
  destinationAgencyId?: string;

  @ApiPropertyOptional({
    enum: ServiceLevel,
    description:
      'RELAY: the recipient collects the parcel at destinationAgencyId (required). Default STANDARD: delivered to the address.',
  })
  @IsOptional()
  @IsEnum(ServiceLevel)
  serviceLevel?: ServiceLevel;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({ description: 'Weight in grams.' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  weightGrams?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  lengthCm?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  widthCm?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  heightCm?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  deliveryInstructions?: string;

  @ApiPropertyOptional({ description: 'Only set when the date is actually committed to.' })
  @IsOptional()
  @IsDateString()
  estimatedDeliveryAt?: string;

  @ApiPropertyOptional({ description: "Order reference in the shipper's system." })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  externalReference?: string;
}

export class UpdateRecipientDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @IsNotEmpty() @MaxLength(120) name?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(PHONE) phone?: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() @MaxLength(160) email?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  addressLine1?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) addressLine2?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @IsNotEmpty() @MaxLength(100) city?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) postalCode?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) instructions?: string;
}

export class UpdateShipmentDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) description?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(1_000_000) weightGrams?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(1000) lengthCm?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(1000) widthCm?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(1000) heightCm?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) deliveryInstructions?: string;
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsDateString()
  estimatedDeliveryAt?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) externalReference?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() destinationAgencyId?: string;

  @ApiPropertyOptional({ type: UpdateRecipientDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => UpdateRecipientDto)
  recipient?: UpdateRecipientDto;
}

const toArray = ({ value }: { value: unknown }) =>
  value === undefined || value === ''
    ? undefined
    : Array.isArray(value)
      ? value
      : String(value).split(',');

export class ListShipmentsQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: ShipmentStatus, isArray: true, description: 'Comma-separated.' })
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @ArrayMaxSize(20)
  @IsEnum(ShipmentStatus, { each: true })
  status?: ShipmentStatus[];

  @ApiPropertyOptional({ format: 'uuid', description: 'Origin OR destination agency.' })
  @IsOptional()
  @IsUUID()
  agencyId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  courierId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  customerId?: string;

  @ApiPropertyOptional({ description: 'Created at or after (ISO date).' })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({ description: 'Created before (ISO date).' })
  @IsOptional()
  @IsDateString()
  to?: string;

  @ApiPropertyOptional({
    description:
      'Tracking number / external reference. Recipient name or phone is only searched ' +
      'for callers holding customers:read.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  search?: string;
}

export class AssignShipmentDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  courierId: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Add the shipment to this tour.' })
  @IsOptional()
  @IsUUID()
  tourId?: string;
}

export class CancelShipmentDto {
  @ApiProperty({ example: 'Customer withdrew the order' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  reason: string;
}

export class TransitionShipmentDto {
  @ApiProperty({ enum: ShipmentStatus })
  @IsEnum(ShipmentStatus)
  status: ShipmentStatus;

  @ApiPropertyOptional({ description: 'Required for hold, failure, return.' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Agency where it happened.' })
  @IsOptional()
  @IsUUID()
  agencyId?: string;

  @ApiPropertyOptional({ description: 'When it actually happened (defaults to now).' })
  @IsOptional()
  @IsDateString()
  occurredAt?: string;

  @ApiPropertyOptional({ description: 'Client-generated key; replays return the original event.' })
  @IsOptional()
  @IsString()
  @Length(8, 80)
  idempotencyKey?: string;
}

export class CorrectShipmentDto {
  @ApiProperty({ description: 'Why the history is being corrected (kept in the audit trail).' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'The erroneous event being corrected.' })
  @IsOptional()
  @IsUUID()
  correctsEventId?: string;

  @ApiPropertyOptional({
    enum: ShipmentStatus,
    description:
      'Force the current status (bypasses the state machine, never to DELIVERED). ' +
      'Omit to only annotate the history.',
  })
  @IsOptional()
  @IsEnum(ShipmentStatus)
  status?: ShipmentStatus;
}
