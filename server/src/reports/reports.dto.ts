import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { DATE_RE } from '../common/utils/tz';
import { PRESETS, Preset } from '../common/utils/range';

export const REPORT_TYPES = ['appointments', 'revenue', 'doctors', 'departments', 'patients'] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

export class ReportQueryDto {
  @ApiPropertyOptional({ enum: PRESETS, default: 'last30' }) @IsOptional() @IsIn(PRESETS as unknown as string[]) preset: Preset = 'last30';
  @ApiPropertyOptional({ description: 'YYYY-MM-DD, clinic local. Required for preset=custom.' }) @IsOptional() @Matches(DATE_RE) from?: string;
  @ApiPropertyOptional({ description: 'YYYY-MM-DD inclusive. Max range 366 days.' }) @IsOptional() @Matches(DATE_RE) to?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(40) doctorId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(40) departmentId?: string;
  @ApiPropertyOptional({ enum: ['day', 'week', 'month'], default: 'day' }) @IsOptional() @IsIn(['day', 'week', 'month']) group: 'day' | 'week' | 'month' = 'day';
}

export class ReportExportQueryDto extends ReportQueryDto {
  @ApiPropertyOptional({ description: 'Which table of the report to export (default: main).' }) @IsOptional() @Matches(/^[a-z]{2,20}$/) table?: string;
}
