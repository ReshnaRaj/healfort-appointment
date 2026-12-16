'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Pencil, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ActionsCell, ActionsHead, ViewAction } from '@/components/admin/table-actions';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/admin/page-states';
import { Pagination } from '@/components/admin/pagination';
import { StatusBadge, labelize } from '@/components/admin/status-badge';
import { PatientForm } from '@/components/admin/patients/patient-form';
import type { PatientRow } from '@/components/admin/patients/types';
import { useAuth } from '@/lib/auth/auth-context';
import { useApi } from '@/hooks/use-api';
import { useDebounce } from '@/hooks/use-debounce';
import { ageFromDob, fmtDate } from '@/lib/utils/datetime';
import { useTableLabels } from '@/lib/columns/column-labels';

const COLS = [{ key: 'id', label: 'ID' }, { key: 'name', label: 'Name' }, { key: 'age', label: 'Age' }, { key: 'gender', label: 'Gender' }, { key: 'phone', label: 'Phone' }, { key: 'email', label: 'Email' }, { key: 'registered', label: 'Registered' }, { key: 'appts', label: 'Appts' }, { key: 'lastVisit', label: 'Last visit' }, { key: 'status', label: 'Status' }, { key: 'actions', label: 'Actions' }];

export default function PatientsPage() {
  const L = useTableLabels('patients', 'Patients', COLS);
  const router = useRouter();
  const { can } = useAuth();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [gender, setGender] = useState('all');
  const [active, setActive] = useState('true');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const q = useDebounce(search);
  const { data, meta, loading, error, reload } = useApi<PatientRow[]>('/admin/patients', {
    page, limit: 15, search: q || undefined, gender: gender === 'all' ? undefined : gender, isActive: active === 'all' ? undefined : active,
  });

  return (
    <Card>
      <CardContent className="space-y-4 pt-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Input placeholder="Search name, phone, patient ID…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="sm:max-w-xs" aria-label="Search patients" />
          <Select value={gender} onValueChange={(v) => { setGender(v); setPage(1); }}>
            <SelectTrigger className="sm:w-40" aria-label="Gender"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">Any gender</SelectItem><SelectItem value="MALE">Male</SelectItem><SelectItem value="FEMALE">Female</SelectItem><SelectItem value="OTHER">Other</SelectItem></SelectContent>
          </Select>
          <Select value={active} onValueChange={(v) => { setActive(v); setPage(1); }}>
            <SelectTrigger className="sm:w-40" aria-label="Status"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="true">Active</SelectItem><SelectItem value="false">Deactivated</SelectItem><SelectItem value="all">All</SelectItem></SelectContent>
          </Select>
          {can('patients:write') && <Button className="sm:ml-auto" onClick={() => setOpen(true)}><Plus className="mr-2 h-4 w-4" />Register patient</Button>}
        </div>
        {loading ? <LoadingSkeleton /> : error ? <ErrorState message={error} onRetry={reload} /> : !data?.length ? (
          <EmptyState title="No patients found" description={search ? 'Try a different search.' : 'Registered patients will appear here.'} />
        ) : (
          <>
            <div className="overflow-x-auto"><Table>
              <TableHeader><TableRow><TableHead>{L('id')}</TableHead><TableHead>{L('name')}</TableHead><TableHead>{L('age')}</TableHead><TableHead>{L('gender')}</TableHead><TableHead>{L('phone')}</TableHead><TableHead>{L('email')}</TableHead><TableHead>{L('registered')}</TableHead><TableHead>{L('appts')}</TableHead><TableHead>{L('lastVisit')}</TableHead><TableHead>{L('status')}</TableHead><ActionsHead label={L('actions')} /></TableRow></TableHeader>
              <TableBody>{data.map((p) => (
                <TableRow key={p.id} className="cursor-pointer" onClick={() => router.push(`/admin/patients/${p.id}`)}>
                  <TableCell className="font-mono text-xs">{p.patientCode}</TableCell>
                  <TableCell className="font-medium"><Link href={`/admin/patients/${p.id}`} onClick={(e) => e.stopPropagation()} className="hover:underline">{p.fullName}</Link></TableCell>
                  <TableCell>{ageFromDob(p.dateOfBirth) ?? '—'}</TableCell>
                  <TableCell>{labelize(p.gender)}</TableCell>
                  <TableCell>{p.phone}</TableCell><TableCell>{p.email ?? '—'}</TableCell>
                  <TableCell className="whitespace-nowrap">{fmtDate(p.createdAt)}</TableCell>
                  <TableCell>{p.totalAppointments}</TableCell><TableCell className="whitespace-nowrap">{fmtDate(p.lastVisit)}</TableCell>
                  <TableCell><StatusBadge status={p.isActive ? 'ACTIVE' : 'INACTIVE'} /></TableCell>
                  <ActionsCell stopRowClick>
                    <ViewAction href={`/admin/patients/${p.id}`} label={`View ${p.fullName}`} />
                    {can('patients:write') && <Button size="icon" variant="ghost" aria-label={`Edit ${p.fullName}`} title={`Edit ${p.fullName}`} onClick={() => setEditing(p.id)}><Pencil className="h-4 w-4" /></Button>}
                  </ActionsCell>
                </TableRow>))}</TableBody>
            </Table></div>
            {meta && <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} onPage={setPage} />}
          </>
        )}
      </CardContent>
      {editing && <EditPatientDialog id={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>Register patient</DialogTitle><DialogDescription>Phone numbers are used to match website bookings to existing patients.</DialogDescription></DialogHeader>
          <PatientForm onSaved={(p) => { setOpen(false); reload(); router.push(`/admin/patients/${p.id}`); }} />
        </DialogContent>
      </Dialog>
    </Card>
  );
}

/** Loads the full record first, so saving never blanks fields the list does not show. */
function EditPatientDialog({ id, onClose, onSaved }: { id: string; onClose: () => void; onSaved: () => void }) {
  const { data, loading, error, reload } = useApi<PatientRow>(`/admin/patients/${id}`);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>Edit patient</DialogTitle></DialogHeader>
        {loading ? <LoadingSkeleton rows={4} /> : error || !data ? <ErrorState message={error ?? 'Could not load the patient'} onRetry={reload} /> : <PatientForm patient={data} onSaved={onSaved} />}
      </DialogContent>
    </Dialog>
  );
}
