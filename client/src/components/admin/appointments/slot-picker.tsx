'use client';

import { cn } from '@/lib/utils';
import { ErrorState, LoadingSkeleton } from '@/components/admin/page-states';
import { useApi } from '@/hooks/use-api';
import { to12h } from '@/lib/utils/datetime';
import type { SlotsResponse } from './types';

/** Shows the server-computed slots (schedule, leave, holidays, existing bookings). Selection value = slot start ISO. */
export function SlotPicker({ doctorId, date, value, onChange, excludeAppointmentId }: { doctorId?: string; date?: string; value?: string; onChange: (iso: string) => void; excludeAppointmentId?: string }) {
  const { data, loading, error, reload } = useApi<SlotsResponse>(doctorId && date ? '/admin/appointments/slots' : null, { doctorId, date, excludeAppointmentId });
  if (!doctorId || !date) return <p className="text-sm text-muted-foreground">Choose a doctor and date to see available times.</p>;
  if (loading) return <LoadingSkeleton rows={2} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data?.slots.length) return <p className="rounded-md bg-muted p-3 text-sm">{data?.closedReason ?? 'No slots on this day.'}</p>;
  const free = data.slots.filter((s) => s.available).length;
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">{free} of {data.slots.length} slots available · {data.slotMinutes} min each</p>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5" role="listbox" aria-label="Available times">
        {data.slots.map((s) => (
          <button key={s.startsAt} type="button" role="option" aria-selected={value === s.startsAt} disabled={!s.available} title={s.available ? undefined : (s.reason ?? 'unavailable')} onClick={() => onChange(s.startsAt)}
            className={cn('rounded-md border px-2 py-1.5 text-sm transition-colors', value === s.startsAt ? 'border-primary bg-primary text-primary-foreground' : s.available ? 'hover:border-primary hover:bg-primary/5' : 'cursor-not-allowed bg-muted text-muted-foreground line-through opacity-60')}>
            {to12h(s.time)}
          </button>
        ))}
      </div>
    </div>
  );
}
