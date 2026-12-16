import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { PublishStatus } from '../../generated/prisma/enums';
import { Clean, SAFE_URL_RE, SLUG_RE } from '../../common/utils/content';
import { PaginationQueryDto } from '../../common/utils/pagination';

export class CreateDepartmentDto {
  @Clean() @IsString() @MinLength(2) @MaxLength(150) name: string;
  @ApiPropertyOptional() @IsOptional() @Matches(SLUG_RE) @MaxLength(160) slug?: string;
  @ApiPropertyOptional() @IsOptional() @Clean() @IsString() @MaxLength(5000) description?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(SAFE_URL_RE) @MaxLength(500) imageUrl?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^[a-zA-Z0-9-]{1,60}$/) iconKey?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100000) displayOrder?: number;
  @ApiPropertyOptional({ enum: PublishStatus }) @IsOptional() @IsEnum(PublishStatus) status?: PublishStatus;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
}
export class UpdateDepartmentDto {
  @IsOptional() @Clean() @IsString() @MinLength(2) @MaxLength(150) name?: string;
  @IsOptional() @Matches(SLUG_RE) @MaxLength(160) slug?: string;
  @IsOptional() @Clean() @IsString() @MaxLength(5000) description?: string;
  @IsOptional() @Matches(SAFE_URL_RE) @MaxLength(500) imageUrl?: string | null;
  @IsOptional() @Matches(/^[a-zA-Z0-9-]{1,60}$/) iconKey?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100000) displayOrder?: number;
  @IsOptional() @IsEnum(PublishStatus) status?: PublishStatus;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
export class DepartmentQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Include inactive/draft (management view). Default: active only.' }) @IsOptional() @Type(() => Boolean) @IsBoolean() all?: boolean;
  @IsOptional() @IsEnum(PublishStatus) status?: PublishStatus;
}
