import { describe, it, expect } from 'vitest';
import { passwordSchema } from '@/lib/auth/password-schema';

describe('passwordSchema', () => {
  it('accepts the demo password (10 chars)', () => expect(passwordSchema.safeParse('Demo@12345').success).toBe(true));
  it('rejects 9 chars', () => expect(passwordSchema.safeParse('Demo@1234').success).toBe(false));
  it('accepts 10+ chars with letter and digit', () => expect(passwordSchema.safeParse('Demo@123456').success).toBe(true));
  it.each([
    ['short1A', 'At least 10'],
    ['1234567890123', 'letter'],
    ['abcdefghijkl', 'number'],
    ['a1'.repeat(40), 'At most 72'],
  ])('rejects %s', (pw, msg) => {
    const r = passwordSchema.safeParse(pw);
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues.map((i) => i.message).join(' ')).toContain(msg);
  });
});
