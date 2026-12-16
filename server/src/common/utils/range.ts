import { BadRequestException } from '@nestjs/common';
import { endOfLocalDay, startOfLocalDay, todayLocal } from './tz';

export const PRESETS = ['today', 'yesterday', 'last7', 'last30', 'custom'] as const;
export type Preset = (typeof PRESETS)[number];
export const MAX_RANGE_DAYS = 366;
const DAY = 86_400_000;

export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);

export interface DateRange { from: string; to: string; start: Date; end: Date; days: number }

/** Resolves a preset or custom range to inclusive clinic-local dates and half-open UTC bounds. */
export function resolveRange(preset: Preset, from?: string, to?: string): DateRange {
  const today = todayLocal();
  let f = today, t = today;
  switch (preset) {
    case 'yesterday': f = t = addDays(today, -1); break;
    case 'last7': f = addDays(today, -6); break;
    case 'last30': f = addDays(today, -29); break;
    case 'custom':
      if (!from || !to) throw new BadRequestException('from and to are required for a custom range');
      f = from; t = to;
      if (Number.isNaN(Date.parse(`${f}T00:00:00Z`)) || Number.isNaN(Date.parse(`${t}T00:00:00Z`))) throw new BadRequestException('Invalid date');
      break;
  }
  if (t < f) throw new BadRequestException('"to" must not be before "from"');
  const days = daysBetween(f, t) + 1;
  if (days > MAX_RANGE_DAYS) throw new BadRequestException(`Range cannot exceed ${MAX_RANGE_DAYS} days`);
  return { from: f, to: t, start: startOfLocalDay(f), end: endOfLocalDay(t), days };
}

/** Bucket key for grouping a clinic-local date: the day itself, its Monday, or YYYY-MM. */
export function bucketOf(date: string, group: 'day' | 'week' | 'month') {
  if (group === 'month') return date.slice(0, 7);
  if (group === 'week') { const dow = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7; return addDays(date, -dow); }
  return date;
}
