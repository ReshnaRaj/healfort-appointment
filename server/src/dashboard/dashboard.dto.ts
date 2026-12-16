import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { DATE_RE } from '../common/utils/tz';

import { PRESETS, Preset } from '../common/utils/range';
export { PRESETS, Preset };

export class DashboardQueryDto {
  @ApiPropertyOptional({ enum: PRESETS, default: 'last7' }) @IsOptional() @IsIn(PRESETS as unknown as string[]) preset: Preset = 'last7';
  @ApiPropertyOptional({ description: 'YYYY-MM-DD (clinic local). Only for preset=custom.' }) @IsOptional() @Matches(DATE_RE) from?: string;
  @ApiPropertyOptional({ description: 'YYYY-MM-DD inclusive. Only for preset=custom. Max range 366 days.' }) @IsOptional() @Matches(DATE_RE) to?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(40) doctorId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(40) departmentId?: string;
  @ApiPropertyOptional({ enum: ['day', 'week', 'month'], default: 'day' }) @IsOptional() @IsIn(['day', 'week', 'month']) group: 'day' | 'week' | 'month' = 'day';
}
