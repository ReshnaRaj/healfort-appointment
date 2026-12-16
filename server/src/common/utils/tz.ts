/**
 * Clinic-local time helpers. India has a single fixed offset (UTC+05:30, no DST), which is the
 * product's target market. Instants are always stored in UTC; "HH:mm"/"YYYY-MM-DD" inputs are
 * interpreted in the clinic offset.
 */
export const CLINIC_OFFSET_MIN = Number(process.env.CLINIC_UTC_OFFSET_MIN ?? 330);
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** "2026-12-12" + "09:30" (clinic local) → UTC Date */
export function localToUtc(date: string, hhmm = '00:00'): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 0, toMinutes(hhmm) - CLINIC_OFFSET_MIN, 0));
}
/** UTC Date → clinic-local { date: 'YYYY-MM-DD', minutes: minutes since local midnight, dow } */
export function utcToLocal(dt: Date) {
  const shifted = new Date(dt.getTime() + CLINIC_OFFSET_MIN * 60_000);
  return {
    date: shifted.toISOString().slice(0, 10),
    minutes: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
    dow: shifted.getUTCDay(),
  };
}
export const startOfLocalDay = (date: string) => localToUtc(date, '00:00');
export const endOfLocalDay = (date: string) => new Date(localToUtc(date, '00:00').getTime() + 86_400_000);
export const todayLocal = () => utcToLocal(new Date()).date;
