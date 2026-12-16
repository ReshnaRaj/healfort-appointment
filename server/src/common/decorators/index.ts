import { SetMetadata, createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { Permission } from '../permissions';
import { AuthUser } from '../interfaces';

export const IS_PUBLIC = 'isPublic';
/** Marks a route as reachable without authentication. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const PERMISSIONS_KEY = 'permissions';
/** Requires ALL listed permissions (effective: role defaults + per-user overrides). */
export const Permissions = (...p: Permission[]) => SetMetadata(PERMISSIONS_KEY, p);

/** Shape of a clinic id (cuid). Shared with ClinicContextGuard, which rejects anything else from a Super Admin. */
export const CLINIC_ID_RE = /^[a-z0-9]{20,32}$/i;

type AuthedRequest = Request & { user: AuthUser };

export const CurrentUser = createParamDecorator((_d: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest<AuthedRequest>().user;
});

/**
 * Clinic scope for the request – ALWAYS derived from the authenticated session.
 * Only a SUPER_ADMIN may target another clinic via the X-Clinic-Id header.
 * Client-supplied clinicId in bodies/queries is never trusted.
 */
export const ClinicId = createParamDecorator((_d: unknown, ctx: ExecutionContext): string => {
  const req = ctx.switchToHttp().getRequest<AuthedRequest>();
  const override = req.headers['x-clinic-id'];
  if (req.user.role === 'SUPER_ADMIN' && typeof override === 'string' && CLINIC_ID_RE.test(override)) {
    return override;
  }
  return req.user.clinicId;
});

export const ClientMeta = createParamDecorator((_d: unknown, ctx: ExecutionContext) => {
  const req = ctx.switchToHttp().getRequest<Request>();
  return { ip: req.ip ?? '', userAgent: String(req.headers['user-agent'] ?? '').slice(0, 250) };
});
export interface ClientMetaData { ip: string; userAgent: string }
