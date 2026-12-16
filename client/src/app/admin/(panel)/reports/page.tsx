'use client';

import { useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ErrorState } from '@/components/admin/page-states';
import { AppointmentsOverTime, CompletedVsCancelled, Registrations, RevenueChart, StatusDistribution, VIZ_STYLE } from '@/components/admin/dashboard/charts';
import { ReportTableCard, type ReportData } from '@/components/admin/reports/report-table';
import type { Department, DoctorRow } from '@/components/admin/doctors/types';
import { useAuth } from '@/lib/auth/auth-context';
import { useApi } from '@/hooks/use-api';
import { addDays, money, todayKey } from '@/lib/utils/datetime';

type Preset = 'today' | 'yesterday' | 'last7' | 'last30' | 'custom';
type Group = 'day' | 'week' | 'month';
const ALL = 'all';
const PRESETS: { v: Preset; l: string }[] = [{ v: 'today', l: 'Today' }, { v: 'yesterday', l: 'Yesterday' }, { v: 'last7', l: 'Last 7 days' }, { v: 'last30', l: 'Last 30 days' }, { v: 'custom', l: 'Custom' }];
const TYPES = [['appointments', 'Appointments'], ['revenue', 'Revenue'], ['doctors', 'Doctors'], ['departments', 'Departments'], ['patients', 'Patients']] as const;

function Kpi({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return <Card><CardContent className="p-4"><p className="text-xs font-medium text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>{hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}</CardContent></Card>;
}
const num = (v: number | string | undefined) => (typeof v === 'number' ? v.toLocaleString('en-IN') : '—');
const pc = (v: number | string | undefined) => (typeof v === 'number' ? `${v}%` : '—');

function ReportView({ type, query, group }: { type: string; query: Record<string, string | undefined>; group: Group }) {
  const { data, loading, error, reload } = useApi<ReportData>(`/admin/reports/${type}`, { ...query, group });
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <div className="space-y-3"><div className="grid grid-cols-2 gap-3 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20" />)}</div><Skeleton className="h-72" /></div>;
  const s = data.summary; const t = data.tables; const q = { ...query, group };
  const series = t.main.rows;
  return (
    <div className={`space-y-4 ${loading ? 'opacity-60' : ''}`} aria-busy={loading}>
      {type === 'appointments' && <>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4"><Kpi label="Total appointments" value={num(s.total)} /><Kpi label="Completed" value={num(s.completed)} hint={`${pc(s.completionRate)} of total`} /><Kpi label="Cancelled" value={num(s.cancelled)} hint={`${pc(s.cancellationRate)} of total`} /><Kpi label="No-show" value={num(s.noShow)} hint={`${pc(s.noShowRate)} of total`} /></div>
        <div className="grid gap-3 lg:grid-cols-2">
          <AppointmentsOverTime series={series.map((r) => ({ label: String(r.period), total: Number(r.total) }))} />
          <CompletedVsCancelled series={series.map((r) => ({ label: String(r.period), completed: Number(r.completed), cancelled: Number(r.cancelled) }))} />
          <StatusDistribution items={t.status.rows.map((r) => ({ status: String(r.name).toUpperCase().replace(/ /g, '_'), count: Number(r.count) }))} />
        </div>
        <ReportTableCard title="Appointments by period" report={type} data={t.main} query={q} />
        <div className="grid gap-3 lg:grid-cols-2"><ReportTableCard title="By source" report={type} table="source" data={t.source} query={q} maxHeight="max-h-60" /><ReportTableCard title="By type" report={type} table="type" data={t.type} query={q} maxHeight="max-h-60" /></div>
      </>}
      {type === 'revenue' && <>
        <p className="text-xs text-muted-foreground">Revenue counts only payments with status Paid, by the date they were paid. Refunded and pending payments are excluded.</p>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4"><Kpi label="Total revenue" value={money(Number(s.totalRevenue))} /><Kpi label="Payments" value={num(s.payments)} /><Kpi label="Average payment" value={money(Number(s.averagePayment))} /><Kpi label="Refunded" value={money(Number(s.refundedAmount))} hint={`${num(s.refundedCount)} payment(s), not counted above`} /></div>
        <RevenueChart series={series.map((r) => ({ label: String(r.period), amount: Number(r.revenue) }))} />
        <ReportTableCard title="Revenue by period" report={type} data={t.main} query={q} />
        <div className="grid gap-3 lg:grid-cols-3"><ReportTableCard title="By payment method" report={type} table="method" data={t.method} query={q} maxHeight="max-h-60" /><ReportTableCard title="By doctor" report={type} table="doctor" data={t.doctor} query={q} maxHeight="max-h-60" /><ReportTableCard title="By department" report={type} table="department" data={t.department} query={q} maxHeight="max-h-60" /></div>
      </>}
      {(type === 'doctors' || type === 'departments') && <>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4"><Kpi label={type === 'doctors' ? 'Doctors with appointments' : 'Departments with appointments'} value={num(s.entities)} /><Kpi label="Appointments" value={num(s.appointments)} /><Kpi label="Completed" value={num(s.completed)} /><Kpi label="Revenue" value={money(Number(s.revenue))} /></div>
        <ReportTableCard title={type === 'doctors' ? 'Doctor performance' : 'Department performance'} report={type} data={t.main} query={q} maxHeight="max-h-[32rem]" />
      </>}
      {type === 'patients' && <>
        <p className="text-xs text-muted-foreground">Aggregated counts only — no patient names, contact details or medical information appear in reports.</p>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4"><Kpi label="Total patients" value={num(s.totalPatients)} /><Kpi label="New in range" value={num(s.newPatients)} /><Kpi label="Seen in range" value={num(s.activePatients)} /><Kpi label="Returning" value={num(s.returningPatients)} hint="Seen before the range too" /></div>
        <Registrations items={series.map((r) => ({ label: String(r.period), count: Number(r.newPatients) }))} />
        <div className="grid gap-3 lg:grid-cols-2"><ReportTableCard title="New patients by gender" report={type} table="gender" data={t.gender} query={q} maxHeight="max-h-60" /><ReportTableCard title="New patients by age" report={type} table="age" data={t.age} query={q} maxHeight="max-h-60" /></div>
        <ReportTableCard title="New patients by period" report={type} data={t.main} query={q} />
      </>}
    </div>
  );
}

