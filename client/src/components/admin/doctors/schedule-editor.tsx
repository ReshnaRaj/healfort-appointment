'use client';

import { useEffect, useState } from 'react';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ErrorState, LoadingSkeleton } from '@/components/admin/page-states';
import { api, ApiError } from '@/lib/api/client';
import { useApi } from '@/hooks/use-api';
import { useToast } from '@/hooks/use-toast';
import { DAY_NAMES } from '@/lib/utils/datetime';
import type { ScheduleSession } from './types';

const ORDER = [1, 2, 3, 4, 5, 6, 0];
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

export function ScheduleEditor({ doctorId, slotMinutes, canEdit }: { doctorId: string; slotMinutes: number; canEdit: boolean }) {
  const { toast } = useToast();
  const { data, loading, error, reload } = useApi<ScheduleSession[]>(`/admin/doctors/${doctorId}/schedules`);
  const [rows, setRows] = useState<ScheduleSession[]>([]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  useEffect(() => { if (data) setRows(data.map((s) => ({ dayOfWeek: s.dayOfWeek, startTime: s.startTime, endTime: s.endTime, maxPerSlot: s.maxPerSlot }))); }, [data]);

  const update = (i: number, patch: Partial<ScheduleSession>) => setRows((r) => r.map((x, idx) => (idx === i ? { ...x, ...patch } : x)));

  async function save() {
    setFormError(null);
    for (const r of rows) {
      if (!r.startTime || !r.endTime || mins(r.startTime) >= mins(r.endTime)) return setFormError(`${DAY_NAMES[r.dayOfWeek]}: start time must be before end time`);
    }
    setSaving(true);
    try { await api.patch(`/admin/doctors/${doctorId}/schedules`, { sessions: rows }); toast({ title: 'Schedule saved' }); reload(); }
    catch (e) { setFormError(e instanceof ApiError ? e.message : 'Could not save schedule'); } finally { setSaving(false); }
  }

  if (loading) return <LoadingSkeleton rows={4} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Bookable slots are generated from these sessions using the doctor&apos;s {slotMinutes}-minute appointment duration. A gap between sessions is a break.</p>
      {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}
      <div className="divide-y rounded-lg border">
        {ORDER.map((day) => {
          const dayRows = rows.map((r, i) => ({ r, i })).filter((x) => x.r.dayOfWeek === day);
          return (
            <div key={day} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-start">
              <div className="w-28 pt-2 text-sm font-medium">{DAY_NAMES[day]}</div>
              <div className="flex-1 space-y-2">
                {dayRows.length === 0 && <p className="pt-2 text-sm text-muted-foreground">Not working</p>}
                {dayRows.map(({ r, i }) => {
                  const slots = mins(r.endTime) > mins(r.startTime) ? Math.floor((mins(r.endTime) - mins(r.startTime)) / slotMinutes) : 0;
                  return (
                    <div key={i} className="flex flex-wrap items-center gap-2">
                      <Input type="time" value={r.startTime} disabled={!canEdit} onChange={(e) => update(i, { startTime: e.target.value })} className="w-32" aria-label={`${DAY_NAMES[day]} start`} />
                      <span>to</span>
                      <Input type="time" value={r.endTime} disabled={!canEdit} onChange={(e) => update(i, { endTime: e.target.value })} className="w-32" aria-label={`${DAY_NAMES[day]} end`} />
                      <span className="text-xs text-muted-foreground">{slots} slots</span>
                      {canEdit && <Button type="button" size="icon" variant="ghost" onClick={() => setRows((x) => x.filter((_, idx) => idx !== i))} aria-label="Remove session"><Trash2 className="h-4 w-4" /></Button>}
                    </div>
                  );
                })}
              </div>
              {canEdit && <Button type="button" size="sm" variant="outline" onClick={() => setRows((r) => [...r, { dayOfWeek: day, startTime: '09:00', endTime: '13:00', maxPerSlot: 1 }])}><Plus className="mr-1 h-4 w-4" />Session</Button>}
            </div>
          );
        })}
      </div>
      {canEdit && <Button onClick={() => void save()} disabled={saving}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save schedule</Button>}
    </div>
  );
}
