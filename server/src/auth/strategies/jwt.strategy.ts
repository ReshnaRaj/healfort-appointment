import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import type { Request } from 'express';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../database/prisma.service';
import { AuthUser } from '../../common/interfaces';
import { effectivePermissions } from '../../common/permissions';

export const ACCESS_COOKIE = 'access_token';
export const REFRESH_COOKIE = 'refresh_token';

interface JwtPayload { sub: string; iat: number }

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(config: ConfigService, private prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        (req: Request) => req?.cookies?.[ACCESS_COOKIE] ?? null,
        ExtractJwt.fromAuthHeaderAsBearerToken(), // Swagger / API clients
      ]),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('JWT_ACCESS_SECRET'),
    });
  }

  /** Always re-reads the user so deactivation, role changes and password changes take effect immediately. */
  async validate(payload: JwtPayload): Promise<AuthUser> {
    const user = await this.prisma.user.findFirst({
      where: { id: payload.sub, deletedAt: null },
      include: { overrides: true, doctor: { select: { id: true } }, clinic: { select: { isActive: true, deletedAt: true } } },
    });
    if (!user || !user.isActive || !user.clinic.isActive || user.clinic.deletedAt) throw new UnauthorizedException();
    if (payload.iat * 1000 < user.passwordChangedAt.getTime() - 1000) throw new UnauthorizedException('Session expired, please sign in again');
    return {
      userId: user.id, clinicId: user.clinicId, role: user.role, email: user.email, name: user.name,
      permissions: effectivePermissions(user.role, user.overrides), doctorId: user.doctor?.id,
    };
  }
}
