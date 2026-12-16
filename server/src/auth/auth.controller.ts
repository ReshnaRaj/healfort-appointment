import { Body, Controller, Delete, Get, HttpCode, Param, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { CookieOptions, Request, Response } from 'express';
import { ClientMeta, ClientMetaData, CurrentUser, Public } from '../common/decorators';
import { AuthUser } from '../common/interfaces';
import { AuthService } from './auth.service';
import { ACCESS_COOKIE, REFRESH_COOKIE } from './strategies/jwt.strategy';
import { ChangePasswordDto, ForgotPasswordDto, LoginDto, ResetPasswordDto } from './dto/auth.dto';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService, private config: ConfigService) {}

  private opts(maxAge: number, path: string): CookieOptions {
    return { httpOnly: true, secure: this.config.get('COOKIE_SECURE') === 'true', sameSite: 'lax', path, maxAge };
  }
  private setCookies(res: Response, access: string, refresh: string) {
    const t = this.auth.cookieTtl;
    res.cookie(ACCESS_COOKIE, access, this.opts(t.accessMs, '/'));
    res.cookie(REFRESH_COOKIE, refresh, this.opts(t.refreshMs, '/api/auth'));
  }
  private clearCookies(res: Response) {
    res.clearCookie(ACCESS_COOKIE, this.opts(0, '/'));
    res.clearCookie(REFRESH_COOKIE, this.opts(0, '/api/auth'));
  }

  @Public() @Throttle({ default: { limit: 10, ttl: 60_000 } }) @HttpCode(200) @Post('login')
  async login(@Body() dto: LoginDto, @ClientMeta() meta: ClientMetaData, @Res({ passthrough: true }) res: Response) {
    const r = await this.auth.login(dto.email, dto.password, meta);
    this.setCookies(res, r.access, r.refresh);
    return { user: r.user };
  }

  @Public() @Throttle({ default: { limit: 30, ttl: 60_000 } }) @HttpCode(200) @Post('refresh')
  async refresh(@Req() req: Request, @ClientMeta() meta: ClientMetaData, @Res({ passthrough: true }) res: Response) {
    try {
      const r = await this.auth.refresh(req.cookies?.[REFRESH_COOKIE], meta);
      this.setCookies(res, r.access, r.refresh);
      return { refreshed: true };
    } catch (e) { this.clearCookies(res); throw e; }
  }

  @Public() @HttpCode(200) @Post('logout')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(req.cookies?.[REFRESH_COOKIE], undefined, req.ip);
    this.clearCookies(res);
    return { loggedOut: true };
  }

  @Public() @Throttle({ default: { limit: 5, ttl: 60_000 } }) @HttpCode(200) @Post('forgot-password')
  async forgot(@Body() dto: ForgotPasswordDto) {
    await this.auth.forgotPassword(dto.email);
    return { message: 'If an account exists for that email, a reset link has been sent.' };
  }

  @Public() @Throttle({ default: { limit: 5, ttl: 60_000 } }) @HttpCode(200) @Post('reset-password')
  async reset(@Body() dto: ResetPasswordDto) {
    await this.auth.resetPassword(dto.token, dto.newPassword);
    return { message: 'Password has been reset. Please sign in.' };
  }

  @ApiCookieAuth() @HttpCode(200) @Post('change-password')
  async change(@Body() dto: ChangePasswordDto, @CurrentUser() u: AuthUser, @ClientMeta() meta: ClientMetaData, @Res({ passthrough: true }) res: Response) {
    await this.auth.changePassword(u.userId, dto.currentPassword, dto.newPassword);
    const r = await this.auth.reissue(u.userId, meta);
    this.setCookies(res, r.access, r.refresh);
    return { message: 'Password changed. Other sessions were signed out.' };
  }

  @ApiCookieAuth() @Get('me') me(@CurrentUser() u: AuthUser) { return this.auth.me(u.userId); }
  @ApiCookieAuth() @Get('sessions') sessions(@CurrentUser() u: AuthUser) { return this.auth.sessions(u.userId); }
  @ApiCookieAuth() @Delete('sessions/:id') async revoke(@Param('id') id: string, @CurrentUser() u: AuthUser) { await this.auth.revokeSession(u.userId, id); return { revoked: true }; }
  @ApiCookieAuth() @Get('login-history') history(@CurrentUser() u: AuthUser) { return this.auth.loginHistory(u.userId); }
}
