import { describe, it, expect } from 'vitest';
import { to12h, money, localParts, addDays, dowOf, localDateKey, fmtDate } from '@/lib/utils/datetime';

describe('datetime helpers', () => {
  it('to12h converts 24h strings', () => {
    expect(to12h('00:00')).toBe('12:00 AM');
    expect(to12h('09:05')).toBe('9:05 AM');
    expect(to12h('12:00')).toBe('12:00 PM');
    expect(to12h('17:30')).toBe('5:30 PM');
  });
  it('money formats INR and handles null', () => {
    expect(money(1500)).toContain('1,500');
    expect(money('1234.5')).toContain('1,234.50');
    expect(money(null)).toBe('—');
  });
  it('localParts uses the clinic time zone (+05:30)', () => {
    expect(localParts('2026-01-01T20:00:00Z')).toEqual({ date: '2026-01-02', minutes: 1 * 60 + 30 });
    expect(localParts('2026-01-01T03:30:00Z')).toEqual({ date: '2026-01-01', minutes: 9 * 60 });
  });
  it('localDateKey rolls over at clinic midnight', () => {
    expect(localDateKey('2026-03-10T18:29:00Z')).toBe('2026-03-10');
    expect(localDateKey('2026-03-10T18:30:00Z')).toBe('2026-03-11');
  });
  it('addDays / dowOf handle month and year boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(dowOf('2026-12-13')).toBe(0); // Sunday
  });
  it('fmtDate shows a dash for empty values', () => {
    expect(fmtDate(null)).toBe('—');
    expect(fmtDate(undefined)).toBe('—');
  });
});
