import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsEnum, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { CctvAction } from '../../generated/prisma/enums';
import { Clean } from '../../common/utils/content';
import { PaginationQueryDto } from '../../common/utils/pagination';

/** Only an env-var REFERENCE is accepted – raw rtsp:// URLs (which carry passwords) are rejected on purpose. */
export const CONNECTION_REF_RE = /^env:[A-Z][A-Z0-9_]{0,59}$/;
const STREAM_NAME_RE = /^[A-Za-z0-9_.-]{1,120}$/;

export class CreateCameraDto {
  @Clean() @IsString() @MinLength(2) @MaxLength(120) cameraName: string;
  @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/, { message: 'cameraIdentifier must be lowercase letters, numbers and hyphens' }) @MaxLength(60) cameraIdentifier: string;
  @Clean() @IsString() @MinLength(2) @MaxLength(120) location: string;
  @ApiPropertyOptional({ description: 'simulated | go2rtc | onvif-nvr' }) @IsString() @MaxLength(40) providerKey: string;
  @IsOptional() @Matches(STREAM_NAME_RE, { message: 'gatewayStreamName may only contain letters, numbers, . _ -' }) gatewayStreamName?: string;
  @ApiPropertyOptional({ description: 'Reference like env:CCTV_CAM_ENTRANCE. Never a URL or password.' }) @IsOptional() @Matches(CONNECTION_REF_RE, { message: 'connectionReference must look like env:CCTV_CAM_NAME – raw camera URLs or passwords are not accepted' }) connectionReference?: string;
  @IsOptional() @Clean() @IsString() @MaxLength(255) privacyMaskNote?: string;
  @IsOptional() @IsBoolean() isEnabled?: boolean;
}
export class UpdateCameraDto {
  @IsOptional() @Clean() @IsString() @MinLength(2) @MaxLength(120) cameraName?: string;
  @IsOptional() @Clean() @IsString() @MinLength(2) @MaxLength(120) location?: string;
  @IsOptional() @Matches(STREAM_NAME_RE) gatewayStreamName?: string | null;
  @IsOptional() @Matches(CONNECTION_REF_RE, { message: 'connectionReference must look like env:CCTV_CAM_NAME – raw camera URLs or passwords are not accepted' }) connectionReference?: string | null;
  @IsOptional() @Clean() @IsString() @MaxLength(255) privacyMaskNote?: string | null;
  @IsOptional() @IsBoolean() isEnabled?: boolean;
}
export class SetAccessDto {
  @ApiPropertyOptional({ description: 'Empty list = every user with cctv:view may watch. Otherwise only these users (plus admins).' })
  @IsArray() @ArrayMaxSize(100) @IsString({ each: true }) userIds: string[];
}
export class LogsQueryDto extends PaginationQueryDto {
  @IsOptional() @IsString() @MaxLength(40) cameraId?: string;
  @IsOptional() @IsString() @MaxLength(40) userId?: string;
  @IsOptional() @IsEnum(CctvAction) action?: CctvAction;
  @IsOptional() @Type(() => String) @Matches(/^(true|false)$/) success?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
}