export default function ReportsPage() {
  const { user } = useAuth();
  const isDoctor = user?.role === 'DOCTOR';
  const [tab, setTab] = useState<string>('appointments');
  const [preset, setPreset] = useState<Preset>('last30');
  const [from, setFrom] = useState(addDays(todayKey(), -29));
  const [to, setTo] = useState(todayKey());
  const [doctorId, setDoctorId] = useState(ALL);
  const [departmentId, setDepartmentId] = useState(ALL);
  const [group, setGroup] = useState<Group>('day');
  const [nonce, setNonce] = useState(0);
  const doctors = useApi<DoctorRow[]>(isDoctor ? null : '/admin/doctors', { limit: 100 });
  const depts = useApi<Department[]>('/admin/departments');
  const customOk = preset !== 'custom' || (!!from && !!to && from <= to);
  const query = useMemo(() => ({ preset, ...(preset === 'custom' ? { from, to } : {}), ...(doctorId !== ALL ? { doctorId } : {}), ...(departmentId !== ALL ? { departmentId } : {}) }), [preset, from, to, doctorId, departmentId]);

  return (
    <div className="space-y-4">
      <style>{VIZ_STYLE}</style>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-2xl font-semibold">Reports</h1><p className="text-sm text-muted-foreground">Every table can be exported as CSV; the file contains exactly what you see.</p></div>
        <Button variant="outline" size="sm" onClick={() => setNonce((n) => n + 1)}><RefreshCw className="mr-2 h-4 w-4" />Refresh</Button>
      </div>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Report filters">
        <div className="flex flex-wrap gap-1 rounded-lg border p-1">{PRESETS.map((p) => <Button key={p.v} size="sm" variant={preset === p.v ? 'default' : 'ghost'} className="h-8" aria-pressed={preset === p.v} onClick={() => setPreset(p.v)}>{p.l}</Button>)}</div>
        {preset === 'custom' && <div className="flex items-center gap-2"><Input type="date" aria-label="From date" className="h-9 w-40" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /><span className="text-muted-foreground">to</span><Input type="date" aria-label="To date" className="h-9 w-40" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></div>}
        {!isDoctor && <Select value={doctorId} onValueChange={setDoctorId}><SelectTrigger className="h-9 w-48" aria-label="Doctor"><SelectValue /></SelectTrigger><SelectContent><SelectItem value={ALL}>All doctors</SelectItem>{doctors.data?.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent></Select>}
        <Select value={departmentId} onValueChange={setDepartmentId}><SelectTrigger className="h-9 w-48" aria-label="Department"><SelectValue /></SelectTrigger><SelectContent><SelectItem value={ALL}>All departments</SelectItem>{depts.data?.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent></Select>
        <div className="flex gap-1 rounded-lg border p-1" role="group" aria-label="Group by">{(['day', 'week', 'month'] as Group[]).map((g) => <Button key={g} size="sm" variant={group === g ? 'default' : 'ghost'} className="h-8 capitalize" aria-pressed={group === g} onClick={() => setGroup(g)}>{g}</Button>)}</div>
        {!customOk && <p role="alert" className="text-sm text-destructive">Choose a valid date range.</p>}
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="h-auto flex-wrap">{TYPES.map(([k, l]) => <TabsTrigger key={k} value={k}>{l}</TabsTrigger>)}</TabsList>
        {TYPES.map(([k]) => <TabsContent key={k} value={k}>{tab === k && customOk && <ReportView key={`${k}-${nonce}`} type={k} query={query} group={group} />}</TabsContent>)}
      </Tabs>
    </div>
  );
}
