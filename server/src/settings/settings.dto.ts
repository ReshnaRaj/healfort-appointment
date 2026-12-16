import { Type } from 'class-transformer';
import { IsInt, IsNumber, IsObject, IsOptional, IsArray, IsString, Matches, Max, MaxLength, Min, IsEmail, ValidateIf } from 'class-validator';
import { Clean, HEX_RE, SAFE_URL_RE } from '../common/utils/content';

const PHONE_RE = /^[+\d][\d\s()-]{5,24}$/;

/** All fields optional (PATCH semantics). `null` clears an optional field. */
export class UpdateSettingsDto {
  @IsOptional() @Clean() @IsString() @MaxLength(150) clinicName?: string;
  @IsOptional() @Clean() @IsString() @MaxLength(255) tagline?: string | null;
  @IsOptional() @Clean() @IsString() @MaxLength(5000) description?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Matches(SAFE_URL_RE) @MaxLength(500) logoUrl?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Matches(SAFE_URL_RE) @MaxLength(500) faviconUrl?: string | null;
  @IsOptional() @Clean() @IsString() @MaxLength(500) address?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Matches(PHONE_RE) phone?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Matches(PHONE_RE) whatsapp?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsEmail() @MaxLength(190) email?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Matches(/^https?:\/\/[^\s<>"'`]+$/i) @MaxLength(255) websiteUrl?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Matches(/^https:\/\/(www\.)?(google\.com\/maps\/embed|maps\.google\.com|www\.openstreetmap\.org)[^\s<>"'`]*$/i, { message: 'mapEmbedUrl must be a Google Maps or OpenStreetMap embed URL' }) @MaxLength(1000) mapEmbedUrl?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Type(() => Number) @IsNumber() @Min(-90) @Max(90) latitude?: number | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Type(() => Number) @IsNumber() @Min(-180) @Max(180) longitude?: number | null;
  @IsOptional() @Matches(HEX_RE, { message: 'primaryColor must be a #RRGGBB hex colour' }) primaryColor?: string;
  @IsOptional() @Matches(HEX_RE, { message: 'secondaryColor must be a #RRGGBB hex colour' }) secondaryColor?: string;
  @IsOptional() @Matches(HEX_RE, { message: 'accentColor must be a #RRGGBB hex colour' }) accentColor?: string;
  @IsOptional() @IsObject() socialLinks?: Record<string, string>;
  @IsOptional() @IsObject() workingHours?: Record<string, unknown>;
  @IsOptional() @IsArray() holidays?: unknown[];
  @IsOptional() @IsObject() notifications?: Record<string, unknown>;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(365) bookingWindowDays?: number;
}
