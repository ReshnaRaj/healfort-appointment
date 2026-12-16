import { BadRequestException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../database/prisma.service';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import { randomToken, sha256 } from '../common/utils/crypto';
import { ClientMetaData } from '../common/decorators';
import { effectivePermissions } from '../common/permissions';
import { MailService } from './mail.service';

const MAX_FAILED = 5;
const LOCK_MINUTES = 15;
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10); // equalises timing for unknown emails

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService, private jwt: JwtService, private config: ConfigService,
    private logs: ActivityLogsService, private mail: MailService,
  ) {}

  private get accessTtlSec() { return Number(this.config.get('ACCESS_TOKEN_TTL_MIN') ?? 15) * 60; }
  private get refreshTtlMs() { return Number(this.config.get('REFRESH_TOKEN_TTL_DAYS') ?? 7) * 86_400_000; }
  get cookieTtl() { return { accessMs: this.accessTtlSec * 1000, refreshMs: this.refreshTtlMs }; }

  private signAccess(user: { id: string; clinicId: string; role: string }) {
    return this.jwt.signAsync({ sub: user.id, clinicId: user.clinicId, role: user.role }, { expiresIn: this.accessTtlSec });
  }

  private async issueRefresh(userId: string, familyId: string, meta: ClientMetaData) {
    const token = randomToken(48);
    const row = await this.prisma.refreshToken.create({
      data: { userId, familyId, tokenHash: sha256(token), expiresAt: new Date(Date.now() + this.refreshTtlMs), ip: meta.ip.slice(0, 64), userAgent: meta.userAgent },
    });
    return { token, id: row.id };
  }

  async login(email: string, password: string, meta: ClientMetaData) {
    email = email.trim().toLowerCase();
    const user = await this.prisma.user.findFirst({ where: { email, deletedAt: null }, include: { clinic: true, overrides: true } });
    const fail = async (reason: string): Promise<never> => {
      await this.prisma.loginHistory.create({ data: { userId: user?.id, email, success: false, reason, ip: meta.ip.slice(0, 64), userAgent: meta.userAgent } });
      throw new UnauthorizedException('Invalid email or password');
    };

    if (!user) { await bcrypt.compare(password, DUMMY_HASH); return fail('unknown_user'); }
    if (user.lockedUntil && user.lockedUntil > new Date()) { return fail('locked'); }
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      const attempts = user.failedLoginAttempts + 1;
      await this.prisma.user.update({
        where: { id: user.id },
        data: attempts >= MAX_FAILED
          ? { failedLoginAttempts: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) }
          : { failedLoginAttempts: attempts },
      });
      return fail('bad_password');
    }
    if (!user.isActive || !user.clinic.isActive || user.clinic.deletedAt) return fail('inactive');

    const familyId = randomToken(16);
    const [, , access, refresh] = await Promise.all([
      this.prisma.user.update({ where: { id: user.id }, data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() } }),
      this.prisma.loginHistory.create({ data: { userId: user.id, email, success: true, ip: meta.ip.slice(0, 64), userAgent: meta.userAgent } }),
      this.signAccess(user),
      this.issueRefresh(user.id, familyId, meta),
    ]);
    await this.logs.log({ clinicId: user.clinicId, userId: user.id, userName: user.name, action: 'auth.login', module: 'auth', entityId: user.id, summary: 'User signed in', ip: meta.ip });
    return { access, refresh: refresh.token, user: this.publicUser(user) };
  }

  private publicUser(u: { id: string; name: string; email: string; role: any; clinicId: string; overrides?: { permission: string; granted: boolean }[] }) {
    return { id: u.id, name: u.name, email: u.email, role: u.role, clinicId: u.clinicId, permissions: effectivePermissions(u.role, u.overrides ?? []) };
  }

  /** Rotates the refresh token. Presenting an already-used token revokes the whole family (theft signal). */
  async refresh(rawToken: string | undefined, meta: ClientMetaData) {
    if (!rawToken) throw new UnauthorizedException('Session expired');
    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash: sha256(rawToken) }, include: { user: { include: { clinic: true } } } });
    if (!row) throw new UnauthorizedException('Session expired');
    if (row.revokedAt) {
      await this.prisma.refreshToken.updateMany({ where: { familyId: row.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
      throw new UnauthorizedException('Session expired');
    }
    const u = row.user;
    if (row.expiresAt < new Date() || u.deletedAt || !u.isActive || !u.clinic.isActive) throw new UnauthorizedException('Session expired');

    const next = await this.issueRefresh(u.id, row.familyId, meta);
    // Conditional update makes concurrent use of the same token a single winner.
    const claimed = await this.prisma.refreshToken.updateMany({ where: { id: row.id, revokedAt: null }, data: { revokedAt: new Date(), replacedBy: next.id } });
    if (claimed.count === 0) {
      await this.prisma.refreshToken.updateMany({ where: { familyId: row.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
      throw new UnauthorizedException('Session expired');
    }
    return { access: await this.signAccess(u), refresh: next.token };
  }

  async logout(rawToken: string | undefined, actor?: { clinicId: string; userId: string; name: string }, ip?: string) {
    if (rawToken) {
      const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash: sha256(rawToken) } });
      if (row) await this.prisma.refreshToken.updateMany({ where: { familyId: row.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    if (actor) await this.logs.log({ ...actor, action: 'auth.logout', module: 'auth', summary: 'User signed out', ip });
  }

  async forgotPassword(email: string) {
    const user = await this.prisma.user.findFirst({ where: { email: email.trim().toLowerCase(), deletedAt: null, isActive: true } });
    if (!user) return; // no enumeration: caller always gets the same response
    const token = randomToken(32);
    await this.prisma.passwordResetToken.create({ data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 30 * 60_000) } });
    const base = this.config.get('APP_URL') ?? 'http://localhost:9003';
    await this.mail.sendPasswordReset(user.email, `${base}/admin/reset-password?token=${token}`);
  }

  async resetPassword(token: string, newPassword: string) {
    const row = await this.prisma.passwordResetToken.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } });
    if (!row || row.usedAt || row.expiresAt < new Date()) throw new BadRequestException('Reset link is invalid or has expired');
    const passwordHash = await bcrypt.hash(newPassword, 12);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: row.userId }, data: { passwordHash, passwordChangedAt: new Date(), failedLoginAttempts: 0, lockedUntil: null } }),
      this.prisma.passwordResetToken.updateMany({ where: { userId: row.userId, usedAt: null }, data: { usedAt: new Date() } }),
      this.prisma.refreshToken.updateMany({ where: { userId: row.userId, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    await this.logs.log({ clinicId: row.user.clinicId, userId: row.userId, userName: row.user.name, action: 'auth.password_reset', module: 'auth', entityId: row.userId, summary: 'Password reset via email link' });
  }

  async changePassword(userId: string, current: string, next: string, keepRawRefresh?: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !(await bcrypt.compare(current, user.passwordHash))) throw new BadRequestException('Current password is incorrect');
    if (current === next) throw new BadRequestException('New password must be different');
    const passwordHash = await bcrypt.hash(next, 12);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: userId }, data: { passwordHash, passwordChangedAt: new Date() } }),
      this.prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    await this.logs.log({ clinicId: user.clinicId, userId, userName: user.name, action: 'auth.password_changed', module: 'auth', entityId: userId, summary: 'Password changed' });
  }

  /** Issue fresh cookies after change-password (the old session was invalidated by passwordChangedAt). */
  async reissue(userId: string, meta: ClientMetaData) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const refresh = await this.issueRefresh(userId, randomToken(16), meta);
    return { access: await this.signAccess(user), refresh: refresh.token };
  }

  async me(userId: string) {
    const user = await this.prisma.user.findFirst({ where: { id: userId, deletedAt: null }, include: { overrides: true, clinic: { select: { id: true, name: true, slug: true } }, doctor: { select: { id: true, slug: true } } } });
    if (!user) throw new NotFoundException();
    return { ...this.publicUser(user), clinic: user.clinic, doctor: user.doctor, lastLoginAt: user.lastLoginAt };
  }

  sessions(userId: string) {
    return this.prisma.refreshToken.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, createdAt: true, expiresAt: true, ip: true, userAgent: true }, orderBy: { createdAt: 'desc' },
    });
  }

  async revokeSession(userId: string, id: string) {
    const r = await this.prisma.refreshToken.updateMany({ where: { id, userId, revokedAt: null }, data: { revokedAt: new Date() } });
    if (!r.count) throw new NotFoundException('Session not found');
  }

  loginHistory(userId: string) {
    return this.prisma.loginHistory.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 30, select: { id: true, success: true, reason: true, ip: true, userAgent: true, createdAt: true } });
  }
}
