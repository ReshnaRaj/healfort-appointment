import { describe, it, expect } from 'vitest';
import { shortLabel } from '@/components/admin/dashboard/charts';

describe('shortLabel', () => {
  it('formats a day', () => expect(shortLabel('2026-03-05')).toMatch(/5\s+Mar/));
  it('formats a month bucket', () => expect(shortLabel('2026-03')).toMatch(/Mar\s+(20)?26/));
});
