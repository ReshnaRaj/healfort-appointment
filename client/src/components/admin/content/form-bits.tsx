'use client';

import { Label } from '@/components/ui/label';

export function Field({ label, error, hint, children, className }: { label: string; error?: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <Label className="mb-1.5 block text-sm">{label}</Label>
      {children}
      {hint && !error && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      {error && <p role="alert" className="mt-1 text-xs text-destructive">{error}</p>}
    </div>
  );
}

/** Pretty-prints the API's validation message(s). */
export function apiMessage(e: unknown) {
  const err = e as { message?: string; details?: string[] };
  return err?.details?.length ? err.details.join('. ') : err?.message ?? 'Something went wrong';
}

export interface PageMeta { total: number; page: number; limit: number; totalPages: number }
