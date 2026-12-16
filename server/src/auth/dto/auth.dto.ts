import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export const PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*\d).{10,72}$/;
export const PASSWORD_MESSAGE = 'Password must be 10–72 characters and contain at least one letter and one number';

export class LoginDto {
  @ApiProperty() @IsEmail() @MaxLength(190) email: string;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(72) password: string;
}
export class ForgotPasswordDto {
  @ApiProperty() @IsEmail() @MaxLength(190) email: string;
}
export class ResetPasswordDto {
  @ApiProperty() @IsString() @MinLength(20) @MaxLength(200) token: string;
  @ApiProperty() @IsString() @Matches(PASSWORD_REGEX, { message: PASSWORD_MESSAGE }) newPassword: string;
}
export class ChangePasswordDto {
  @ApiProperty() @IsString() @MaxLength(72) currentPassword: string;
  @ApiProperty() @IsString() @Matches(PASSWORD_REGEX, { message: PASSWORD_MESSAGE }) newPassword: string;
}
