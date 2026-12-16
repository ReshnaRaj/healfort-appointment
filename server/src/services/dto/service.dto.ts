import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsInt, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { PublishStatus } from '../../generated/prisma/enums';
import { Clean, SAFE_URL_RE, SLUG_RE } from '../../common/utils/content';
import { PaginationQueryDto } from '../../common/utils/pagination';

export class CreateServiceDto {
  @Clean() @IsString() @MinLength(2) @MaxLength(150) name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(40) departmentId?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(SLUG_RE) @MaxLength(160) slug?: string;
  @ApiPropertyOptional() @IsOptional() @Clean() @IsString() @MaxLength(5000) description?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(SAFE_URL_RE) @MaxLength(500) imageUrl?: string;
  @ApiPropertyOptional({ description: 'INR, max 2 decimals' }) @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(9_999_999) price?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(5) @Max(480) durationMinutes?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100000) displayOrder?: number;
  @ApiPropertyOptional({ enum: PublishStatus }) @IsOptional() @IsEnum(PublishStatus) status?: PublishStatus;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
}
export class UpdateServiceDto {
  @IsOptional() @Clean() @IsString() @MinLength(2) @MaxLength(150) name?: string;
  @IsOptional() @IsString() @MaxLength(40) departmentId?: string | null;
  @IsOptional() @Matches(SLUG_RE) @MaxLength(160) slug?: string;
  @IsOptional() @Clean() @IsString() @MaxLength(5000) description?: string;
  @IsOptional() @Matches(SAFE_URL_RE) @MaxLength(500) imageUrl?: string | null;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(9_999_999) price?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(5) @Max(480) durationMinutes?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100000) displayOrder?: number;
  @IsOptional() @IsEnum(PublishStatus) status?: PublishStatus;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
export class ServiceQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(40) departmentId?: string;
  @ApiPropertyOptional() @IsOptional() @IsEnum(PublishStatus) status?: PublishStatus;
  @ApiPropertyOptional({ description: 'Management view includes inactive/draft' }) @IsOptional() @Type(() => Boolean) @IsBoolean() all?: boolean;
}
