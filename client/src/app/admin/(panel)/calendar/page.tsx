'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ErrorState, LoadingSkeleton } from '@/components/admin/page-states';
import { CreateAppointmentDialog } from '@/components/admin/appointments/create-dialog';
import { cn } from '@/lib/utils';
import { useAuth } from '@/lib/auth/auth-context';
import { useApi } from '@/hooks/use-api';
import { addDays, dowOf, fmtTime, localParts, to12h, todayKey } from '@/lib/utils/datetime';

type View = 'day' | 'week' | 'month';
interface CalAppt { id: string; code: string; startsAt: string; endsAt: string; status: string; needsReview: boolean; patient: { fullName: string }; doctor: { id: string; name: string } }
interface CalDoctor { id: string; name: string; schedules: { dayOfWeek: number; startTime: string; endTime: string }[] }
interface CalLeave { doctorId: string; startsAt: string; endsAt: string }
interface CalData { appointments: CalAppt[]; doctors: CalDoctor[]; leaves: CalLeave[] }

const START_H = 7, END_H = 21, PX = 48;
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const TONE: Record<string, string> = {
  PENDING: 'bg-amber-100 border-amber-400 text-amber-900', CONFIRMED: 'bg-blue-100 border-blue-400 text-blue-900', CHECKED_IN: 'bg-cyan-100 border-cyan-400 text-cyan-900',
  IN_CONSULTATION: 'bg-indigo-100 border-indigo-400 text-indigo-900', COMPLETED: 'bg-emerald-100 border-emerald-400 text-emerald-900', NO_SHOW: 'bg-slate-200 border-slate-400 text-slate-700',
};
const monday = (k: string) => addDays(k, -((dowOf(k) + 6) % 7));
const label = (k: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', ...o }).format(new Date(`${k}T00:00:00Z`));

/** Greedy lane assignment so concurrent appointments sit side by side instead of overlapping. */
function layout(items: CalAppt[]) {
  const sorted = [...items].sort((a, b) => +new Date(a.startsAt) - +new Date(b.startsAt));
  const out: { a: CalAppt; lane: number; lanes: number }[] = [];
  let cluster: typeof out = []; let laneEnds: number[] = []; let clusterEnd = 0;
  const flush = () => { cluster.forEach((c) => (c.lanes = laneEnds.length)); out.push(...cluster); cluster = []; laneEnds = []; };
  for (const a of sorted) {
    const s = +new Date(a.startsAt), e = +new Date(a.endsAt);
    if (cluster.length && s >= clusterEnd) flush();
    let lane = laneEnds.findIndex((end) => end <= s);
    if (lane === -1) { lane = laneEnds.length; laneEnds.push(e); } else laneEnds[lane] = e;
    clusterEnd = Math.max(clusterEnd, e);
    cluster.push({ a, lane, lanes: 1 });
  }
  flush();
  return out;
}

function TimeColumn({ dayKey, appts, doctors, leaves, showDoctor, onOpen }: { dayKey: string; appts: CalAppt[]; doctors: CalDoctor[]; leaves: CalLeave[]; showDoctor: boolean; onOpen: (id: string) => void }) {
  const dow = dowOf(dayKey);
  const sessions = doctors.length === 1 ? doctors[0].schedules.filter((s) => s.dayOfWeek === dow) : [];
  const dayLeaves = doctors.length === 1 ? leaves.filter((l) => localParts(l.startsAt).date <= dayKey && localParts(new Date(+new Date(l.endsAt) - 1)).date >= dayKey) : [];
  const top = (m: number) => ((m - START_H * 60) / 60) * PX;
  return (
    <div className="relative border-l" style={{ height: (END_H - START_H) * PX }}>
      {Array.from({ length: END_H - START_H }).map((_, i) => <div key={i} className="absolute inset-x-0 border-t border-dashed border-muted" style={{ top: i * PX }} />)}
      {sessions.map((s, i) => <div key={i} className="absolute inset-x-0 bg-emerald-50" style={{ top: top(mins(s.startTime)), height: ((mins(s.endTime) - mins(s.startTime)) / 60) * PX }} title="Working hours" />)}
      {dayLeaves.map((l, i) => {
        const a = localParts(l.startsAt), b = localParts(l.endsAt);
        const s = a.date < dayKey ? START_H * 60 : a.minutes, e = b.date > dayKey || (b.minutes === 0 && b.date > dayKey) ? END_H * 60 : (b.date === dayKey ? b.minutes : END_H * 60);
        return <div key={i} className="absolute inset-x-0 bg-red-100/70" style={{ top: Math.max(0, top(s)), height: Math.max(8, ((e - s) / 60) * PX) }} title="Doctor on leave" />;
      })}
      {layout(appts).map(({ a, lane, lanes }) => {
        const p = localParts(a.startsAt), q = localParts(a.endsAt);
        const t = Math.max(0, top(p.minutes)); const h = Math.max(22, ((q.minutes - p.minutes) / 60) * PX - 2);
        return (
          <button key={a.id} onClick={() => onOpen(a.id)} title={`${a.code} · ${a.patient.fullName} · ${a.doctor.name}`}
            className={cn('absolute overflow-hidden rounded border-l-4 px-1 text-left text-[11px] leading-tight shadow-sm hover:z-10 hover:shadow-md', TONE[a.status] ?? 'bg-muted', a.needsReview && 'ring-2 ring-red-500')}
            style={{ top: t, height: h, left: `${(lane / lanes) * 100}%`, width: `calc(${100 / lanes}% - 2px)` }}>
            <div className="font-medium">{fmtTime(a.startsAt)}</div><div className="truncate">{a.patient.fullName}</div>{showDoctor && <div className="truncate opacity-70">{a.doctor.name}</div>}
          </button>
        );
      })}
    </div>
  );
}

export default function CalendarPage() {
  const router = useRouter();
  const { can, user } = useAuth();
  const [view, setView] = useState<View>('week');
  const [anchor, setAnchor] = useState(todayKey());
  const [doctorId, setDoctorId] = useState('all');
  const [create, setCreate] = useState<{ doctorId?: string; date: string } | null>(null);

  const range = useMemo(() => {
    if (view === 'day') return { from: anchor, to: anchor };
    if (view === 'week') { const m = monday(anchor); return { from: m, to: addDays(m, 6) }; }
    const first = `${anchor.slice(0, 7)}-01`; const next = new Date(Date.UTC(+anchor.slice(0, 4), +anchor.slice(5, 7), 1)).toISOString().slice(0, 10);
    return { from: monday(first), to: addDays(monday(addDays(next, -1)), 6) };
  }, [view, anchor]);
  const { data, loading, error, reload } = useApi<CalData>('/admin/appointments/calendar', { ...range, doctorId: doctorId === 'all' ? undefined : doctorId });
  const allDoctors = useApi<{ id: string; name: string }[]>(user?.role === 'DOCTOR' ? null : '/admin/doctors', { limit: 100, isActive: 'true' });

  const step = (dir: 1 | -1) => setAnchor(view === 'day' ? addDays(anchor, dir) : view === 'week' ? addDays(anchor, 7 * dir) : new Date(Date.UTC(+anchor.slice(0, 4), +anchor.slice(5, 7) - 1 + dir, 1)).toISOString().slice(0, 10));
  const title = view === 'day' ? label(anchor, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : view === 'week' ? `${label(range.from, { day: 'numeric', month: 'short' })} – ${label(range.to, { day: 'numeric', month: 'short', year: 'numeric' })}` : label(anchor, { month: 'long', year: 'numeric' });
  const byDay = (k: string) => (data?.appointments ?? []).filter((a) => localParts(a.startsAt).date === k);
  const days = Array.from({ length: view === 'week' ? 7 : 1 }, (_, i) => addDays(range.from, i));
  const dayDoctors = view === 'day' ? (data?.doctors ?? []).filter((d) => doctorId !== 'all' || d.schedules.some((s) => s.dayOfWeek === dowOf(anchor)) || byDay(anchor).some((a) => a.doctor.id === d.id)) : [];
  const selectedDoctor = doctorId !== 'all' && view === 'week' ? data?.doctors.filter((d) => d.id === doctorId) ?? [] : [];

  const hours = Array.from({ length: END_H - START_H }, (_, i) => to12h(`${String(START_H + i).padStart(2, '0')}:00`));
  const gutter = <div className="w-16 shrink-0">{hours.map((h) => <div key={h} className="pr-2 text-right text-[11px] text-muted-foreground" style={{ height: PX }}>{h}</div>)}</div>;

  return (
    <Card><CardContent className="space-y-4 pt-6">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" onClick={() => step(-1)} aria-label="Previous"><ChevronLeft className="h-4 w-4" /></Button>
          <Button variant="outline" size="sm" onClick={() => setAnchor(todayKey())}>Today</Button>
          <Button variant="outline" size="icon" onClick={() => step(1)} aria-label="Next"><ChevronRight className="h-4 w-4" /></Button>
        </div>
        <h2 className="mr-auto text-lg font-semibold">{title}</h2>
        {user?.role !== 'DOCTOR' && <Select value={doctorId} onValueChange={setDoctorId}><SelectTrigger className="w-52" aria-label="Doctor"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">All doctors</SelectItem>{allDoctors.data?.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent></Select>}
        <div className="inline-flex rounded-md border p-0.5" role="tablist">{(['day', 'week', 'month'] as View[]).map((v) => <Button key={v} role="tab" aria-selected={view === v} size="sm" variant={view === v ? 'default' : 'ghost'} onClick={() => setView(v)} className="capitalize">{v}</Button>)}</div>
        {can('appointments:write') && <Button size="sm" onClick={() => setCreate({ doctorId: doctorId === 'all' ? undefined : doctorId, date: anchor < todayKey() ? todayKey() : anchor })}><Plus className="mr-1 h-4 w-4" />New</Button>}
      </div>
      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        {Object.entries(TONE).map(([k, c]) => <span key={k} className="inline-flex items-center gap-1"><span className={cn('h-3 w-3 rounded border-l-4', c)} />{k.replace('_', ' ').toLowerCase()}</span>)}
        <span className="inline-flex items-center gap-1"><span className="h-3 w-3 rounded bg-emerald-50 ring-1 ring-emerald-200" />working hours (single doctor)</span><span className="inline-flex items-center gap-1"><span className="h-3 w-3 rounded bg-red-100" />leave</span>
      </div>

      {loading && !data ? <LoadingSkeleton rows={6} /> : error ? <ErrorState message={error} onRetry={reload} /> : view === 'month' ? (
        <div className="overflow-x-auto"><div className="grid min-w-[700px] grid-cols-7 border-l border-t text-sm">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="border-b border-r bg-muted/40 p-2 text-center text-xs font-medium">{d}</div>)}
          {Array.from({ length: Math.round((Date.parse(range.to) - Date.parse(range.from)) / 86_400_000) + 1 }, (_, i) => addDays(range.from, i)).map((k) => {
            const list = byDay(k); const inMonth = k.slice(0, 7) === anchor.slice(0, 7);
            return (
              <button key={k} onClick={() => { setAnchor(k); setView('day'); }} className={cn('min-h-[104px] border-b border-r p-1.5 text-left align-top hover:bg-muted/40', !inMonth && 'bg-muted/20 text-muted-foreground', k === todayKey() && 'bg-primary/5')}>
                <div className="flex items-center justify-between"><span className={cn('text-xs font-medium', k === todayKey() && 'rounded-full bg-primary px-1.5 text-primary-foreground')}>{+k.slice(8)}</span>{list.length > 0 && <span className="rounded bg-primary/10 px-1 text-[10px] text-primary">{list.length}</span>}</div>
                {list.slice(0, 3).map((a) => <div key={a.id} className={cn('mt-1 truncate rounded px-1 text-[10px]', TONE[a.status])}>{fmtTime(a.startsAt)} {a.patient.fullName}</div>)}
                {list.length > 3 && <div className="mt-1 text-[10px] text-muted-foreground">+{list.length - 3} more</div>}
              </button>
            );
          })}
        </div></div>
      ) : (
        <div className="overflow-x-auto"><div className="flex min-w-[720px]">
          {gutter}
          <div className="flex-1">
            <div className="flex border-b" style={{ marginLeft: 0 }}>
              {view === 'day'
                ? dayDoctors.map((d) => <div key={d.id} className="flex min-w-[170px] flex-1 items-center justify-between gap-1 border-l px-2 py-1.5 text-xs font-medium"><span className="truncate">{d.name}</span>{can('appointments:write') && <button aria-label={`Book with ${d.name}`} onClick={() => setCreate({ doctorId: d.id, date: anchor < todayKey() ? todayKey() : anchor })} className="rounded p-0.5 hover:bg-muted"><Plus className="h-3.5 w-3.5" /></button>}</div>)
                : days.map((k) => <div key={k} className={cn('min-w-[110px] flex-1 border-l px-2 py-1.5 text-center text-xs font-medium', k === todayKey() && 'bg-primary/5 text-primary')}>{label(k, { weekday: 'short', day: 'numeric' })}</div>)}
            </div>
            <div className="flex">
              {view === 'day'
                ? (dayDoctors.length ? dayDoctors.map((d) => <div key={d.id} className="min-w-[170px] flex-1"><TimeColumn dayKey={anchor} appts={byDay(anchor).filter((a) => a.doctor.id === d.id)} doctors={[d]} leaves={(data?.leaves ?? []).filter((l) => l.doctorId === d.id)} showDoctor={false} onOpen={(id) => router.push(`/admin/appointments/${id}`)} /></div>)
                  : <p className="flex-1 p-8 text-center text-sm text-muted-foreground">No doctors are scheduled or booked on this day.</p>)
                : days.map((k) => <div key={k} className="min-w-[110px] flex-1"><TimeColumn dayKey={k} appts={byDay(k)} doctors={selectedDoctor} leaves={data?.leaves ?? []} showDoctor={doctorId === 'all'} onOpen={(id) => router.push(`/admin/appointments/${id}`)} /></div>)}
            </div>
          </div>
        </div></div>
      )}
      {create && <CreateAppointmentDialog key={`${create.doctorId}-${create.date}`} open onOpenChange={(o) => !o && setCreate(null)} defaults={create} onCreated={() => { setCreate(null); reload(); }} />}
    </CardContent></Card>
  );
}
