'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Loader2, Lock, Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ActionsCell, ActionsHead, ViewAction } from '@/components/admin/table-actions';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { ConfirmationModal } from '@/components/admin/confirmation-modal';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/admin/page-states';
import { Pagination } from '@/components/admin/pagination';
import { StatusBadge, labelize } from '@/components/admin/status-badge';
import { PatientForm } from '@/components/admin/patients/patient-form';
import type { PatientRow } from '@/components/admin/patients/types';
import { api, ApiError } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/auth-context';
import { useApi } from '@/hooks/use-api';
import { useToast } from '@/hooks/use-toast';
import { ageFromDob, fmtDate, fmtDateTime } from '@/lib/utils/datetime';
import { useTableLabels } from '@/lib/columns/column-labels';

const Row = ({ k, v }: { k: string; v?: React.ReactNode }) => <div className="grid grid-cols-3 gap-2 py-1.5 text-sm"><dt className="text-muted-foreground">{k}</dt><dd className="col-span-2 whitespace-pre-wrap">{v || '—'}</dd></div>;

const APPT_COLS = [{ key: 'code', label: 'ID' }, { key: 'when', label: 'When' }, { key: 'doctor', label: 'Doctor' }, { key: 'department', label: 'Department' }, { key: 'status', label: 'Status' }, { key: 'actions', label: 'Actions' }];
const VISIT_COLS = [{ key: 'date', label: 'Date' }, { key: 'doctor', label: 'Doctor' }, { key: 'department', label: 'Department' }, { key: 'notes', label: 'Consultation notes' }, { key: 'followUp', label: 'Follow-up' }];

function Appointments({ id }: { id: string }) {
  const L = useTableLabels('patient-appointments', 'Patient appointments', APPT_COLS);
  const [page, setPage] = useState(1);
  const { data, meta, loading, error, reload } = useApi<any[]>(`/admin/patients/${id}/appointments`, { page, limit: 10 });
  if (loading) return <LoadingSkeleton rows={3} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data?.length) return <EmptyState title="No appointments yet" />;
  const now = Date.now();
  const groups: [string, any[]][] = [['Upcoming', data.filter((a) => new Date(a.startsAt).getTime() >= now && !['CANCELLED', 'COMPLETED', 'NO_SHOW'].includes(a.status))], ['Completed', data.filter((a) => a.status === 'COMPLETED')], ['Cancelled / No-show', data.filter((a) => ['CANCELLED', 'NO_SHOW'].includes(a.status))], ['Earlier (other)', data.filter((a) => new Date(a.startsAt).getTime() < now && !['CANCELLED', 'COMPLETED', 'NO_SHOW'].includes(a.status))]];
  return (
    <div className="space-y-5">
      {groups.filter(([, rows]) => rows.length).map(([title, rows]) => (
        <div key={title}><h4 className="mb-2 text-sm font-medium">{title}</h4>
          <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>{L('code')}</TableHead><TableHead>{L('when')}</TableHead><TableHead>{L('doctor')}</TableHead><TableHead>{L('department')}</TableHead><TableHead>{L('status')}</TableHead><ActionsHead label={L('actions')} /></TableRow></TableHeader>
            <TableBody>{rows.map((a) => <TableRow key={a.id}><TableCell className="font-mono text-xs">{a.code}</TableCell><TableCell className="whitespace-nowrap">{fmtDateTime(a.startsAt)}</TableCell><TableCell>{a.doctor.name}</TableCell><TableCell>{a.department?.name ?? '—'}</TableCell><TableCell><StatusBadge status={a.status} /></TableCell><ActionsCell><ViewAction href={`/admin/appointments/${a.id}`} label={`View ${a.code}`} /></ActionsCell></TableRow>)}</TableBody></Table></div>
        </div>
      ))}
      {meta && <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} onPage={setPage} />}
    </div>
  );
}

