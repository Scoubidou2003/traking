import { ApiProperty, ApiPropertyOptional } from '@/server/openapi/decorators';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ContactKind, DeliveryRequestType } from '@prisma/client';
import { RecipientInputDto } from '@/server/modules/shipments/dto/shipments.dto';
import { IsCountryCode } from '@/server/modules/countries/countries';

const PHONE = /^\+[1-9]\d{5,14}$/;
export const SERVICES = ['STANDARD', 'EXPRESS', 'RELAY'] as const;

export class QuoteQueryDto {
  @ApiProperty({ example: 'FR' }) @IsCountryCode() fromCountry: string;
  @ApiProperty({ example: 'FR' }) @IsCountryCode() toCountry: string;

  @ApiProperty({ example: 2.5 })
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  @Max(1000)
  weightKg: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(300)
  lengthCm?: number;
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(300)
  widthCm?: number;
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(300)
  heightCm?: number;
}

export class PointsQueryDto {
  @ApiPropertyOptional({ example: 'Lyon' }) @IsOptional() @IsString() @MaxLength(80) q?: string;
  @ApiPropertyOptional({ example: 'FR' }) @IsOptional() @IsCountryCode() country?: string;
}

export class ContactDto {
  @ApiProperty({ enum: ContactKind }) @IsEnum(ContactKind) kind: ContactKind;
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(120) name: string;
  @ApiProperty() @IsEmail() @MaxLength(160) email: string;
  @ApiPropertyOptional() @IsOptional() @Matches(PHONE) phone?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(160) company?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(40) trackingNumber?: string;
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(160) subject: string;
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(4000) message: string;

  @ApiPropertyOptional({
    description:
      'Anti-spam: a field hidden from people. Leave empty; a filled value marks the message as spam.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  website?: string;

  @ApiPropertyOptional({
    description:
      'Anti-spam: milliseconds between the form showing and being sent. Under 2.5 s, the message is treated as spam.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  fillMs?: number;
}

export class RecipientVerifyDto {
  @ApiProperty({
    description: "Recipient's postal code, or the last 4 digits of their phone number.",
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  code: string;
}

export class DeliveryRequestDto {
  @ApiProperty({ description: 'Token returned by the verify step.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(400)
  token: string;

  @ApiProperty({ enum: DeliveryRequestType })
  @IsEnum(DeliveryRequestType)
  type: DeliveryRequestType;

  @ApiPropertyOptional({ description: 'RESCHEDULE: wished delivery day.' })
  @IsOptional()
  @IsDateString()
  requestedDate?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'HOLD_AT_AGENCY: agency to keep it at.' })
  @IsOptional()
  @IsUUID()
  agencyId?: string;

  @ApiPropertyOptional({ description: 'INSTRUCTIONS (or a note for the other types).' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  instructions?: string;
}

export class BookingParcelDto {
  @ApiProperty() @IsNumber() @Min(0.01) @Max(1000) weightKg: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(1) @Max(300) lengthCm?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(1) @Max(300) widthCm?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(1) @Max(300) heightCm?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(300) description?: string;
}

export class PickupAddressDto {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(200) addressLine1: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) addressLine2?: string;
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(100) city: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) postalCode?: string;
  @ApiProperty() @IsCountryCode() countryCode: string;
  @ApiProperty() @Matches(PHONE) phone: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(300) instructions?: string;
}

export class CreateBookingDto {
  @ApiProperty({ format: 'uuid', description: 'Carrier (organization) chosen from the quote.' })
  @IsUUID()
  carrierId: string;

  @ApiProperty({ enum: SERVICES })
  @IsIn(SERVICES as unknown as string[])
  service: (typeof SERVICES)[number];

  @ApiProperty({ example: 'FR' }) @IsCountryCode() fromCountry: string;

  @ApiProperty({ type: BookingParcelDto })
  @ValidateNested()
  @Type(() => BookingParcelDto)
  parcel: BookingParcelDto;

  @ApiProperty({ type: RecipientInputDto })
  @ValidateNested()
  @Type(() => RecipientInputDto)
  recipient: RecipientInputDto;

  @ApiPropertyOptional({ format: 'uuid', description: 'Drop-off agency (or set pickup).' })
  @IsOptional()
  @IsUUID()
  dropoffAgencyId?: string;

  @ApiPropertyOptional({ type: PickupAddressDto, description: 'Collection at this address.' })
  @IsOptional()
  @ValidateNested()
  @Type(() => PickupAddressDto)
  pickup?: PickupAddressDto;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'RELAY: agency where the recipient collects it.',
  })
  @IsOptional()
  @IsUUID()
  relayAgencyId?: string;
}
