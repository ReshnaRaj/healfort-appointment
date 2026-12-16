import { describe, it, expect, beforeEach } from 'vitest';
import { CLINIC_ID_RE, CLINIC_STORAGE_KEY, readStoredClinicId, slugify, storeClinicId, switchDestination } from '@/lib/clinic-scope';
import { createClinicSchema, fieldForServerError } from '@/components/admin/clinics/types';

const ID = 'cm9abcdefghijklmnopqrstuv'; // 25 chars, cuid-shaped

describe('switchDestination', () => {
  it('keeps list pages and non-admin paths', () => {
    expect(switchDestination('/admin/dashboard')).toBe('/admin/dashboard');
    expect(switchDestination('/admin/clinics')).toBe('/admin/clinics');
    expect(switchDestination('/somewhere')).toBe('/somewhere');
  });
  it('sends detail pages (records of the old clinic) back to their list', () => {
    expect(switchDestination('/admin/doctors/abc123')).toBe('/admin/doctors');
    expect(switchDestination('/admin/appointments/abc/edit')).toBe('/admin/appointments');
  });
});

describe('stored clinic id', () => {
  beforeEach(() => window.sessionStorage.clear());
  it('round-trips a valid id and clears it', () => {
    storeClinicId(ID);
    expect(readStoredClinicId()).toBe(ID);
    storeClinicId(null);
    expect(readStoredClinicId()).toBeNull();
  });
  it('ignores tampered storage values', () => {
    for (const bad of ['', 'short', '<script>alert(1)</script>', `${ID}; drop`, 'x'.repeat(60)]) {
      window.sessionStorage.setItem(CLINIC_STORAGE_KEY, bad);
      expect(readStoredClinicId()).toBeNull();
    }
  });
  it('uses sessionStorage only (nothing persisted beyond the tab)', () => {
    storeClinicId(ID);
    expect(window.localStorage.getItem(CLINIC_STORAGE_KEY)).toBeNull();
  });
  it('id pattern matches the server', () => { expect(CLINIC_ID_RE.test(ID)).toBe(true); expect(CLINIC_ID_RE.test('abc')).toBe(false); });
});

describe('slugify', () => {
  it('makes URL-safe slugs', () => {
    expect(slugify('HealFort Kochi')).toBe('healfort-kochi');
    expect(slugify('  Café & Clinic #2!  ')).toBe('cafe-clinic-2');
    expect(slugify('---')).toBe('');
    expect(slugify('a'.repeat(100))).toHaveLength(60);
  });
});

describe('create clinic schema', () => {
  const ok = { name: 'HealFort Kochi', slug: 'healfort-kochi', adminName: 'Asha', adminEmail: 'asha@example.com', adminPassword: 'Strong-Pass-123' };
  it('accepts valid input', () => expect(createClinicSchema.safeParse(ok).success).toBe(true));
  it.each([
    ['name', { name: 'A' }], ['slug uppercase', { slug: 'Bad Slug' }], ['slug too short', { slug: 'a' }], ['admin name', { adminName: '' }],
    ['email', { adminEmail: 'nope' }], ['short password', { adminPassword: 'Ab1' }], ['no number', { adminPassword: 'OnlyLettersHere' }], ['no letter', { adminPassword: '1234567890123' }],
  ])('rejects invalid %s', (_label, patch) => expect(createClinicSchema.safeParse({ ...ok, ...patch }).success).toBe(false));
  it('maps server conflict messages to fields', () => {
    expect(fieldForServerError('Clinic slug already in use')).toBe('slug');
    expect(fieldForServerError('Admin email already in use')).toBe('adminEmail');
    expect(fieldForServerError('Something else')).toBeNull();
  });
});
