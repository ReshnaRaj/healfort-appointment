'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, Download, Plus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ActionsCell, ActionsHead, ViewAction } from '@/components/admin/table-actions';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/admin/page-states';
import { Pagination } from '@/components/admin/pagination';
import { StatusBadge, labelize } from '@/components/admin/status-badge';
import { CreateAppointmentDialog } from '@/components/admin/appointments/create-dialog';
import { StatusActions } from '@/components/admin/appointments/status-actions';
import { STATUSES, type ApptRow } from '@/components/admin/appointments/types';
import type { Department, DoctorRow } from '@/components/admin/doctors/types';
import { downloadFile } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/auth-context';
import { useApi } from '@/hooks/use-api';
import { useDebounce } from '@/hooks/use-debounce';
import { useToast } from '@/hooks/use-toast';
import { fmtDate, fmtTime } from '@/lib/utils/datetime';
import { useTableLabels } from '@/lib/columns/column-labels';

const ALL = 'all';
const SOURCES = ['WEBSITE', 'ADMIN', 'PHONE', 'WALK_IN'];

const COLS = [{ key: 'code', label: 'ID' }, { key: 'patientName', label: 'Patient' }, { key: 'doctorName', label: 'Doctor' }, { key: 'department', label: 'Department' }, { key: 'startsAt', label: 'When' }, { key: 'type', label: 'Type' }, { key: 'source', label: 'Source' }, { key: 'status', label: 'Status' }, { key: 'createdAt', label: 'Created' }, { key: 'actions', label: 'Actions' }];

