import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsDateString, IsEmail, IsEnum, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { Gender } from '../../generated/prisma/enums';
import { PaginationQueryDto } from '../../common/utils/pagination';
import { DATE_RE } from '../../common/utils/tz';

const PHONE = /^[0-9+\-\s()]{10,20}$/;

export class CreatePatientDto {
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(150) fullName: string;
  @ApiProperty() @Matches(PHONE, { message: 'Enter a valid phone number' }) phone: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() @MaxLength(190) email?: string;
  @ApiPropertyOptional({ example: '1990-04-21' }) @IsOptional() @Matches(DATE_RE, { message: 'dateOfBirth must be YYYY-MM-DD' }) dateOfBirth?: string;
  @ApiPropertyOptional({ enum: Gender }) @IsOptional() @IsEnum(Gender) gender?: Gender;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) address?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(150) emergencyContactName?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(PHONE) emergencyContactPhone?: string;
  @ApiPropertyOptional({ description: 'Requires patients:medical' }) @IsOptional() @IsString() @MaxLength(10000) medicalHistory?: string;
  @ApiPropertyOptional({ description: 'Requires patients:medical' }) @IsOptional() @IsString() @MaxLength(5000) allergies?: string;
  @ApiPropertyOptional({ description: 'Create even if a patient with the same phone and name exists' }) @IsOptional() @IsBoolean() allowDuplicate?: boolean;
}

export class UpdatePatientDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(150) fullName?: string;
  @IsOptional() @Matches(PHONE, { message: 'Enter a valid phone number' }) phone?: string;
  @IsOptional() @IsEmail() @MaxLength(190) email?: string;
  @IsOptional() @Matches(DATE_RE) dateOfBirth?: string;
  @IsOptional() @IsEnum(Gender) gender?: Gender;
  @IsOptional() @IsString() @MaxLength(500) address?: string;
  @IsOptional() @IsString() @MaxLength(150) emergencyContactName?: string;
  @IsOptional() @Matches(PHONE) emergencyContactPhone?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class UpdateMedicalDto {
  @IsOptional() @IsString() @MaxLength(10000) medicalHistory?: string;
  @IsOptional() @IsString() @MaxLength(5000) allergies?: string;
}

export class PatientQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: Gender }) @IsOptional() @IsEnum(Gender) gender?: Gender;
  @ApiPropertyOptional({ enum: ['true', 'false'] }) @IsOptional() @Matches(/^(true|false)$/) isActive?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() registeredFrom?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() registeredTo?: string;
}

export class CreateNoteDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(5000) content: string;
}

export class CreateVisitDto {
  @ApiProperty() @IsString() doctorId: string;
  @ApiPropertyOptional() @IsOptional() @IsString() appointmentId?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() visitDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(10000) consultationNotes?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(5000) diagnosis?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(DATE_RE) followUpDate?: string;
}
