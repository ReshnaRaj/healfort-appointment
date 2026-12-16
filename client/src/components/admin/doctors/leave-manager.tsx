'use client';

import { useState } from 'react';
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ActionsCell, ActionsHead } from '@/components/admin/table-actions';
import { ConfirmationModal } from '@/components/admin/confirmation-modal';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/admin/page-states';
import { Badge } from '@/components/ui/badge';
import { api, ApiError } from '@/lib/api/client';
import { useApi } from '@/hooks/use-api';
import { useToast } from '@/hooks/use-toast';
import { fmtDate, fmtTime, localDateKey } from '@/lib/utils/datetime';
import type { Leave } from './types';
import { useTableLabels } from '@/lib/columns/column-labels';

interface Draft { startDate: string; endDate: string; fullDay: boolean; startTime: string; endTime: string; reason: string }
const empty = (): Draft => { const t = localDateKey(new Date()); return { startDate: t, endDate: t, fullDay: true, startTime: '09:00', endTime: '13:00', reason: '' }; };

const COLS = [{ key: 'from', label: 'From' }, { key: 'to', label: 'To' }, { key: 'type', label: 'Type' }, { key: 'reason', label: 'Reason' }, { key: 'actions', label: 'Actions' }];

export function LeaveManager({ doctorId, canEdit }: { doctorId: string; canEdit: boolean }) {
  const L = useTableLabels('doctor-leave', 'Doctor leave', COLS);
  const { toast } = useToast();
  const { data, loading, error, reload } = useApi<Leave[]>(`/admin/doctors/${doctorId}/leaves`);
  const [editing, setEditing] = useState<{ id?: string; draft: Draft } | null>(null);
  const [deleting, setDeleting] = useState<Leave | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  function openEdit(l: Leave) {
    setFormError(null);
    setEditing({ id: l.id, draft: { startDate: localDateKey(l.startsAt), endDate: localDateKey(new Date(new Date(l.endsAt).getTime() - 1)), fullDay: l.fullDay, startTime: new Date(l.startsAt).toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' }), endTime: new Date(l.endsAt).toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' }), reason: l.reason ?? '' } });
  }

  async function save() {
    if (!editing) return;
    const d = editing.draft; setFormError(null);
    if (!d.startDate || !d.endDate) return setFormError('Choose the leave dates');
    if (d.endDate < d.startDate) return setFormError('End date cannot be before start date');
    const body = { startDate: d.startDate, endDate: d.endDate, fullDay: d.fullDay, reason: d.reason || undefined, ...(d.fullDay ? {} : { startTime: d.startTime, endTime: d.endTime }) };
    setSaving(true);
    try {
      const { data: r } = editing.id ? await api.patch<{ affectedAppointments: number }>(`/admin/doctors/${doctorId}/leaves/${editing.id}`, body) : await api.post<{ affectedAppointments: number }>(`/admin/doctors/${doctorId}/leaves`, body);
      toast(r.affectedAppointments > 0
        ? { title: 'Leave saved', description: `${r.affectedAppointments} existing appointment(s) overlap this leave and were flagged for review. They have not been changed.` }
        : { title: 'Leave saved' });
      setEditing(null); reload();
    } catch (e) { setFormError(e instanceof ApiError ? e.message : 'Could not save leave'); } finally { setSaving(false); }
  }
  async function remove() {
    if (!deleting) return;
    try { await api.delete(`/admin/doctors/${doctorId}/leaves/${deleting.id}`); toast({ title: 'Leave removed' }); reload(); }
    catch (e) { toast({ variant: 'destructive', title: 'Failed', description: e instanceof ApiError ? e.message : undefined }); }
    setDeleting(null);
  }
  const set = (p: Partial<Draft>) => setEditing((e) => e && { ...e, draft: { ...e.draft, ...p } });

  return (
    <div className="space-y-4">
      {canEdit && <Button size="sm" onClick={() => { setFormError(null); setEditing({ draft: empty() }); }}><Plus className="mr-2 h-4 w-4" />Add leave</Button>}
      {loading ? <LoadingSkeleton rows={3} /> : error ? <ErrorState message={error} onRetry={reload} /> : !data?.length ? <EmptyState title="No leave recorded" description="New appointments are blocked during leave." /> : (
        <Table>
          <TableHeader><TableRow><TableHead>{L('from')}</TableHead><TableHead>{L('to')}</TableHead><TableHead>{L('type')}</TableHead><TableHead>{L('reason')}</TableHead>{canEdit && <ActionsHead label={L('actions')} />}</TableRow></TableHeader>
          <TableBody>
            {data.map((l) => (
              <TableRow key={l.id}>
                <TableCell>{fmtDate(l.startsAt)}{!l.fullDay && `, ${fmtTime(l.startsAt)}`}</TableCell>
                <TableCell>{l.fullDay ? fmtDate(new Date(new Date(l.endsAt).getTime() - 1)) : `${fmtDate(l.endsAt)}, ${fmtTime(l.endsAt)}`}</TableCell>
                <TableCell><Badge variant="outline">{l.fullDay ? 'Full day' : 'Partial'}</Badge></TableCell>
                <TableCell>{l.reason ?? '—'}</TableCell>
                {canEdit && <ActionsCell>
                  <Button size="icon" variant="ghost" onClick={() => openEdit(l)} aria-label="Edit leave"><Pencil className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" onClick={() => setDeleting(l)} aria-label="Delete leave"><Trash2 className="h-4 w-4 text-destructive" /></Button>
                </ActionsCell>}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editing?.id ? 'Edit leave' : 'Add leave'}</DialogTitle><DialogDescription>Existing appointments are never cancelled automatically; overlapping ones are flagged for you to handle.</DialogDescription></DialogHeader>
          {editing && (
            <div className="space-y-3">
              {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1 text-sm">From<Input type="date" value={editing.draft.startDate} onChange={(e) => set({ startDate: e.target.value })} /></label>
                <label className="space-y-1 text-sm">To<Input type="date" value={editing.draft.endDate} onChange={(e) => set({ endDate: e.target.value })} /></label>
              </div>
              <label className="flex items-center gap-2 text-sm"><Switch checked={editing.draft.fullDay} onCheckedChange={(c) => set({ fullDay: c })} />Full-day leave</label>
              {!editing.draft.fullDay && (
                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1 text-sm">Start time<Input type="time" value={editing.draft.startTime} onChange={(e) => set({ startTime: e.target.value })} /></label>
                  <label className="space-y-1 text-sm">End time<Input type="time" value={editing.draft.endTime} onChange={(e) => set({ endTime: e.target.value })} /></label>
                </div>
              )}
              <label className="space-y-1 text-sm">Reason<Input value={editing.draft.reason} maxLength={255} onChange={(e) => set({ reason: e.target.value })} /></label>
            </div>
          )}
          <DialogFooter><Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button><Button onClick={() => void save()} disabled={saving}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save leave</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmationModal open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)} destructive confirmLabel="Delete" title="Delete this leave?" description="The doctor becomes bookable again for these dates." onConfirm={remove} />
    </div>
  );
}