export default function AppointmentsPage() {
  const L = useTableLabels('appointments', 'Appointments', COLS);
  const router = useRouter();
  const { can, user } = useAuth();
  const { toast } = useToast();
  const [f, setF] = useState({ search: '', dateFrom: '', dateTo: '', doctorId: ALL, departmentId: ALL, status: ALL, source: ALL, needsReview: false });
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ by: string; order: 'asc' | 'desc' }>({ by: 'startsAt', order: 'desc' });
  const [createOpen, setCreateOpen] = useState(false);
  const search = useDebounce(f.search);
  const clean = (v: string) => (v === ALL || v === '' ? undefined : v);
  const query = { search: search || undefined, dateFrom: f.dateFrom || undefined, dateTo: f.dateTo || undefined, doctorId: clean(f.doctorId), departmentId: clean(f.departmentId), status: clean(f.status), source: clean(f.source), needsReview: f.needsReview || undefined, sortBy: sort.by, sortOrder: sort.order };
  const { data, meta, loading, error, reload } = useApi<ApptRow[]>('/admin/appointments', { page, limit: 15, ...query });
  const doctors = useApi<DoctorRow[]>(user?.role === 'DOCTOR' ? null : '/admin/doctors', { limit: 100 });
  const depts = useApi<Department[]>('/admin/departments');
  const set = (patch: Partial<typeof f>) => { setF((x) => ({ ...x, ...patch })); setPage(1); };

  const th = (key: string, by?: string) => { const label = L(key); return (
    <TableHead>
      {by ? <button className="inline-flex items-center gap-1 font-medium" onClick={() => setSort((s) => ({ by, order: s.by === by && s.order === 'asc' ? 'desc' : 'asc' }))}>{label}{sort.by === by && (sort.order === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}</button> : label}
    </TableHead>
  ); };

  async function exportCsv() {
    try { await downloadFile('/admin/appointments/export', query, `appointments-${new Date().toISOString().slice(0, 10)}.csv`); toast({ title: 'Export ready' }); }
    catch { toast({ variant: 'destructive', title: 'Export failed' }); }
  }

  return (
    <Card>
      <CardContent className="space-y-4 pt-6">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Input placeholder="Search ID, patient, phone…" value={f.search} onChange={(e) => set({ search: e.target.value })} aria-label="Search appointments" />
          <Input type="date" value={f.dateFrom} onChange={(e) => set({ dateFrom: e.target.value })} aria-label="From date" />
          <Input type="date" value={f.dateTo} onChange={(e) => set({ dateTo: e.target.value })} aria-label="To date" />
          {user?.role !== 'DOCTOR' && (
            <Select value={f.doctorId} onValueChange={(v) => set({ doctorId: v })}><SelectTrigger aria-label="Doctor"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value={ALL}>All doctors</SelectItem>{doctors.data?.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent></Select>
          )}
          <Select value={f.departmentId} onValueChange={(v) => set({ departmentId: v })}><SelectTrigger aria-label="Department"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value={ALL}>All departments</SelectItem>{depts.data?.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent></Select>
          <Select value={f.status} onValueChange={(v) => set({ status: v })}><SelectTrigger aria-label="Status"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value={ALL}>All statuses</SelectItem>{STATUSES.map((s) => <SelectItem key={s} value={s}>{labelize(s)}</SelectItem>)}</SelectContent></Select>
          <Select value={f.source} onValueChange={(v) => set({ source: v })}><SelectTrigger aria-label="Booking source"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value={ALL}>All sources</SelectItem>{SOURCES.map((s) => <SelectItem key={s} value={s}>{labelize(s)}</SelectItem>)}</SelectContent></Select>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.needsReview} onChange={(e) => set({ needsReview: e.target.checked })} />Needs review only</label>
        </div>
        <div className="flex flex-wrap gap-2">
          {can('appointments:write') && <Button onClick={() => setCreateOpen(true)}><Plus className="mr-2 h-4 w-4" />New appointment</Button>}
          <Button variant="outline" onClick={() => void exportCsv()}><Download className="mr-2 h-4 w-4" />Export CSV</Button>
          <Button variant="ghost" onClick={() => { setF({ search: '', dateFrom: '', dateTo: '', doctorId: ALL, departmentId: ALL, status: ALL, source: ALL, needsReview: false }); setPage(1); }}>Clear filters</Button>
        </div>

        {loading ? <LoadingSkeleton /> : error ? <ErrorState message={error} onRetry={reload} /> : !data?.length ? <EmptyState title="No appointments found" description="Adjust the filters or create a new appointment." /> : (
          <>
            <div className="overflow-x-auto"><Table>
              <TableHeader><TableRow>{th('code', 'code')}{th('patientName', 'patientName')}{th('doctorName', 'doctorName')}<TableHead>{L('department')}</TableHead>{th('startsAt', 'startsAt')}<TableHead>{L('type')}</TableHead><TableHead>{L('source')}</TableHead>{th('status', 'status')}{th('createdAt', 'createdAt')}<ActionsHead label={L('actions')} /></TableRow></TableHeader>
              <TableBody>{data.map((a) => (
                <TableRow key={a.id} className="cursor-pointer" onClick={() => router.push(`/admin/appointments/${a.id}`)}>
                  <TableCell className="font-mono text-xs"><Link href={`/admin/appointments/${a.id}`} onClick={(e) => e.stopPropagation()} className="hover:underline">{a.code}</Link></TableCell>
                  <TableCell><div className="font-medium">{a.patient.fullName}</div><div className="text-xs text-muted-foreground">{a.patient.phone}</div></TableCell>
                  <TableCell>{a.doctor.name}</TableCell><TableCell>{a.department?.name ?? a.service?.name ?? '—'}</TableCell>
                  <TableCell className="whitespace-nowrap"><div>{fmtDate(a.startsAt)}</div><div className="text-xs text-muted-foreground">{fmtTime(a.startsAt)}</div></TableCell>
                  <TableCell>{labelize(a.type)}</TableCell><TableCell>{labelize(a.source)}</TableCell>
                  <TableCell className="space-y-1"><StatusBadge status={a.status} />{a.needsReview && <Badge variant="destructive" className="ml-1">Review</Badge>}</TableCell>
                  <TableCell className="whitespace-nowrap">{fmtDate(a.createdAt)}</TableCell>
                  <ActionsCell stopRowClick><StatusActions id={a.id} code={a.code} status={a.status} onChanged={reload} size="xs" nowrap /><ViewAction href={`/admin/appointments/${a.id}`} label={`View ${a.code}`} /></ActionsCell>
                </TableRow>))}</TableBody>
            </Table></div>
            {meta && <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} onPage={setPage} />}
          </>
        )}
      </CardContent>
      <CreateAppointmentDialog open={createOpen} onOpenChange={setCreateOpen} onCreated={(id) => { reload(); router.push(`/admin/appointments/${id}`); }} />
    </Card>
  );
}
