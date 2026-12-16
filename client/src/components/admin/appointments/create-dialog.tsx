'use client';

import { useState } from 'react';
import { Loader2, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PatientForm } from '@/components/admin/patients/patient-form';
import type { PatientRow } from '@/components/admin/patients/types';
import type { DoctorRow } from '@/components/admin/doctors/types';
import { api, ApiError } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/auth-context';
import { useApi } from '@/hooks/use-api';
import { useDebounce } from '@/hooks/use-debounce';
import { useToast } from '@/hooks/use-toast';
import { todayKey } from '@/lib/utils/datetime';
import { SlotPicker } from './slot-picker';

export function CreateAppointmentDialog({ open, onOpenChange, onCreated, defaults }: { open: boolean; onOpenChange: (o: boolean) => void; onCreated: (id: string) => void; defaults?: { doctorId?: string; date?: string; patientId?: string } }) {
  const { toast } = useToast();
  const { can } = useAuth();
  const [patientQ, setPatientQ] = useState('');
  const [patient, setPatient] = useState<Pick<PatientRow, 'id' | 'fullName' | 'phone'> | null>(null);
  const [doctorId, setDoctorId] = useState(defaults?.doctorId ?? '');
  const [date, setDate] = useState(defaults?.date ?? todayKey());
  const [startsAt, setStartsAt] = useState<string>();
  const [type, setType] = useState('CONSULTATION');
  const [source, setSource] = useState('PHONE');
  const [status, setStatus] = useState('CONFIRMED');
  const [reason, setReason] = useState('');
  const [registerOpen, setRegisterOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const q = useDebounce(patientQ);
  const results = useApi<PatientRow[]>(open && !patient && q.trim().length >= 2 ? '/admin/patients' : null, { search: q.trim(), limit: 6, isActive: 'true' });
  const doctors = useApi<DoctorRow[]>(open ? '/admin/doctors' : null, { limit: 100, isActive: 'true' });
  const patientsDefault = useApi<PatientRow>(open && defaults?.patientId && !patient ? `/admin/patients/${defaults.patientId}` : null);
  const selected = patient ?? patientsDefault.data ?? null;

  async function save() {
    setError(null);
    if (!selected) return setError('Select or register a patient');
    if (!doctorId) return setError('Select a doctor');
    if (!startsAt) return setError('Select a time slot');
    setSaving(true);
    try {
      const { data } = await api.post<{ id: string; code: string }>('/admin/appointments', { patientId: selected.id, doctorId, startsAt, type, source, status, reason: reason || undefined });
      toast({ title: 'Appointment created', description: data.code });
      onOpenChange(false); onCreated(data.id);
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Could not create appointment'); if (e instanceof ApiError && e.status === 409) setStartsAt(undefined); } finally { setSaving(false); }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>New appointment</DialogTitle><DialogDescription>Times shown already account for the doctor&apos;s schedule, leave and existing bookings.</DialogDescription></DialogHeader>
          <div className="space-y-4">
            {error && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-2 text-sm text-destructive">{error}</p>}
            <div className="space-y-2">
              <label className="text-sm font-medium">Patient</label>
              {selected ? (
                <div className="flex items-center justify-between rounded-md border p-2 text-sm"><span>{selected.fullName} · {selected.phone}</span><Button size="sm" variant="ghost" onClick={() => { setPatient(null); setPatientQ(''); }}>Change</Button></div>
              ) : (
                <>
                  <div className="flex gap-2"><Input placeholder="Search by name or phone…" value={patientQ} onChange={(e) => setPatientQ(e.target.value)} />{can('patients:write') && <Button type="button" variant="outline" onClick={() => setRegisterOpen(true)}><UserPlus className="mr-2 h-4 w-4" />New</Button>}</div>
                  {results.data && <ul className="divide-y rounded-md border text-sm">{results.data.length === 0 ? <li className="p-2 text-muted-foreground">No match. Register a new patient.</li> : results.data.map((p) => <li key={p.id}><button type="button" className="w-full p-2 text-left hover:bg-muted" onClick={() => setPatient(p)}>{p.fullName} <span className="text-muted-foreground">· {p.phone} · {p.patientCode}</span></button></li>)}</ul>}
                </>
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1"><label className="text-sm font-medium">Doctor</label>
                <Select value={doctorId} onValueChange={(v) => { setDoctorId(v); setStartsAt(undefined); }}><SelectTrigger><SelectValue placeholder="Select doctor" /></SelectTrigger>
                  <SelectContent>{doctors.data?.map((d) => <SelectItem key={d.id} value={d.id}>{d.name} — {d.specialty}</SelectItem>)}</SelectContent></Select></div>
              <div className="space-y-1"><label className="text-sm font-medium" htmlFor="ap-date">Date</label><Input id="ap-date" type="date" min={todayKey()} value={date} onChange={(e) => { setDate(e.target.value); setStartsAt(undefined); }} /></div>
            </div>
            <SlotPicker doctorId={doctorId} date={date} value={startsAt} onChange={setStartsAt} />
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1"><label className="text-sm font-medium">Type</label><Select value={type} onValueChange={setType}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="CONSULTATION">Consultation</SelectItem><SelectItem value="FOLLOW_UP">Follow-up</SelectItem><SelectItem value="PROCEDURE">Procedure</SelectItem><SelectItem value="EMERGENCY">Emergency</SelectItem></SelectContent></Select></div>
              <div className="space-y-1"><label className="text-sm font-medium">Booked via</label><Select value={source} onValueChange={setSource}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="PHONE">Phone</SelectItem><SelectItem value="WALK_IN">Walk-in</SelectItem><SelectItem value="ADMIN">Front desk</SelectItem></SelectContent></Select></div>
              <div className="space-y-1"><label className="text-sm font-medium">Status</label><Select value={status} onValueChange={setStatus}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="CONFIRMED">Confirmed</SelectItem><SelectItem value="PENDING">Pending</SelectItem></SelectContent></Select></div>
            </div>
            <div className="space-y-1"><label className="text-sm font-medium" htmlFor="ap-reason">Reason / complaint</label><Input id="ap-reason" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></div>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button><Button onClick={() => void save()} disabled={saving}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Create appointment</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={registerOpen} onOpenChange={setRegisterOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>Register patient</DialogTitle></DialogHeader>
          <PatientForm onSaved={(p) => { setRegisterOpen(false); api.get<PatientRow>(`/admin/patients/${p.id}`).then((r) => setPatient(r.data)); }} /></DialogContent>
      </Dialog>
    </>
  );
}
