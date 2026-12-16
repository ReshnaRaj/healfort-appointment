'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { api, ApiError } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/auth-context';
import { useToast } from '@/hooks/use-toast';
import type { ApptStatus } from './types';

const NEXT: Record<ApptStatus, { to: ApptStatus; label: string; variant?: 'default' | 'outline' }[]> = {
  PENDING: [{ to: 'CONFIRMED', label: 'Confirm' }],
  CONFIRMED: [{ to: 'CHECKED_IN', label: 'Check in' }, { to: 'NO_SHOW', label: 'No-show', variant: 'outline' }],
  CHECKED_IN: [{ to: 'IN_CONSULTATION', label: 'Start consultation' }, { to: 'NO_SHOW', label: 'No-show', variant: 'outline' }],
  IN_CONSULTATION: [{ to: 'COMPLETED', label: 'Complete' }],
  COMPLETED: [], CANCELLED: [], NO_SHOW: [],
};
const CANCELLABLE: ApptStatus[] = ['PENDING', 'CONFIRMED', 'CHECKED_IN'];

/** Only offers transitions the backend will accept; the backend still enforces them. */
export function StatusActions({ id, code, status, onChanged, size = 'sm', nowrap }: { id: string; code: string; status: ApptStatus; onChanged: () => void; size?: 'xs' | 'sm' | 'default'; nowrap?: boolean }) {
  const { user, can } = useAuth();
  const { toast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState('');
  if (!can('appointments:status')) return null;
  const btnSize = size === 'xs' ? 'sm' : size;
  const btnClass = size === 'xs' ? 'h-8 px-2.5 text-xs' : undefined;
  const isDoctor = user?.role === 'DOCTOR';
  const actions = NEXT[status].filter((a) => !isDoctor || ['IN_CONSULTATION', 'COMPLETED'].includes(a.to));
  const canCancel = !isDoctor && CANCELLABLE.includes(status);

  async function go(to: ApptStatus, cancelReason?: string) {
    setBusy(to);
    try { await api.patch(`/admin/appointments/${id}/status`, { status: to, cancelReason }); toast({ title: `${code} updated` }); setCancelOpen(false); setReason(''); onChanged(); }
    catch (e) { toast({ variant: 'destructive', title: 'Could not update', description: e instanceof ApiError ? e.message : undefined }); onChanged(); } finally { setBusy(null); }
  }

  return (
    <>
      <div className={nowrap ? 'flex flex-nowrap items-center justify-end gap-1' : 'flex flex-wrap gap-2'}>
        {actions.map((a) => <Button key={a.to} size={btnSize} className={btnClass} variant={a.variant ?? 'default'} disabled={!!busy} onClick={() => void go(a.to)}>{busy === a.to ? '…' : a.label}</Button>)}
        {canCancel && <Button size={btnSize} variant="outline" className={`text-destructive ${btnClass ?? ''}`} disabled={!!busy} onClick={() => setCancelOpen(true)}>Cancel</Button>}
      </div>
      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Cancel {code}?</DialogTitle><DialogDescription>The time slot is released immediately and can be booked by someone else.</DialogDescription></DialogHeader>
          <label className="space-y-1 text-sm">Reason (optional)<Input value={reason} maxLength={255} onChange={(e) => setReason(e.target.value)} /></label>
          <DialogFooter><Button variant="outline" onClick={() => setCancelOpen(false)}>Keep appointment</Button><Button variant="destructive" disabled={!!busy} onClick={() => void go('CANCELLED', reason || undefined)}>Cancel appointment</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
