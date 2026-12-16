import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { DATE_RE, TIME_RE } from '../common/utils/tz';

export class PublicSlotsQuery {
  @ApiProperty() @IsString() @Matches(/^[a-z0-9-]{2,160}$/) doctorSlug: string;
  @ApiProperty() @Matches(DATE_RE) date: string;
}

export class PublicBookingDto {
  @ApiProperty() @IsString() @Matches(/^[a-z0-9-]{2,160}$/) doctorSlug: string;
  @ApiPropertyOptional({ description: 'Department slug or name (informational; must belong to the clinic)' }) @IsOptional() @IsString() @MaxLength(160) department?: string;
  @ApiProperty({ example: '2026-12-20' }) @Matches(DATE_RE) date: string;
  @ApiProperty({ example: '10:30' }) @Matches(TIME_RE) time: string;
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(150) patientName: string;
  @ApiProperty() @Matches(/^[0-9+\-\s()]{10,20}$/, { message: 'Enter a valid phone number' }) phone: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) address?: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() @MaxLength(190) email?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) reason?: string;
  @ApiPropertyOptional({ description: 'Honeypot – must be empty' }) @IsOptional() @IsString() @MaxLength(200) website?: string;
}
