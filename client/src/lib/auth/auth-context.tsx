'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { api, ApiError, setActiveClinicId } from '@/lib/api/client';
import { readStoredClinicId, storeClinicId } from '@/lib/clinic-scope';

export type Role = 'SUPER_ADMIN' | 'CLINIC_ADMIN' | 'RECEPTIONIST' | 'DOCTOR';

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  clinicId: string;
  permissions: string[];
  clinic?: { id: string; name: string; slug: string };
  doctor?: { id: string; slug: string } | null;
}

export interface ActiveClinic { id: string; name: string; slug: string }

interface AuthState {
  user: SessionUser | null;
  /** Clinic whose data is shown: the user's own clinic, or the one a Super Admin switched to. */
  activeClinic: ActiveClinic | null;
  /** True while a Super Admin is viewing a clinic other than their own. */
  isSwitched: boolean;
  /** Super Admin only. `null` returns to the user's own clinic. Every API call then carries X-Clinic-Id; the server re-validates it. */
  switchClinic: (clinic: ActiveClinic | null) => void;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  can: (...permissions: string[]) => boolean;
  reload: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);
export const ROLE_LABEL: Record<Role, string> = {
  SUPER_ADMIN: 'Super Admin', CLINIC_ADMIN: 'Clinic Admin', RECEPTIONIST: 'Receptionist', DOCTOR: 'Doctor',
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [switched, setSwitched] = useState<ActiveClinic | null>(null);

  /** Single place that changes clinic context: request header, storage and UI state move together. */
  const applyClinic = useCallback((c: ActiveClinic | null) => {
    setActiveClinicId(c?.id ?? null);
    storeClinicId(c?.id ?? null);
    setSwitched(c);
  }, []);

  const reload = useCallback(async () => {
    try {
      const { data } = await api.get<SessionUser>('/auth/me');
      // Restore a Super Admin's clinic choice after a refresh, but only after the server confirms the clinic still exists and is active.
      // Pages render after this, so none of them can fire a request with an unverified clinic id.
      let restored: ActiveClinic | null = null;
      const stored = readStoredClinicId();
      if (data.role === 'SUPER_ADMIN' && stored && stored !== data.clinicId) {
        try {
          const { data: c } = await api.get<ActiveClinic & { isActive: boolean }>(`/admin/clinics/${stored}`);
          if (c.isActive) restored = { id: c.id, name: c.name, slug: c.slug };
        } catch { /* gone, deactivated or not allowed: fall back to the own clinic */ }
      }
      applyClinic(restored);
      setUser(data);
    } catch (e) {
      applyClinic(null);
      setUser(null);
      if (!(e instanceof ApiError && e.status === 401)) console.error('Failed to load session');
    } finally {
      setLoading(false);
    }
  }, [applyClinic]);

  useEffect(() => { void reload(); }, [reload]);

  // Session expiry: any API call that cannot refresh the session ends up here.
  useEffect(() => {
    const onExpired = () => {
      applyClinic(null);
      setUser(null);
      const next = window.location.pathname + window.location.search;
      if (!window.location.pathname.startsWith('/admin/login')) router.replace(`/admin/login?expired=1&next=${encodeURIComponent(next)}`);
    };
    window.addEventListener('auth:expired', onExpired);
    return () => window.removeEventListener('auth:expired', onExpired);
  }, [router, applyClinic]);

  const login = useCallback(async (email: string, password: string) => {
    await api.post('/auth/login', { email, password });
    await reload();
  }, [reload]);

  const logout = useCallback(async () => {
    try { await api.post('/auth/logout'); } finally {
      applyClinic(null);
      setUser(null);
      router.replace('/admin/login');
    }
  }, [router, applyClinic]);

  const switchClinic = useCallback((c: ActiveClinic | null) => {
    // Only a Super Admin can act in another clinic, and choosing their own clinic is just "no override".
    if (!user || user.role !== 'SUPER_ADMIN' || (c && c.id === user.clinicId)) { applyClinic(null); return; }
    applyClinic(c);
  }, [user, applyClinic]);

  const can = useCallback((...p: string[]) => !!user && p.every((x) => user.permissions.includes(x)), [user]);

  const activeClinic = switched ?? user?.clinic ?? null;
  const value = useMemo(
    () => ({ user, activeClinic, isSwitched: !!switched, switchClinic, loading, login, logout, can, reload }),
    [user, activeClinic, switched, switchClinic, loading, login, logout, can, reload],
  );
  void pathname;
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
