/** Display helpers pinned to the clinic timezone (instants are stored/transported as UTC ISO strings). */
export const CLINIC_TZ = 'Asia/Kolkata';
const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-IN', { timeZone: CLINIC_TZ, ...opts });
const dateF = fmt({ day: '2-digit', month: 'short', year: 'numeric' });
const timeF = fmt({ hour: '2-digit', minute: '2-digit', hour12: true });

export const fmtDate = (iso?: string | Date | null) => (iso ? dateF.format(new Date(iso)) : '—');
export const fmtTime = (iso?: string | Date | null) => (iso ? timeF.format(new Date(iso)) : '—');
export const fmtDateTime = (iso?: string | Date | null) => (iso ? `${fmtDate(iso)}, ${fmtTime(iso)}` : '—');
/** 'YYYY-MM-DD' for an instant, in clinic time */
export const localDateKey = (d: Date | string) => new Intl.DateTimeFormat('en-CA', { timeZone: CLINIC_TZ }).format(new Date(d));
export const todayKey = () => localDateKey(new Date());
export function ageFromDob(dob?: string | null) {
  if (!dob) return null;
  const d = new Date(dob); const n = new Date();
  let age = n.getFullYear() - d.getUTCFullYear();
  if (n.getMonth() < d.getUTCMonth() || (n.getMonth() === d.getUTCMonth() && n.getDate() < d.getUTCDate())) age--;
  return age;
}
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export function to12h(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}
export const money = (v: string | number | null | undefined) => (v == null ? '—' : new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(v)));

/** Clinic-local date key + minutes-from-midnight for an instant. */
export function localParts(iso: string | Date) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: CLINIC_TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso));
  const g = (t: string) => parts.find((p) => p.type === t)!.value;
  return { date: `${g('year')}-${g('month')}-${g('day')}`, minutes: Number(g('hour')) * 60 + Number(g('minute')) };
}
export const addDays = (key: string, n: number) => new Date(Date.parse(`${key}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const dowOf = (key: string) => new Date(`${key}T00:00:00Z`).getUTCDay();
