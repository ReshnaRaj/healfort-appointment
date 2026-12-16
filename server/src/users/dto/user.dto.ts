import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsBoolean, IsEmail, IsEnum, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { UserRole } from '../../generated/prisma/enums';
import { ALL_PERMISSIONS } from '../../common/permissions';
import { PASSWORD_MESSAGE, PASSWORD_REGEX } from '../../auth/dto/auth.dto';
import { PaginationQueryDto } from '../../common/utils/pagination';

export class CreateUserDto {
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(120) name: string;
  @ApiProperty() @IsEmail() @MaxLength(190) email: string;
  @ApiProperty({ enum: UserRole }) @IsEnum(UserRole) role: UserRole;
  @ApiProperty() @IsString() @Matches(PASSWORD_REGEX, { message: PASSWORD_MESSAGE }) password: string;
}
export class UpdateUserDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(2) @MaxLength(120) name?: string;
  @ApiPropertyOptional({ enum: UserRole }) @IsOptional() @IsEnum(UserRole) role?: UserRole;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
}
export class PermissionOverrideDto {
  @ApiProperty() @IsString() @IsIn([...ALL_PERMISSIONS]) permission: string;
  @ApiProperty() @IsBoolean() granted: boolean;
}
export class SetOverridesDto {
  @ApiProperty({ type: [PermissionOverrideDto] }) @IsArray() @ValidateNested({ each: true }) @Type(() => PermissionOverrideDto) overrides: PermissionOverrideDto[];
}
export class UserQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: UserRole }) @IsOptional() @IsEnum(UserRole) role?: UserRole;
}
