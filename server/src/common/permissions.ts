import { UserRole } from '../generated/prisma/enums';

export const ALL_PERMISSIONS = [
  'dashboard:read',
  'appointments:read', 'appointments:write', 'appointments:status', 'appointments:delete',
  'doctors:read', 'doctors:write', 'doctors:schedule',
  'patients:read', 'patients:write', 'patients:medical', 'patients:notes',
  'visits:write',
  'departments:read', 'departments:write',
  'services:read', 'services:write',
  'cms:read', 'cms:write',
  'settings:read', 'settings:write',
  'reports:read',
  'activity_logs:read',
  'users:read', 'users:write',
  'clinics:manage',
  'cctv:view', 'cctv:manage', 'cctv:logs',
] as const;
export type Permission = (typeof ALL_PERMISSIONS)[number];

export const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  SUPER_ADMIN: [...ALL_PERMISSIONS],
  CLINIC_ADMIN: ALL_PERMISSIONS.filter((p) => p !== 'clinics:manage'),
  RECEPTIONIST: [
    'dashboard:read',
    'appointments:read', 'appointments:write', 'appointments:status',
    'doctors:read',
    'patients:read', 'patients:write', 'patients:notes',
    'departments:read', 'services:read',
  ],
  DOCTOR: [
    'dashboard:read',
    'appointments:read', 'appointments:status',
    'doctors:read',
    'patients:read', 'patients:medical', 'patients:notes',
    'visits:write',
    'departments:read', 'services:read',
  ],
};

/** Effective permissions = role defaults, then per-user overrides (grant adds, deny removes). */
export function effectivePermissions(role: UserRole, overrides: { permission: string; granted: boolean }[] = []): Permission[] {
  const set = new Set<string>(ROLE_PERMISSIONS[role] ?? []);
  for (const o of overrides) {
    if (!(ALL_PERMISSIONS as readonly string[]).includes(o.permission)) continue;
    if (o.granted) set.add(o.permission); else set.delete(o.permission);
  }
  // clinic management stays exclusive to the super admin regardless of overrides
  if (role !== 'SUPER_ADMIN') set.delete('clinics:manage');
  return [...set] as Permission[];
}
