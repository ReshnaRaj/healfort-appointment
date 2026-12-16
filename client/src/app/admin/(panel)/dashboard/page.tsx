'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Activity, CalendarCheck, CalendarClock, CheckCircle2, Clock, IndianRupee, RefreshCw, Stethoscope, Users, XCircle, Building2 } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/admin/page-states';
import { StatusBadge } from '@/components/admin/status-badge';
import { StatusActions } from '@/components/admin/appointments/status-actions';
import type { Department, DoctorRow } from '@/components/admin/doctors/types';
import { AppointmentsOverTime, CompletedVsCancelled, Registrations, RevenueChart, StatusDistribution, VIZ_STYLE } from '@/components/admin/dashboard/charts';
import type { Activity as ActivityRow, Availability, DashAppointments, DashAppt, Group, Preset, RevenueData, Stats, Summary } from '@/components/admin/dashboard/types';
import { cn } from '@/lib/utils';
import { useAuth } from '@/lib/auth/auth-context';
import { useApi } from '@/hooks/use-api';
import { fmtDate, fmtDateTime, fmtTime, money, todayKey, addDays } from '@/lib/utils/datetime';

const ALL = 'all';
/** Same header for every list card so titles and "View all" links line up. */
const CARD_HEAD = 'flex-row items-center justify-between space-y-0 pb-3';
/**
 * The last card of each column absorbs any extra row height (on wide screens) and scrolls its list inside, so both
 * columns end on the same line without blank gaps. Cards with no rows keep their natural height.
 */
const FILL_CARD = 'lg:flex-1';
const FILL_BODY = 'relative lg:min-h-[14rem] lg:flex-1';
const FILL_LIST = 'lg:absolute lg:inset-x-6 lg:bottom-6 lg:top-0 lg:max-h-none';
const PRESETS: { v: Preset; l: string }[] = [{ v: 'today', l: 'Today' }, { v: 'yesterday', l: 'Yesterday' }, { v: 'last7', l: 'Last 7 days' }, { v: 'last30', l: 'Last 30 days' }, { v: 'custom', l: 'Custom' }];

function Stat({ label, value, icon: Icon, hint, loading }: { label: string; value: React.ReactNode; icon: React.ElementType; hint?: string; loading?: boolean }) {
  return (
    <Card>
      <CardContent className="flex items-start justify-between p-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">{label}</p>
          {loading ? <Skeleton className="mt-2 h-7 w-16" /> : <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>}
          {hint && !loading && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
        </div>
        <Icon className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
      </CardContent>
    </Card>
  );
}

function ApptRowItem({ a, onChanged, showDate, compact }: { a: DashAppt; onChanged: () => void; showDate?: boolean; compact?: boolean }) {
  const meta = `${a.code} · ${a.doctor.name}${(a.service ?? a.department) ? ` · ${(a.service ?? a.department)!.name}` : ''}`;
  // Narrow columns: name + status on one line, then date and small actions, instead of a tall wrapped stack.
  if (compact) {
    return (
      <li className="space-y-1.5 py-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <Link href={`/admin/appointments/${a.id}`} className="block truncate text-sm font-medium hover:underline">{a.patient.fullName}</Link>
            <p className="truncate text-xs text-muted-foreground" title={meta}>{meta}</p>
          </div>
          <StatusBadge status={a.status} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs tabular-nums text-muted-foreground">{showDate ? fmtDateTime(a.startsAt) : fmtTime(a.startsAt)}</span>
          <StatusActions id={a.id} code={a.code} status={a.status} onChanged={onChanged} size="xs" />
        </div>
      </li>
    );
  }
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-3">
      <div className="min-w-0">
        <Link href={`/admin/appointments/${a.id}`} className="font-medium hover:underline">{a.patient.fullName}</Link>
        <p className="truncate text-xs text-muted-foreground">
          {a.code} · {a.doctor.name}{(a.service ?? a.department) ? ` · ${(a.service ?? a.department)!.name}` : ''}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm tabular-nums text-muted-foreground">{showDate ? fmtDateTime(a.startsAt) : fmtTime(a.startsAt)}</span>
        <StatusBadge status={a.status} />
        <StatusActions id={a.id} code={a.code} status={a.status} onChanged={onChanged} />
      </div>
    </li>
  );
}

