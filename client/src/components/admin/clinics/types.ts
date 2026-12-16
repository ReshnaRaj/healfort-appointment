import * as z from 'zod';
import { passwordSchema } from '@/lib/auth/password-schema';

/** Shape of GET /admin/clinics (only the fields the UI uses). */
export interface ClinicRow {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  _count: { users: number; doctors: number; patients: number };
}

// Mirrors CreateClinicDto on the server (which stays the authority).
export const createClinicSchema = z.object({
  name: z.string().trim().min(2, 'Clinic name must be at least 2 characters').max(150, 'At most 150 characters'),
  slug: z.string().trim().regex(/^[a-z0-9-]{2,60}$/, 'Use 2–60 lowercase letters, numbers or hyphens'),
  adminName: z.string().trim().min(2, 'Admin name must be at least 2 characters').max(120, 'At most 120 characters'),
  adminEmail: z.string().trim().email('Enter a valid email address'),
  adminPassword: passwordSchema,
});
export type CreateClinicValues = z.infer<typeof createClinicSchema>;

export const editClinicSchema = z.object({
  name: z.string().trim().min(2, 'Clinic name must be at least 2 characters').max(150, 'At most 150 characters'),
  isActive: z.boolean(),
});
export type EditClinicValues = z.infer<typeof editClinicSchema>;

/** Which form field a server 409/400 message belongs to. */
export function fieldForServerError(message: string): 'slug' | 'adminEmail' | null {
  if (/slug/i.test(message)) return 'slug';
  if (/email/i.test(message)) return 'adminEmail';
  return null;
}
