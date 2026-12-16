'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ActionsCell, ActionsHead, ViewAction } from '@/components/admin/table-actions';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DoctorForm } from '@/components/admin/doctors/doctor-form';
import { LeaveManager } from '@/components/admin/doctors/leave-manager';
import { ScheduleEditor } from '@/components/admin/doctors/schedule-editor';
import type { DoctorRow } from '@/components/admin/doctors/types';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/admin/page-states';
import { Pagination } from '@/components/admin/pagination';
import { StatusBadge } from '@/components/admin/status-badge';
import { useAuth } from '@/lib/auth/auth-context';
import { useApi } from '@/hooks/use-api';
import { fmtDateTime, money } from '@/lib/utils/datetime';
import { useTableLabels } from '@/lib/columns/column-labels';

interface Appt { id: string; code: string; startsAt: string; status: string; type: string; needsReview: boolean; patient: { id: string; fullName: string; phone: string }; department?: { name: string } | null }

const APPT_COLS = [{ key: 'code', label: 'ID' }, { key: 'when', label: 'When' }, { key: 'patient', label: 'Patient' }, { key: 'department', label: 'Department' }, { key: 'status', label: 'Status' }, { key: 'actions', label: 'Actions' }];

function DoctorAppointments({ id }: { id: string }) {
  const L = useTableLabels('doctor-appointments', 'Doctor appointments', APPT_COLS);
  const [page, setPage] = useState(1);
  const [scope, setScope] = useState<'upcoming' | 'past'>('upcoming');
  const { data, meta, loading, error, reload } = useApi<Appt[]>(`/admin/doctors/${id}/appointments`, { page, limit: 10, scope });
  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        {(['upcoming', 'past'] as const).map((s) => <Button key={s} size="sm" variant={scope === s ? 'default' : 'outline'} onClick={() => { setScope(s); setPage(1); }} className="capitalize">{s === 'past' ? 'History' : s}</Button>)}
      </div>
      {loading ? <LoadingSkeleton rows={4} /> : error ? <ErrorState message={error} onRetry={reload} /> : !data?.length ? <EmptyState title="No appointments" /> : (
        <>
          <div className="overflow-x-auto"><Table>
            <TableHeader><TableRow><TableHead>{L('code')}</TableHead><TableHead>{L('when')}</TableHead><TableHead>{L('patient')}</TableHead><TableHead>{L('department')}</TableHead><TableHead>{L('status')}</TableHead><ActionsHead label={L('actions')} /></TableRow></TableHeader>
            <TableBody>{data.map((a) => (
              <TableRow key={a.id}>
                <TableCell className="font-mono text-xs">{a.code}</TableCell><TableCell className="whitespace-nowrap">{fmtDateTime(a.startsAt)}</TableCell>
                <TableCell><Link href={`/admin/patients/${a.patient.id}`} className="hover:underline">{a.patient.fullName}</Link><div className="text-xs text-muted-foreground">{a.patient.phone}</div></TableCell>
                <TableCell>{a.department?.name ?? '—'}</TableCell>
                <TableCell className="space-x-1"><StatusBadge status={a.status} />{a.needsReview && <Badge variant="destructive">Needs review</Badge>}</TableCell>
                <ActionsCell><ViewAction href={`/admin/appointments/${a.id}`} label={`View ${a.code}`} /></ActionsCell>
              </TableRow>))}</TableBody>
          </Table></div>
          {meta && <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} onPage={setPage} />}
        </>
      )}
    </div>
  );
}

export default function DoctorDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { can } = useAuth();
  const { data: d, loading, error, reload } = useApi<DoctorRow>(`/admin/doctors/${id}`);
  if (loading) return <LoadingSkeleton rows={6} />;
  if (error || !d) return <ErrorState message={error ?? 'Doctor not found'} onRetry={reload} />;

  return (
    <div className="space-y-4">
      <Button asChild variant="ghost" size="sm"><Link href="/admin/doctors"><ArrowLeft className="mr-2 h-4 w-4" />All doctors</Link></Button>
      <Card><CardContent className="flex flex-wrap items-center gap-4 pt-6">
        <Avatar className="h-16 w-16"><AvatarImage src={d.imageUrl ?? undefined} alt="" /><AvatarFallback>{d.name.replace(/^Dr\.?\s+/i, '').slice(0, 2).toUpperCase()}</AvatarFallback></Avatar>
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-semibold">{d.name}</h2>
          <p className="text-sm text-muted-foreground">{d.specialty} · {d.experienceYears} yrs · {money(d.consultationFee)} · {d.slotDurationMinutes} min slots</p>
        </div>
        <StatusBadge status={d.isActive ? 'ACTIVE' : 'INACTIVE'} />
      </CardContent></Card>
      <Tabs defaultValue="profile">
        <TabsList className="flex-wrap h-auto"><TabsTrigger value="profile">Profile</TabsTrigger><TabsTrigger value="schedule">Weekly schedule</TabsTrigger><TabsTrigger value="leave">Leave</TabsTrigger><TabsTrigger value="appointments">Appointments</TabsTrigger></TabsList>
        <Card className="mt-4"><CardContent className="pt-6">
          <TabsContent value="profile" className="mt-0">{can('doctors:write') ? <DoctorForm doctor={d} onSaved={reload} /> : <p className="text-sm text-muted-foreground">{d.overview ?? 'No overview.'}</p>}</TabsContent>
          <TabsContent value="schedule" className="mt-0"><ScheduleEditor doctorId={d.id} slotMinutes={d.slotDurationMinutes} canEdit={can('doctors:schedule')} /></TabsContent>
          <TabsContent value="leave" className="mt-0"><LeaveManager doctorId={d.id} canEdit={can('doctors:schedule')} /></TabsContent>
          <TabsContent value="appointments" className="mt-0">{can('appointments:read') ? <DoctorAppointments id={d.id} /> : <EmptyState title="Not permitted" />}</TabsContent>
        </CardContent></Card>
      </Tabs>
    </div>
  );
}
