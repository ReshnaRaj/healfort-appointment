import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsInt, IsObject, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { PublishStatus } from '../../generated/prisma/enums';
import { Clean, SAFE_URL_RE, SLUG_RE } from '../../common/utils/content';
import { PaginationQueryDto } from '../../common/utils/pagination';

export class SavePageDto {
  @Clean() @IsString() @MinLength(2) @MaxLength(200) title: string;
  @ApiPropertyOptional({ description: 'Structured page content (JSON). Strings are de-tagged server-side.' }) @IsObject() content: Record<string, unknown>;
  @IsOptional() @Clean() @IsString() @MaxLength(200) seoTitle?: string;
  @IsOptional() @Clean() @IsString() @MaxLength(320) seoDescription?: string;
}

export class CreateTestimonialDto {
  @Clean() @IsString() @MinLength(2) @MaxLength(120) authorName: string;
  @IsOptional() @Clean() @IsString() @MaxLength(120) authorRole?: string;
  @Clean() @IsString() @MinLength(5) @MaxLength(2000) quote: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(5) rating?: number;
  @IsOptional() @Matches(SAFE_URL_RE) @MaxLength(500) avatarUrl?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100000) displayOrder?: number;
  @IsOptional() @IsEnum(PublishStatus) status?: PublishStatus;
}
export class UpdateTestimonialDto {
  @IsOptional() @Clean() @IsString() @MinLength(2) @MaxLength(120) authorName?: string;
  @IsOptional() @Clean() @IsString() @MaxLength(120) authorRole?: string;
  @IsOptional() @Clean() @IsString() @MinLength(5) @MaxLength(2000) quote?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(5) rating?: number;
  @IsOptional() @Matches(SAFE_URL_RE) @MaxLength(500) avatarUrl?: string | null;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100000) displayOrder?: number;
  @IsOptional() @IsEnum(PublishStatus) status?: PublishStatus;
}

export class CreateGalleryDto {
  @Matches(SAFE_URL_RE) @MaxLength(500) imageUrl: string;
  @IsOptional() @Clean() @IsString() @MaxLength(255) caption?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100000) displayOrder?: number;
  @IsOptional() @IsEnum(PublishStatus) status?: PublishStatus;
}
export class UpdateGalleryDto {
  @IsOptional() @Matches(SAFE_URL_RE) @MaxLength(500) imageUrl?: string;
  @IsOptional() @Clean() @IsString() @MaxLength(255) caption?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100000) displayOrder?: number;
  @IsOptional() @IsEnum(PublishStatus) status?: PublishStatus;
}

export class CreateBlogDto {
  @Clean() @IsString() @MinLength(2) @MaxLength(250) title: string;
  @IsOptional() @Matches(SLUG_RE) @MaxLength(200) slug?: string;
  @IsOptional() @Clean() @IsString() @MaxLength(500) excerpt?: string;
  @Clean() @IsString() @MinLength(1) @MaxLength(100000) body: string;
  @IsOptional() @Matches(SAFE_URL_RE) @MaxLength(500) coverImageUrl?: string;
  @IsOptional() @Clean() @IsString() @MaxLength(120) authorName?: string;
  @IsOptional() @Clean() @IsString() @MaxLength(200) seoTitle?: string;
  @IsOptional() @Clean() @IsString() @MaxLength(320) seoDescription?: string;
  @IsOptional() @IsEnum(PublishStatus) status?: PublishStatus;
}
export class UpdateBlogDto {
  @IsOptional() @Clean() @IsString() @MinLength(2) @MaxLength(250) title?: string;
  @IsOptional() @Matches(SLUG_RE) @MaxLength(200) slug?: string;
  @IsOptional() @Clean() @IsString() @MaxLength(500) excerpt?: string;
  @IsOptional() @Clean() @IsString() @MinLength(1) @MaxLength(100000) body?: string;
  @IsOptional() @Matches(SAFE_URL_RE) @MaxLength(500) coverImageUrl?: string | null;
  @IsOptional() @Clean() @IsString() @MaxLength(120) authorName?: string;
  @IsOptional() @Clean() @IsString() @MaxLength(200) seoTitle?: string;
  @IsOptional() @Clean() @IsString() @MaxLength(320) seoDescription?: string;
  @IsOptional() @IsEnum(PublishStatus) status?: PublishStatus;
}

export class CmsListQuery extends PaginationQueryDto {
  @IsOptional() @IsEnum(PublishStatus) status?: PublishStatus;
}
