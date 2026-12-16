import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { AuthProvider, useAuth, type SessionUser } from '@/lib/auth/auth-context';
import { getActiveClinicId, setActiveClinicId } from '@/lib/api/client';
import { CLINIC_STORAGE_KEY } from '@/lib/clinic-scope';

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => '/admin/dashboard' }));

const HOME = 'cm0homehomehomehomehomeh1';
const OTHER = 'cm1otherotherotherotheroth';
const GONE = 'cm2gonegonegonegonegonego';
const INACTIVE = 'cm3inactiveinactiveinact1';

const me = (role: SessionUser['role'], permissions: string[] = []): SessionUser => ({ id: 'u1', name: 'Test', email: 't@t.test', role, clinicId: HOME, permissions, clinic: { id: HOME, name: 'Home Clinic', slug: 'home' } });
const clinics: Record<string, { id: string; name: string; slug: string; isActive: boolean }> = {
  [OTHER]: { id: OTHER, name: 'Other Clinic', slug: 'other', isActive: true },
  [INACTIVE]: { id: INACTIVE, name: 'Closed Clinic', slug: 'closed', isActive: false },
};
const json = (status: number, data: unknown) => new Response(JSON.stringify(status < 300 ? { success: true, data } : { message: 'no' }), { status });

function mockApi(user: SessionUser) {
  const calls: { url: string; clinic?: string }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, clinic: (init?.headers as Record<string, string> | undefined)?.['X-Clinic-Id'] });
    if (url.endsWith('/auth/me')) return json(200, user);
    const m = url.match(/\/admin\/clinics\/([^/?]+)$/);
    if (m) return clinics[m[1]] ? json(200, clinics[m[1]]) : json(404, null);
    return json(200, []);
  }));
  return calls;
}
const setup = () => renderHook(() => useAuth(), { wrapper: AuthProvider });

describe('clinic context in the session', () => {
  beforeEach(() => { window.sessionStorage.clear(); setActiveClinicId(null); });
  afterEach(() => { vi.unstubAllGlobals(); setActiveClinicId(null); });

  it('starts in the user\'s own clinic', async () => {
    mockApi(me('SUPER_ADMIN', ['clinics:manage']));
    const { result } = setup();
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.activeClinic?.id).toBe(HOME);
    expect(result.current.isSwitched).toBe(false);
    expect(getActiveClinicId()).toBeNull();
  });

  it('Super Admin switch changes the clinic of every later request, shows its name, and persists it', async () => {
    const calls = mockApi(me('SUPER_ADMIN', ['clinics:manage']));
    const { result } = setup();
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => result.current.switchClinic({ id: OTHER, name: 'Other Clinic', slug: 'other' }));
    expect(result.current.activeClinic?.name).toBe('Other Clinic');
    expect(result.current.isSwitched).toBe(true);
    expect(window.sessionStorage.getItem(CLINIC_STORAGE_KEY)).toBe(OTHER);
    const { api } = await import('@/lib/api/client');
    await api.get('/admin/patients');
    expect(calls.at(-1)).toMatchObject({ url: expect.stringContaining('/admin/patients'), clinic: OTHER });
  });

  it('returning to the default clinic removes the header and the stored choice', async () => {
    const calls = mockApi(me('SUPER_ADMIN', ['clinics:manage']));
    const { result } = setup();
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => result.current.switchClinic({ id: OTHER, name: 'Other Clinic', slug: 'other' }));
    act(() => result.current.switchClinic(null));
    expect(result.current.activeClinic?.id).toBe(HOME);
    expect(window.sessionStorage.getItem(CLINIC_STORAGE_KEY)).toBeNull();
    const { api } = await import('@/lib/api/client');
    await api.get('/admin/patients');
    expect(calls.at(-1)?.clinic).toBeUndefined();
  });

  it('switching to one\'s own clinic is the same as no override', async () => {
    mockApi(me('SUPER_ADMIN', ['clinics:manage']));
    const { result } = setup();
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => result.current.switchClinic({ id: HOME, name: 'Home Clinic', slug: 'home' }));
    expect(result.current.isSwitched).toBe(false);
    expect(getActiveClinicId()).toBeNull();
  });

  it('a Clinic Admin cannot switch, and a stored id is discarded for them', async () => {
    window.sessionStorage.setItem(CLINIC_STORAGE_KEY, OTHER);
    const calls = mockApi(me('CLINIC_ADMIN'));
    const { result } = setup();
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.isSwitched).toBe(false);
    expect(window.sessionStorage.getItem(CLINIC_STORAGE_KEY)).toBeNull();
    act(() => result.current.switchClinic({ id: OTHER, name: 'Other Clinic', slug: 'other' }));
    expect(result.current.isSwitched).toBe(false);
    expect(getActiveClinicId()).toBeNull();
    expect(calls.some((c) => c.url.includes('/admin/clinics'))).toBe(false); // never even probes
    expect(calls.every((c) => c.clinic === undefined)).toBe(true);
  });

  it('after a refresh, restores the choice only once the server confirms it, before any page loads', async () => {
    window.sessionStorage.setItem(CLINIC_STORAGE_KEY, OTHER);
    mockApi(me('SUPER_ADMIN', ['clinics:manage']));
    const { result } = setup();
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.activeClinic).toMatchObject({ id: OTHER, name: 'Other Clinic' });
    expect(getActiveClinicId()).toBe(OTHER); // set before loading=false, so pages never fire unverified requests
  });

  it.each([['a clinic that no longer exists', GONE], ['a deactivated clinic', INACTIVE]])('falls back to the own clinic for %s', async (_l, id) => {
    window.sessionStorage.setItem(CLINIC_STORAGE_KEY, id);
    mockApi(me('SUPER_ADMIN', ['clinics:manage']));
    const { result } = setup();
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.isSwitched).toBe(false);
    expect(result.current.activeClinic?.id).toBe(HOME);
    expect(getActiveClinicId()).toBeNull();
    expect(window.sessionStorage.getItem(CLINIC_STORAGE_KEY)).toBeNull();
  });

  it('logging out clears the clinic context', async () => {
    mockApi(me('SUPER_ADMIN', ['clinics:manage']));
    const { result } = setup();
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => result.current.switchClinic({ id: OTHER, name: 'Other Clinic', slug: 'other' }));
    await act(async () => { await result.current.logout(); });
    expect(getActiveClinicId()).toBeNull();
    expect(window.sessionStorage.getItem(CLINIC_STORAGE_KEY)).toBeNull();
  });
});
