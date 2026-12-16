/**
 * Clinic context helpers for a Super Admin who views another clinic.
 * The browser only *requests* a clinic (X-Clinic-Id); the server decides whether that is allowed on every call.
 */

/** Same shape the server accepts (cuid). Anything else is never sent. */
export const CLINIC_ID_RE = /^[a-z0-9]{20,32}$/i;

/** sessionStorage, not localStorage: survives refresh/navigation in this tab only and is gone when the tab closes. */
export const CLINIC_STORAGE_KEY = 'admin.activeClinicId';

export function readStoredClinicId(): string | null {
  try {
    const v = window.sessionStorage.getItem(CLINIC_STORAGE_KEY);
    return v && CLINIC_ID_RE.test(v) ? v : null;
  } catch { return null; }
}

export function storeClinicId(id: string | null) {
  try {
    if (id) window.sessionStorage.setItem(CLINIC_STORAGE_KEY, id);
    else window.sessionStorage.removeItem(CLINIC_STORAGE_KEY);
  } catch { /* storage unavailable (private mode) – the choice just won't survive a refresh */ }
}

/**
 * Where to land after switching clinic. A record id (/admin/doctors/abc) belongs to the old clinic and would 404,
 * so detail pages fall back to their list; list pages stay where they are.
 */
export function switchDestination(pathname: string): string {
  const parts = pathname.split('/').filter(Boolean); // ['admin', 'doctors', 'abc']
  if (parts[0] !== 'admin' || parts.length <= 2) return pathname;
  return `/admin/${parts[1]}`;
}

export function slugify(name: string): string {
  return name.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
}
