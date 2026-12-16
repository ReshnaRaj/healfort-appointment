import { BadRequestException, CanActivate, ExecutionContext, Injectable, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { PrismaService } from '../../database/prisma.service';
import { CLINIC_ID_RE, IS_PUBLIC } from '../decorators';
import { AuthUser } from '../interfaces';

/**
 * Validates the X-Clinic-Id header a Super Admin uses to act inside another clinic.
 * The @ClinicId() decorator only *reads* the header; without this guard a malformed or unknown id would silently
 * fall back to the caller's own clinic, so the UI could show one clinic while the data belongs to another.
 * - Anyone who is not a SUPER_ADMIN: header ignored (unchanged behaviour), never an error and never a scope change.
 * - SUPER_ADMIN: must be a well-formed id of an existing, non-deleted clinic, otherwise 400/404.
 * Runs after the JWT and permission guards, so authentication and RBAC are decided first.
 */
@Injectable()
export class ClinicContextGuard implements CanActivate {
  constructor(private reflector: Reflector, private prisma: PrismaService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()])) return true;
    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const raw = req.headers['x-clinic-id'];
    if (raw === undefined || req.user?.role !== 'SUPER_ADMIN') return true;
    if (typeof raw !== 'string' || !CLINIC_ID_RE.test(raw)) throw new BadRequestException('Invalid clinic context');
    if (raw === req.user.clinicId) return true;
    const clinic = await this.prisma.clinic.findFirst({ where: { id: raw, deletedAt: null }, select: { id: true } });
    if (!clinic) throw new NotFoundException('Clinic not found');
    return true;
  }
}
