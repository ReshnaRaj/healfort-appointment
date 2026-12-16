'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { AlertTriangle, ArrowLeft, CalendarClock, Loader2, Trash2 } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { ConfirmationModal } from '@/components/admin/confirmation-modal';
import { ErrorState, LoadingSkeleton } from '@/components/admin/page-states';
import { StatusBadge, labelize } from '@/components/admin/status-badge';
import { SlotPicker } from '@/components/admin/appointments/slot-picker';
import { StatusActions } from '@/components/admin/appointments/status-actions';
import type { ApptDetail } from '@/components/admin/appointments/types';
import type { DoctorRow } from '@/components/admin/doctors/types';
import { api, ApiError } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/auth-context';
import { useApi } from '@/hooks/use-api';
import { useToast } from '@/hooks/use-toast';
import { fmtDate, fmtDateTime, fmtTime, localDateKey, money, todayKey } from '@/lib/utils/datetime';

const Row = ({ k, v }: { k: string; v?: React.ReactNode }) => <div className="grid grid-cols-3 gap-2 py-1.5 text-sm"><dt className="text-muted-foreground">{k}</dt><dd className="col-span-2">{v || '—'}</dd></div>;

function RescheduleDialog({ a, open, onClose, onDone }: { a: ApptDetail; open: boolean; onClose: () => void; onDone: () => void }) {
  const { toast } = useToast();
  const doctors = useApi<DoctorRow[]>(open ? '/admin/doctors' : null, { limit: 100, isActive: 'true' });
  const [doctorId, setDoctorId] = useState(a.doctor.id);
  const [date, setDate] = useState(localDateKey(a.startsAt) < todayKey() ? todayKey() : localDateKey(a.startsAt));
  const [startsAt, setStartsAt] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save() {
    if (!startsAt) return setError('Select a new time');
    setSaving(true); setError(null);
    try { await api.patch(`/admin/appointments/${a.id}/reschedule`, { startsAt, doctorId: doctorId !== a.doctor.id ? doctorId : undefined }); toast({ title: 'Appointment rescheduled' }); onDone(); onClose(); }
    catch (e) { setError(e instanceof ApiError ? e.message : 'Could not reschedule'); if (e instanceof ApiError && e.status === 409) setStartsAt(undefined); } finally { setSaving(false); }
  }
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader><DialogTitle>Reschedule {a.code}</DialogTitle><DialogDescription>Currently {fmtDateTime(a.startsAt)} with {a.doctor.name}. The old slot is freed once the move succeeds.</DialogDescription></DialogHeader>
        <div className="space-y-3">
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <Select value={doctorId} onValueChange={(v) => { setDoctorId(v); setStartsAt(undefined); }}><SelectTrigger aria-label="Doctor"><SelectValue /></SelectTrigger><SelectContent>{doctors.data?.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent></Select>
            <Input type="date" min={todayKey()} value={date} onChange={(e) => { setDate(e.target.value); setStartsAt(undefined); }} aria-label="New date" />
          </div>
          <SlotPicker doctorId={doctorId} date={date} value={startsAt} onChange={setStartsAt} excludeAppointmentId={a.id} />
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Close</Button><Button onClick={() => void save()} disabled={saving}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Reschedule</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Payments({ a, reload }: { a: ApptDetail; reload: () => void }) {
  const { can } = useAuth();
  const { toast } = useToast();
  const [amount, setAmount] = useState(''); const [method, setMethod] = useState('CASH'); const [ref, setRef] = useState(''); const [busy, setBusy] = useState(false);
  async function add() {
    const n = Number(amount);
    if (!(n > 0)) return toast({ variant: 'destructive', title: 'Enter a valid amount' });
    setBusy(true);
    try { await api.post(`/admin/appointments/${a.id}/payments`, { amount: n, method, reference: ref || undefined }); toast({ title: 'Payment recorded' }); setAmount(''); setRef(''); reload(); }
    catch (e) { toast({ variant: 'destructive', title: 'Failed', description: e instanceof ApiError ? e.message : undefined }); } finally { setBusy(false); }
  }
  async function refund(id: string) {
    try { await api.post(`/admin/appointments/${a.id}/payments/${id}/refund`); toast({ title: 'Marked as refunded' }); reload(); }
    catch (e) { toast({ variant: 'destructive', title: 'Failed', description: e instanceof ApiError ? e.message : undefined }); }
  }
  return (
    <Card>
      <CardHeader><CardTitle className="text-base">Payments</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        {a.payments.length === 0 ? <p className="text-sm text-muted-foreground">No payments recorded. Only recorded payments count as revenue.</p> : (
          <ul className="divide-y text-sm">{a.payments.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 py-2"><div><span className="font-medium">{money(p.amount)}</span> · {labelize(p.method)}{p.reference && ` · ${p.reference}`}<div className="text-xs text-muted-foreground">{fmtDateTime(p.paidAt)}</div></div>
              <div className="flex items-center gap-2"><Badge variant={p.status === 'PAID' ? 'secondary' : 'outline'}>{labelize(p.status)}</Badge>{p.status === 'PAID' && can('appointments:delete') && <Button size="sm" variant="ghost" onClick={() => void refund(p.id)}>Refund</Button>}</div></li>))}</ul>
        )}
        {can('appointments:write') && a.status !== 'CANCELLED' && (
          <div className="flex flex-wrap items-end gap-2 border-t pt-3">
            <label className="text-xs">Amount (₹)<Input className="w-28" type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
            <label className="text-xs">Method<Select value={method} onValueChange={setMethod}><SelectTrigger className="w-36"><SelectValue /></SelectTrigger><SelectContent>{['CASH', 'UPI', 'CARD_POS', 'BANK_TRANSFER', 'OTHER'].map((m) => <SelectItem key={m} value={m}>{labelize(m)}</SelectItem>)}</SelectContent></Select></label>
            <label className="text-xs">Reference<Input className="w-40" maxLength={100} value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Receipt / UTR" /></label>
            <Button size="sm" onClick={() => void add()} disabled={busy}>Record payment</Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function AppointmentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { can } = useAuth();
  const { toast } = useToast();
  const { data: a, loading, error, reload } = useApi<ApptDetail>(`/admin/appointments/${id}`);
  const [resched, setResched] = useState(false);
  const [del, setDel] = useState(false);
  const [notes, setNotes] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (loading && !a) return <LoadingSkeleton rows={6} />;
  if (error || !a) return <ErrorState message={error ?? 'Appointment not found'} onRetry={reload} />;
  const notesValue = notes ?? a.internalNotes ?? '';
  const editable = ['PENDING', 'CONFIRMED'].includes(a.status);

  async function saveNotes() {
    setSaving(true);
    try { await api.patch(`/admin/appointments/${id}`, { internalNotes: notesValue }); toast({ title: 'Notes saved' }); setNotes(null); reload(); }
    catch (e) { toast({ variant: 'destructive', title: 'Failed', description: e instanceof ApiError ? e.message : undefined }); } finally { setSaving(false); }
  }
  async function remove() {
    try { await api.delete(`/admin/appointments/${id}`); toast({ title: 'Appointment deleted' }); router.replace('/admin/appointments'); }
    catch (e) { toast({ variant: 'destructive', title: 'Cannot delete', description: e instanceof ApiError ? e.message : undefined }); setDel(false); }
  }

  return (
    <div className="space-y-4">
      <Button asChild variant="ghost" size="sm"><Link href="/admin/appointments"><ArrowLeft className="mr-2 h-4 w-4" />All appointments</Link></Button>
      {a.needsReview && <Alert variant="destructive"><AlertTriangle className="h-4 w-4" /><AlertDescription>The doctor has leave overlapping this appointment. Reschedule it or cancel it — nothing was changed automatically.</AlertDescription></Alert>}
      <Card><CardContent className="flex flex-wrap items-center gap-4 pt-6">
        <div className="min-w-0 flex-1"><h2 className="font-mono text-xl font-semibold">{a.code}</h2><p className="text-sm text-muted-foreground">{fmtDate(a.startsAt)}, {fmtTime(a.startsAt)} – {fmtTime(a.endsAt)} · {labelize(a.type)} · via {labelize(a.source)}</p></div>
        <StatusBadge status={a.status} />
        <StatusActions id={a.id} code={a.code} status={a.status} onChanged={reload} size="default" />
        {editable && can('appointments:write') && <Button variant="outline" onClick={() => setResched(true)}><CalendarClock className="mr-2 h-4 w-4" />Reschedule</Button>}
        {can('appointments:delete') && <Button variant="ghost" size="icon" onClick={() => setDel(true)} aria-label="Delete appointment"><Trash2 className="h-4 w-4 text-destructive" /></Button>}
      </CardContent></Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardHeader><CardTitle className="text-base">Patient</CardTitle></CardHeader><CardContent><dl>
          <Row k="Name" v={can('patients:read') ? <Link className="text-primary hover:underline" href={`/admin/patients/${a.patient.id}`}>{a.patient.fullName}</Link> : a.patient.fullName} />
          <Row k="Patient ID" v={a.patient.patientCode} /><Row k="Phone" v={a.patient.phone} /></dl></CardContent></Card>
        <Card><CardHeader><CardTitle className="text-base">Visit</CardTitle></CardHeader><CardContent><dl>
          <Row k="Doctor" v={`${a.doctor.name} (${a.doctor.specialty})`} /><Row k="Department" v={a.department?.name} /><Row k="Service" v={a.service?.name} />
          <Row k="Reason" v={a.reason} />{a.cancelReason && <Row k="Cancel reason" v={a.cancelReason} />}
          <Row k="Created" v={`${fmtDateTime(a.createdAt)}${a.createdBy ? ` by ${a.createdBy.name}` : ''}`} /></dl></CardContent></Card>
        <Card><CardHeader><CardTitle className="text-base">Timeline</CardTitle></CardHeader><CardContent><dl>
          <Row k="Booked" v={fmtDateTime(a.createdAt)} /><Row k="Confirmed" v={a.confirmedAt && fmtDateTime(a.confirmedAt)} /><Row k="Checked in" v={a.checkedInAt && fmtDateTime(a.checkedInAt)} />
          <Row k="Completed" v={a.completedAt && fmtDateTime(a.completedAt)} /><Row k="Cancelled" v={a.cancelledAt && fmtDateTime(a.cancelledAt)} /></dl></CardContent></Card>
        {can('appointments:write') && (
          <Card><CardHeader><CardTitle className="text-base">Internal notes</CardTitle></CardHeader><CardContent className="space-y-2">
            <Textarea rows={4} maxLength={5000} value={notesValue} onChange={(e) => setNotes(e.target.value)} placeholder="Visible to staff only" />
            <Button size="sm" onClick={() => void saveNotes()} disabled={saving || notes === null}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save notes</Button></CardContent></Card>
        )}
      </div>
      {can('appointments:read') && !can('appointments:write') ? null : <Payments a={a} reload={reload} />}
      <RescheduleDialog key={a.startsAt + a.doctor.id} a={a} open={resched} onClose={() => setResched(false)} onDone={reload} />
      <ConfirmationModal open={del} onOpenChange={setDel} destructive confirmLabel="Delete" title="Delete this appointment?" description="This permanently removes the appointment. Appointments with payments or visit records cannot be deleted — cancel them instead." onConfirm={remove} />
    </div>
  );
}
