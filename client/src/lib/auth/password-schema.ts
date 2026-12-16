import * as z from 'zod';

/** Mirrors the backend policy (10–72 chars, at least one letter and one number). */
export const passwordSchema = z
  .string()
  .min(10, 'At least 10 characters')
  .max(72, 'At most 72 characters')
  .regex(/[A-Za-z]/, 'Include at least one letter')
  .regex(/\d/, 'Include at least one number');