function Visits({ id, canAdd, doctorId }: { id: string; canAdd: boolean; doctorId?: string }) {
  const L = useTableLabels('patient-visits', 'Patient visits', VISIT_COLS);
  const { toast } = useToast();
  const [page, setPage] = useState(1);
  const { data, meta, loading, error, reload } = useApi<any[]>(`/admin/patients/${id}/visits`, { page, limit: 10 });
  const doctors = useApi<{ id: string; name: string }[]>(canAdd && !doctorId ? '/admin/doctors' : null, { limit: 100, isActive: 'true' });
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ doctorId: doctorId ?? '', consultationNotes: '', diagnosis: '', followUpDate: '' });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function save() {
    setErr(null);
    if (!form.doctorId) return setErr('Select the consulting doctor');
    setSaving(true);
    try {
      await api.post(`/admin/patients/${id}/visits`, Object.fromEntries(Object.entries(form).filter(([, v]) => v !== '')));
      toast({ title: 'Visit recorded' }); setOpen(false); setForm({ ...form, consultationNotes: '', diagnosis: '', followUpDate: '' }); reload();
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not save visit'); } finally { setSaving(false); }
  }

  return (
    <div className="space-y-4">
      {canAdd && <Button size="sm" onClick={() => setOpen(true)}>Add visit</Button>}
      {loading ? <LoadingSkeleton rows={3} /> : error ? <ErrorState message={error} onRetry={reload} /> : !data?.length ? <EmptyState title="No visits recorded" /> : (
        <>
          <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>{L('date')}</TableHead><TableHead>{L('doctor')}</TableHead><TableHead>{L('department')}</TableHead><TableHead>{L('notes')}</TableHead><TableHead>{L('followUp')}</TableHead></TableRow></TableHeader>
            <TableBody>{data.map((v) => <TableRow key={v.id}><TableCell className="whitespace-nowrap">{fmtDate(v.visitDate)}</TableCell><TableCell>{v.doctor.name}</TableCell><TableCell>{v.department ?? '—'}</TableCell>
              <TableCell className="max-w-sm whitespace-pre-wrap">{'consultationNotes' in v ? (v.consultationNotes ?? '—') : <span className="inline-flex items-center gap-1 text-muted-foreground"><Lock className="h-3 w-3" />Restricted</span>}</TableCell>
              <TableCell>{fmtDate(v.followUpDate)}</TableCell></TableRow>)}</TableBody></Table></div>
          {meta && <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} onPage={setPage} />}
        </>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent><DialogHeader><DialogTitle>Add visit</DialogTitle></DialogHeader>
          <div className="space-y-3">
            {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
            {!doctorId && <label className="space-y-1 text-sm">Doctor
              <select className="flex h-10 w-full rounded-md border bg-background px-3 text-sm" value={form.doctorId} onChange={(e) => setForm({ ...form, doctorId: e.target.value })}><option value="">Select…</option>{doctors.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>}
            <label className="space-y-1 text-sm">Consultation notes<Textarea rows={4} value={form.consultationNotes} onChange={(e) => setForm({ ...form, consultationNotes: e.target.value })} /></label>
            <label className="space-y-1 text-sm">Diagnosis<Textarea rows={2} value={form.diagnosis} onChange={(e) => setForm({ ...form, diagnosis: e.target.value })} /></label>
            <label className="space-y-1 text-sm">Follow-up date<Input type="date" value={form.followUpDate} onChange={(e) => setForm({ ...form, followUpDate: e.target.value })} /></label>
            <Button onClick={() => void save()} disabled={saving}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save visit</Button>
          </div></DialogContent>
      </Dialog>
    </div>
  );
}

function Notes({ id }: { id: string }) {
  const { toast } = useToast();
  const { data, loading, error, reload } = useApi<{ id: string; content: string; createdAt: string; author: { name: string } }[]>(`/admin/patients/${id}/notes`);
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  async function add() {
    if (!text.trim()) return;
    setSaving(true);
    try { await api.post(`/admin/patients/${id}/notes`, { content: text }); setText(''); toast({ title: 'Note added' }); reload(); }
    catch (e) { toast({ variant: 'destructive', title: 'Failed', description: e instanceof ApiError ? e.message : undefined }); } finally { setSaving(false); }
  }
  return (
    <div className="space-y-4">
      <div className="space-y-2"><Textarea rows={3} placeholder="Add an internal note (not visible to the patient)…" value={text} maxLength={5000} onChange={(e) => setText(e.target.value)} /><Button size="sm" onClick={() => void add()} disabled={saving || !text.trim()}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Add note</Button></div>
      {loading ? <LoadingSkeleton rows={2} /> : error ? <ErrorState message={error} onRetry={reload} /> : !data?.length ? <EmptyState title="No notes" /> : (
        <ul className="space-y-3">{data.map((n) => <li key={n.id} className="rounded-lg border p-3 text-sm"><p className="whitespace-pre-wrap">{n.content}</p><p className="mt-2 text-xs text-muted-foreground">{n.author.name} · {fmtDateTime(n.createdAt)}</p></li>)}</ul>
      )}
    </div>
  );
}

function MedicalCard({ p, canEdit, onSaved }: { p: PatientRow; canEdit: boolean; onSaved: () => void }) {
  const { toast } = useToast();
  const [edit, setEdit] = useState(false);
  const [vals, setVals] = useState({ medicalHistory: p.medicalHistory ?? '', allergies: p.allergies ?? '' });
  const [saving, setSaving] = useState(false);
  async function save() {
    setSaving(true);
    try { await api.patch(`/admin/patients/${p.id}/medical`, vals); toast({ title: 'Medical details updated' }); setEdit(false); onSaved(); }
    catch (e) { toast({ variant: 'destructive', title: 'Failed', description: e instanceof ApiError ? e.message : undefined }); } finally { setSaving(false); }
  }
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0"><CardTitle className="flex items-center gap-2 text-base"><Lock className="h-4 w-4" />Medical information</CardTitle>{canEdit && !edit && <Button size="sm" variant="outline" onClick={() => setEdit(true)}>Edit</Button>}</CardHeader>
      <CardContent>
        {edit ? (
          <div className="space-y-3">
            <label className="space-y-1 text-sm">Medical history<Textarea rows={4} value={vals.medicalHistory} onChange={(e) => setVals({ ...vals, medicalHistory: e.target.value })} /></label>
            <label className="space-y-1 text-sm">Allergies<Textarea rows={2} value={vals.allergies} onChange={(e) => setVals({ ...vals, allergies: e.target.value })} /></label>
            <div className="flex gap-2"><Button size="sm" onClick={() => void save()} disabled={saving}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save</Button><Button size="sm" variant="outline" onClick={() => setEdit(false)}>Cancel</Button></div>
          </div>
        ) : <dl><Row k="Medical history" v={p.medicalHistory} /><Row k="Allergies" v={p.allergies} /></dl>}
      </CardContent>
    </Card>
  );
}

export default function PatientProfilePage() {
  const { id } = useParams<{ id: string }>();
  const { can, user } = useAuth();
  const { toast } = useToast();
  const { data: p, loading, error, reload } = useApi<PatientRow>(`/admin/patients/${id}`);
  const [editOpen, setEditOpen] = useState(false);
  const [deact, setDeact] = useState(false);

  if (loading) return <LoadingSkeleton rows={6} />;
  if (error || !p) return <ErrorState message={error ?? 'Patient not found'} onRetry={reload} />;
  const age = ageFromDob(p.dateOfBirth);

  async function toggleActive() {
    try {
      if (p!.isActive) await api.delete(`/admin/patients/${id}`); else await api.patch(`/admin/patients/${id}`, { isActive: true });
      toast({ title: p!.isActive ? 'Patient deactivated' : 'Patient reactivated' }); reload();
    } catch (e) { toast({ variant: 'destructive', title: 'Failed', description: e instanceof ApiError ? e.message : undefined }); }
    setDeact(false);
  }

  return (
    <div className="space-y-4">
      <Button asChild variant="ghost" size="sm"><Link href="/admin/patients"><ArrowLeft className="mr-2 h-4 w-4" />All patients</Link></Button>
      <Card><CardContent className="flex flex-wrap items-center gap-4 pt-6">
        <div className="min-w-0 flex-1"><h2 className="text-xl font-semibold">{p.fullName}</h2><p className="text-sm text-muted-foreground">{p.patientCode} · {labelize(p.gender)}{age !== null && ` · ${age} yrs`} · Registered {fmtDate(p.createdAt)}</p></div>
        <StatusBadge status={p.isActive ? 'ACTIVE' : 'INACTIVE'} />
        {can('patients:write') && <><Button variant="outline" size="sm" onClick={() => setEditOpen(true)}><Pencil className="mr-2 h-4 w-4" />Edit</Button>
          <Button variant="outline" size="sm" onClick={() => (p.isActive ? setDeact(true) : void toggleActive())}>{p.isActive ? 'Deactivate' : 'Reactivate'}</Button></>}
      </CardContent></Card>
      <Tabs defaultValue="personal">
        <TabsList className="h-auto flex-wrap"><TabsTrigger value="personal">Personal</TabsTrigger><TabsTrigger value="appointments">Appointments</TabsTrigger><TabsTrigger value="visits">Visit history</TabsTrigger><TabsTrigger value="notes">Notes</TabsTrigger></TabsList>
        <TabsContent value="personal" className="space-y-4">
          <Card><CardHeader><CardTitle className="text-base">Personal information</CardTitle></CardHeader><CardContent><dl>
            <Row k="Full name" v={p.fullName} /><Row k="Date of birth" v={p.dateOfBirth ? `${fmtDate(p.dateOfBirth)}${age !== null ? ` (${age} yrs)` : ''}` : null} /><Row k="Gender" v={labelize(p.gender)} />
            <Row k="Phone" v={p.phone} /><Row k="Email" v={p.email} /><Row k="Address" v={p.address} /><Row k="Emergency contact" v={p.emergencyContactName ? `${p.emergencyContactName} · ${p.emergencyContactPhone ?? ''}` : null} />
          </dl></CardContent></Card>
          {p.medicalAccess && <MedicalCard p={p} canEdit={can('patients:medical')} onSaved={reload} />}
        </TabsContent>
        <TabsContent value="appointments">{can('appointments:read') ? <Appointments id={id} /> : <EmptyState title="Not permitted" />}</TabsContent>
        <TabsContent value="visits"><Visits id={id} canAdd={can('visits:write')} doctorId={user?.doctor?.id} /></TabsContent>
        <TabsContent value="notes">{can('patients:notes') ? <Notes id={id} /> : <EmptyState title="Not permitted" />}</TabsContent>
      </Tabs>
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>Edit patient</DialogTitle></DialogHeader><PatientForm patient={p} onSaved={() => { setEditOpen(false); reload(); }} /></DialogContent>
      </Dialog>
      <ConfirmationModal open={deact} onOpenChange={setDeact} title="Deactivate this patient?" description="The record and its history are kept, but the patient is hidden from active lists." confirmLabel="Deactivate" onConfirm={toggleActive} />
    </div>
  );
}
