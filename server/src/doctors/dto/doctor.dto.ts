import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsEmail, IsInt, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength, ValidateIf, ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/utils/pagination';
import { DATE_RE, TIME_RE } from '../../common/utils/tz';
import { PASSWORD_MESSAGE, PASSWORD_REGEX } from '../../auth/dto/auth.dto';

const IMAGE_URL = /^(\/api\/uploads\/[a-f0-9]{32}\.(jpg|png|webp)|https:\/\/[^\s]+)$/;

export class CreateDoctorDto {
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(150) name: string;
  @ApiPropertyOptional({ description: 'URL slug; generated from the name when omitted. Preserved from the public site for migrated doctors.' })
  @IsOptional() @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/) @MaxLength(160) slug?: string;
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(150) specialty: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) qualifications?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(80) experienceYears?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(5000) overview?: string;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @MaxLength(100, { each: true }) expertise?: string[];
  @ApiPropertyOptional() @IsOptional() @Matches(/^[0-9+\-\s()]{7,20}$/, { message: 'Invalid phone number' }) phone?: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() @MaxLength(190) email?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(IMAGE_URL, { message: 'Invalid image URL' }) imageUrl?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(1_000_000) consultationFee?: number;
  @ApiPropertyOptional({ description: 'Slot length in minutes' }) @IsOptional() @Type(() => Number) @IsInt() @Min(5) @Max(240) slotDurationMinutes?: number;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isAvailable?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() showOnWebsite?: boolean;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(0) displayOrder?: number;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayUnique() @IsString({ each: true }) departmentIds?: string[];
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayUnique() @IsString({ each: true }) serviceIds?: string[];
  @ApiPropertyOptional({ description: 'Create a login (DOCTOR role) for this doctor' }) @IsOptional() @IsEmail() loginEmail?: string;
  @ApiPropertyOptional() @ValidateIf((o) => !!o.loginEmail) @Matches(PASSWORD_REGEX, { message: PASSWORD_MESSAGE }) loginPassword?: string;
}

export class UpdateDoctorDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(150) name?: string;
  @IsOptional() @IsString() @MinLength(2) @MaxLength(150) specialty?: string;
  @IsOptional() @IsString() @MaxLength(500) qualifications?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(80) experienceYears?: number;
  @IsOptional() @IsString() @MaxLength(5000) overview?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @MaxLength(100, { each: true }) expertise?: string[];
  @IsOptional() @Matches(/^[0-9+\-\s()]{7,20}$/, { message: 'Invalid phone number' }) phone?: string;
  @IsOptional() @IsEmail() @MaxLength(190) email?: string;
  @IsOptional() @Matches(IMAGE_URL, { message: 'Invalid image URL' }) imageUrl?: string;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(1_000_000) consultationFee?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(5) @Max(240) slotDurationMinutes?: number;
  @IsOptional() @IsBoolean() isAvailable?: boolean;
  @IsOptional() @IsBoolean() showOnWebsite?: boolean;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) displayOrder?: number;
  @IsOptional() @IsArray() @ArrayUnique() @IsString({ each: true }) departmentIds?: string[];
  @IsOptional() @IsArray() @ArrayUnique() @IsString({ each: true }) serviceIds?: string[];
}

export class DoctorQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() departmentId?: string;
  @ApiPropertyOptional({ enum: ['true', 'false'] }) @IsOptional() @Matches(/^(true|false)$/) isActive?: string;
}

export class ScheduleSessionDto {
  @ApiProperty({ description: '0 = Sunday … 6 = Saturday' }) @Type(() => Number) @IsInt() @Min(0) @Max(6) dayOfWeek: number;
  @ApiProperty({ example: '09:00' }) @Matches(TIME_RE, { message: 'startTime must be HH:mm' }) startTime: string;
  @ApiProperty({ example: '13:00' }) @Matches(TIME_RE, { message: 'endTime must be HH:mm' }) endTime: string;
  @ApiPropertyOptional({ default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(20) maxPerSlot?: number;
}
export class SetScheduleDto {
  @ApiProperty({ type: [ScheduleSessionDto] }) @IsArray() @ArrayMaxSize(42) @ValidateNested({ each: true }) @Type(() => ScheduleSessionDto) sessions: ScheduleSessionDto[];
}

export class LeaveDto {
  @ApiProperty({ example: '2026-12-20' }) @Matches(DATE_RE) startDate: string;
  @ApiProperty({ example: '2026-12-22' }) @Matches(DATE_RE) endDate: string;
  @ApiProperty() @IsBoolean() fullDay: boolean;
  @ApiPropertyOptional({ example: '14:00', description: 'Required for partial-day leave' }) @ValidateIf((o) => !o.fullDay) @Matches(TIME_RE) startTime?: string;
  @ApiPropertyOptional({ example: '17:00' }) @ValidateIf((o) => !o.fullDay) @Matches(TIME_RE) endTime?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(255) reason?: string;
}
export class UpdateLeaveDto extends LeaveDto {}
