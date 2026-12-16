import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { PASSWORD_REGEX, PASSWORD_MESSAGE } from '../../auth/dto/auth.dto';

export class CreateClinicDto {
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(150) name: string;
  @ApiProperty() @IsString() @Matches(/^[a-z0-9-]{2,60}$/) slug: string;
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(120) adminName: string;
  @ApiProperty() @IsEmail() adminEmail: string;
  @ApiProperty() @IsString() @Matches(PASSWORD_REGEX, { message: PASSWORD_MESSAGE }) adminPassword: string;
}
export class UpdateClinicDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(2) @MaxLength(150) name?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
}