export default function DashboardPage() {
  const { user, can } = useAuth();
  const isDoctor = user?.role === 'DOCTOR';
  const [preset, setPreset] = useState<Preset>('last7');
  const [from, setFrom] = useState(addDays(todayKey(), -6));
  const [to, setTo] = useState(todayKey());
  const [doctorId, setDoctorId] = useState(ALL);
  const [departmentId, setDepartmentId] = useState(ALL);
  const [group, setGroup] = useState<Group>('day');

  const customOk = preset !== 'custom' || (!!from && !!to && from <= to);
  const q = useMemo(() => ({ preset, ...(preset === 'custom' ? { from, to } : {}), ...(doctorId !== ALL ? { doctorId } : {}), ...(departmentId !== ALL ? { departmentId } : {}) }), [preset, from, to, doctorId, departmentId]);
  const path = (p: string, ok = true) => (customOk && ok ? `/admin/dashboard/${p}` : null);

  const summary = useApi<Summary>(path('summary'), q);
  const stats = useApi<Stats>(path('appointment-statistics'), { ...q, group });
  const revenue = useApi<RevenueData>(path('revenue', can('reports:read')), q);
  const appts = useApi<DashAppointments>(path('appointments'), q);
  const avail = useApi<Availability>(path('doctor-availability'), q);
  const activity = useApi<ActivityRow[]>(path('recent-activities', can('activity_logs:read')));
  const hasAvail = !!avail.data?.items.length;
  const hasActivity = !!activity.data?.length;
  const doctors = useApi<DoctorRow[]>(isDoctor ? null : '/admin/doctors', { limit: 100 });
  const depts = useApi<Department[]>('/admin/departments');

  const reloadAll = () => { summary.reload(); stats.reload(); revenue.reload(); appts.reload(); avail.reload(); activity.reload(); };
  const s = summary.data;
  const sl = summary.loading && !s;

  return (
    <div className="space-y-6">
      <style>{VIZ_STYLE}</style>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Dashboard</h1>
          <p className="text-sm text-muted-foreground">Welcome back, {user?.name}.{s ? ` Showing ${fmtDate(`${s.range.from}T00:00:00+05:30`)} – ${fmtDate(`${s.range.to}T00:00:00+05:30`)}.` : ''}</p>
        </div>
        <Button variant="outline" size="sm" onClick={reloadAll}><RefreshCw className="mr-2 h-4 w-4" />Refresh</Button>
      </div>

      {/* Filters — one row above the data */}
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Dashboard filters">
        <div className="flex flex-wrap gap-1 rounded-lg border p-1">
          {PRESETS.map((p) => <Button key={p.v} size="sm" variant={preset === p.v ? 'default' : 'ghost'} className="h-8" onClick={() => setPreset(p.v)} aria-pressed={preset === p.v}>{p.l}</Button>)}
        </div>
        {preset === 'custom' && (
          <div className="flex items-center gap-2">
            <Input type="date" aria-label="From date" className="h-9 w-40" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
            <span className="text-muted-foreground">to</span>
            <Input type="date" aria-label="To date" className="h-9 w-40" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
          </div>
        )}
        {!isDoctor && (
          <Select value={doctorId} onValueChange={setDoctorId}>
            <SelectTrigger className="h-9 w-48" aria-label="Doctor"><SelectValue placeholder="All doctors" /></SelectTrigger>
            <SelectContent><SelectItem value={ALL}>All doctors</SelectItem>{doctors.data?.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent>
          </Select>
        )}
        <Select value={departmentId} onValueChange={setDepartmentId}>
          <SelectTrigger className="h-9 w-48" aria-label="Department"><SelectValue placeholder="All departments" /></SelectTrigger>
          <SelectContent><SelectItem value={ALL}>All departments</SelectItem>{depts.data?.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent>
        </Select>
        {!customOk && <p role="alert" className="text-sm text-destructive">Choose a valid date range.</p>}
      </div>

      {summary.error ? <ErrorState message={summary.error} onRetry={summary.reload} /> : (
        <section aria-label="Summary" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          <Stat loading={sl} label="Today's appointments" value={s?.appointments.today} icon={CalendarClock} hint="Excluding cancelled" />
          <Stat loading={sl} label="Appointments in range" value={s?.appointments.total} icon={CalendarCheck} />
          <Stat loading={sl} label="Pending" value={s?.appointments.pending} icon={Clock} />
          <Stat loading={sl} label="Confirmed" value={s?.appointments.confirmed} icon={CalendarCheck} />
          <Stat loading={sl} label="Completed" value={s?.appointments.completed} icon={CheckCircle2} />
          <Stat loading={sl} label="Cancelled" value={s?.appointments.cancelled} icon={XCircle} />
          <Stat loading={sl} label={isDoctor ? 'My patients' : 'Total patients'} value={s?.patients.total} icon={Users} hint={s ? `${s.patients.newInRange} new in range · ${s.patients.newThisMonth} this month` : undefined} />
          <Stat loading={sl} label="Doctors" value={s?.doctors} icon={Stethoscope} />
          {!isDoctor && <Stat loading={sl} label="Departments" value={s?.departments} icon={Building2} />}
          {(sl || s?.revenue) && <Stat loading={sl} label="Revenue (range)" value={s?.revenue ? money(s.revenue.range) : ''} icon={IndianRupee} hint={s?.revenue ? `Today ${money(s.revenue.today)} · 7d ${money(s.revenue.week)} · Month ${money(s.revenue.month)}` : undefined} />}
        </section>
      )}

      {/* Charts */}
      <section aria-label="Charts" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Trends</h2>
          <div className="flex gap-1 rounded-lg border p-1" role="group" aria-label="Group by">
            {(['day', 'week', 'month'] as Group[]).map((g) => <Button key={g} size="sm" variant={group === g ? 'default' : 'ghost'} className="h-7 capitalize" onClick={() => setGroup(g)} aria-pressed={group === g}>{g}</Button>)}
          </div>
        </div>
        {stats.error ? <ErrorState message={stats.error} onRetry={stats.reload} /> : !stats.data ? (
          <div className="grid gap-3 lg:grid-cols-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-72" />)}</div>
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            <AppointmentsOverTime series={stats.data.series} />
            <CompletedVsCancelled series={stats.data.series} />
            <StatusDistribution items={stats.data.statusDistribution} />
            <Registrations items={stats.data.registrations} />
          </div>
        )}
        {can('reports:read') && (revenue.error ? <ErrorState message={revenue.error} onRetry={revenue.reload} /> : revenue.data ? <RevenueChart series={revenue.data.series} /> : <Skeleton className="h-72" />)}
      </section>

      {/* Appointments, availability and activity: two independent columns, so each card is as tall as its own content */}
      <section className="grid gap-3 lg:grid-cols-3" aria-label="Appointments and activity">
        <div className="flex min-w-0 flex-col gap-3 lg:col-span-2">
          <Card>
            <CardHeader className={CARD_HEAD}>
              <CardTitle className="text-base">Today&apos;s appointments{appts.data ? <span className="ml-2 text-sm font-normal text-muted-foreground">{appts.data.today.length}</span> : null}</CardTitle>
              <Button asChild variant="link" size="sm" className="h-auto p-0"><Link href="/admin/appointments">View all</Link></Button>
            </CardHeader>
            <CardContent>
              {appts.error ? <ErrorState message={appts.error} onRetry={appts.reload} /> : !appts.data ? <Skeleton className="h-24" /> :
                appts.data.today.length === 0 ? <p className="py-4 text-center text-sm text-muted-foreground">No appointments scheduled for today.</p> :
                <ul className="max-h-[26rem] divide-y overflow-y-auto">{appts.data.today.map((a) => <ApptRowItem key={a.id} a={a} onChanged={reloadAll} />)}</ul>}
            </CardContent>
          </Card>

          <Card className={cn('flex flex-col', hasAvail && FILL_CARD)}>
            <CardHeader className={CARD_HEAD}><CardTitle className="text-base">Doctor availability <span className="text-xs font-normal text-muted-foreground">today</span></CardTitle></CardHeader>
            <CardContent className={cn(hasAvail && FILL_BODY)}>
              {avail.error ? <ErrorState message={avail.error} onRetry={avail.reload} /> : !avail.data ? <Skeleton className="h-24" /> : avail.data.items.length === 0 ? <p className="py-4 text-center text-sm text-muted-foreground">No doctors match the filters.</p> :
                <ul className={cn('max-h-80 divide-y overflow-y-auto', FILL_LIST)}>{avail.data.items.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar className="h-8 w-8"><AvatarImage src={d.imageUrl ?? undefined} alt="" /><AvatarFallback>{d.name.replace(/^Dr\.?\s*/i, '').slice(0, 2).toUpperCase()}</AvatarFallback></Avatar>
                      <div className="min-w-0"><p className="truncate text-sm font-medium">{d.name}</p><p className="truncate text-xs text-muted-foreground">{d.specialty} · {d.todayAppointments} today</p></div>
                    </div>
                    <div className="text-right"><StatusBadge status={d.status} /><p className="mt-0.5 text-[11px] text-muted-foreground">{d.reason}</p></div>
                  </li>))}</ul>}
            </CardContent>
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          <Card>
            <CardHeader className={CARD_HEAD}>
              <CardTitle className="text-base">Upcoming{appts.data ? <span className="ml-2 text-sm font-normal text-muted-foreground">{appts.data.upcoming.length}</span> : null}</CardTitle>
              <Button asChild variant="link" size="sm" className="h-auto p-0"><Link href="/admin/appointments">View all</Link></Button>
            </CardHeader>
            <CardContent>
              {!appts.data ? <Skeleton className="h-24" /> : appts.data.upcoming.length === 0 ? <p className="py-4 text-center text-sm text-muted-foreground">Nothing upcoming.</p> :
                <ul className="max-h-[28rem] divide-y overflow-y-auto">{appts.data.upcoming.map((a) => <ApptRowItem key={a.id} a={a} onChanged={reloadAll} showDate compact />)}</ul>}
            </CardContent>
          </Card>

          {can('activity_logs:read') && (
            <Card className={cn('flex flex-col', hasActivity && FILL_CARD)}>
              <CardHeader className={CARD_HEAD}><CardTitle className="flex items-center gap-2 text-base"><Activity className="h-4 w-4" />Recent activity</CardTitle><Button asChild variant="link" size="sm" className="h-auto p-0"><Link href="/admin/activity-logs">View all</Link></Button></CardHeader>
              <CardContent className={cn(hasActivity && FILL_BODY)}>
                {activity.error ? <ErrorState message={activity.error} onRetry={activity.reload} /> : !activity.data ? <Skeleton className="h-24" /> : activity.data.length === 0 ? <p className="py-4 text-center text-sm text-muted-foreground">No recent activity.</p> :
                  <ul className={cn('max-h-80 divide-y overflow-y-auto', FILL_LIST)}>{activity.data.map((a) => (
                    <li key={a.id} className="py-2.5 text-sm"><p>{a.summary ?? a.action}</p><p className="text-xs text-muted-foreground">{a.userName ?? 'System'} · {fmtDateTime(a.createdAt)}</p></li>))}</ul>}
              </CardContent>
            </Card>
          )}
        </div>
      </section>
    </div>
  );
}
