import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsDateString, IsEnum, IsIn, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { AppointmentStatus, AppointmentType, BookingSource, PaymentMethod } from '../../generated/prisma/enums';
import { PaginationQueryDto } from '../../common/utils/pagination';
import { DATE_RE } from '../../common/utils/tz';

export class CreateAppointmentDto {
  @ApiProperty() @IsString() patientId: string;
  @ApiProperty() @IsString() doctorId: string;
  @ApiProperty({ description: 'Exact slot start (ISO). Must be a generated, free slot.' }) @IsDateString() startsAt: string;
  @ApiPropertyOptional() @IsOptional() @IsString() departmentId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() serviceId?: string;
  @ApiPropertyOptional({ enum: AppointmentType }) @IsOptional() @IsEnum(AppointmentType) type?: AppointmentType;
  @ApiPropertyOptional({ enum: ['ADMIN', 'PHONE', 'WALK_IN'] }) @IsOptional() @IsIn(['ADMIN', 'PHONE', 'WALK_IN']) source?: 'ADMIN' | 'PHONE' | 'WALK_IN';
  @ApiPropertyOptional({ enum: ['PENDING', 'CONFIRMED'], description: 'Defaults to CONFIRMED for staff-created bookings' }) @IsOptional() @IsIn(['PENDING', 'CONFIRMED']) status?: 'PENDING' | 'CONFIRMED';
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) reason?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(5000) internalNotes?: string;
}

export class UpdateAppointmentDto {
  @IsOptional() @IsString() departmentId?: string;
  @IsOptional() @IsString() serviceId?: string;
  @IsOptional() @IsEnum(AppointmentType) type?: AppointmentType;
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
  @IsOptional() @IsString() @MaxLength(5000) internalNotes?: string;
}

export class StatusDto {
  @ApiProperty({ enum: AppointmentStatus }) @IsEnum(AppointmentStatus) status: AppointmentStatus;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(255) cancelReason?: string;
}

export class RescheduleDto {
  @ApiProperty() @IsDateString() startsAt: string;
  @ApiPropertyOptional({ description: 'Move to another doctor' }) @IsOptional() @IsString() doctorId?: string;
}

export class SlotsQueryDto {
  @ApiProperty() @IsString() doctorId: string;
  @ApiProperty() @Matches(DATE_RE) date: string;
  @ApiPropertyOptional({ description: 'Ignore this appointment\'s own reservation (reschedule)' }) @IsOptional() @IsString() excludeAppointmentId?: string;
}

export class AppointmentQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional() @IsOptional() @Matches(DATE_RE) dateFrom?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(DATE_RE) dateTo?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() doctorId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() departmentId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() patientId?: string;
  @ApiPropertyOptional({ enum: AppointmentStatus }) @IsOptional() @IsEnum(AppointmentStatus) status?: AppointmentStatus;
  @ApiPropertyOptional({ enum: BookingSource }) @IsOptional() @IsEnum(BookingSource) source?: BookingSource;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) patientName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) patientPhone?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Boolean) @IsBoolean() needsReview?: boolean;
}

export class CalendarQueryDto {
  @ApiProperty() @Matches(DATE_RE) from: string;
  @ApiProperty() @Matches(DATE_RE) to: string;
  @ApiPropertyOptional() @IsOptional() @IsString() doctorId?: string;
}

export class PaymentDto {
  @ApiProperty() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(10_000_000) amount: number;
  @ApiPropertyOptional({ enum: PaymentMethod }) @IsOptional() @IsEnum(PaymentMethod) method?: PaymentMethod;
  @ApiPropertyOptional({ description: 'Receipt / transaction reference. Never card numbers.' }) @IsOptional() @IsString() @MaxLength(100) reference?: string;
}
