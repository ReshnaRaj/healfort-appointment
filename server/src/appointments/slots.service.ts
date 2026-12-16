import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, PrismaClient } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { DATE_RE, TIME_RE, endOfLocalDay, localToUtc, startOfLocalDay, todayLocal, toMinutes, utcToLocal } from '../common/utils/tz';

export type Db = PrismaClient | Prisma.TransactionClient;
const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export interface Slot { startsAt: Date; endsAt: Date; time: string; available: boolean; remaining: number; reason?: 'past' | 'leave' | 'booked' | 'break' | 'holiday' }
export interface SlotResult { date: string; doctorId: string; slotMinutes: number; slots: Slot[]; closedReason?: string }

interface DayHours { open?: string; close?: string; closed?: boolean; breaks?: { start: string; end: string }[] }

@Injectable()
export class SlotsService {
  constructor(private prisma: PrismaService) {}

  /**
   * Every bookable slot for a doctor on a clinic-local date, from: weekly sessions → clinic hours/breaks/holidays
   * → doctor leave → already reserved slots (respecting maxPerSlot) → past times.
   * `db` lets the booking transaction recompute against its own (locked) view.
   */
  async forDate(clinicId: string, doctorId: string, date: string, opts: { db?: Db; excludeAppointmentId?: string; enforceWindow?: boolean } = {}): Promise<SlotResult> {
    const db = opts.db ?? this.prisma;
    if (!DATE_RE.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) throw new BadRequestException('date must be a valid YYYY-MM-DD');

    const doctor = await db.doctor.findFirst({ where: { id: doctorId, clinicId, deletedAt: null } });
    if (!doctor) throw new NotFoundException('Doctor not found');
    const base: SlotResult = { date, doctorId, slotMinutes: doctor.slotDurationMinutes, slots: [] };
    if (!doctor.isActive || !doctor.isAvailable) return { ...base, closedReason: 'Doctor is not accepting appointments' };

    const settings = await db.clinicSetting.findUnique({ where: { clinicId } });
    if (opts.enforceWindow) {
      const today = todayLocal();
      const max = new Date(Date.parse(`${today}T00:00:00Z`) + (settings?.bookingWindowDays ?? 30) * 86_400_000).toISOString().slice(0, 10);
      if (date < today) return { ...base, closedReason: 'Date is in the past' };
      if (date > max) return { ...base, closedReason: `Bookings open up to ${settings?.bookingWindowDays ?? 30} days ahead` };
    }

    const holidays = ((settings?.holidays as unknown[]) ?? []).map((h) => (typeof h === 'string' ? h : (h as { date?: string })?.date));
    if (holidays.includes(date)) return { ...base, closedReason: 'Clinic holiday' };

    const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
    const hours = ((settings?.workingHours as Record<string, DayHours> | null) ?? {})[DAY_KEYS[dow]];
    if (hours?.closed) return { ...base, closedReason: 'Clinic closed' };

    const sessions = await db.doctorSchedule.findMany({ where: { clinicId, doctorId, dayOfWeek: dow, isActive: true }, orderBy: { startTime: 'asc' } });
    if (!sessions.length) return { ...base, closedReason: 'Doctor does not work on this day' };

    const dayStart = startOfLocalDay(date); const dayEnd = endOfLocalDay(date);
    const [leaves, reserved] = await Promise.all([
      db.doctorLeave.findMany({ where: { clinicId, doctorId, startsAt: { lt: dayEnd }, endsAt: { gt: dayStart } } }),
      db.appointmentSlot.findMany({
        where: { clinicId, doctorId, startsAt: { lt: dayEnd }, endsAt: { gt: dayStart }, ...(opts.excludeAppointmentId ? { appointmentId: { not: opts.excludeAppointmentId } } : {}) },
        select: { startsAt: true, endsAt: true },
      }),
    ]);

    const now = Date.now(); const step = doctor.slotDurationMinutes; const slots: Slot[] = [];
    for (const s of sessions) {
      const sStart = toMinutes(s.startTime); const sEnd = toMinutes(s.endTime);
      for (let m = sStart; m + step <= sEnd; m += step) {
        const hh = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
        const startsAt = localToUtc(date, hh); const endsAt = new Date(startsAt.getTime() + step * 60_000);
        let reason: Slot['reason'];
        if (hours?.open && hours?.close && (m < toMinutes(hours.open) || m + step > toMinutes(hours.close))) reason = 'break';
        else if (hours?.breaks?.some((b) => m < toMinutes(b.end) && m + step > toMinutes(b.start))) reason = 'break';
        else if (startsAt.getTime() <= now) reason = 'past';
        else if (leaves.some((l) => startsAt < l.endsAt && endsAt > l.startsAt)) reason = 'leave';
        const used = reserved.filter((r) => r.startsAt < endsAt && r.endsAt > startsAt).length;
        const remaining = Math.max(0, s.maxPerSlot - used);
        if (!reason && remaining === 0) reason = 'booked';
        slots.push({ startsAt, endsAt, time: hh, available: !reason, remaining: reason ? 0 : remaining, reason });
      }
    }
    return { ...base, slots };
  }

  /** Validates an exact slot start (HH:mm in clinic time) and returns it. Throws if it is not a free, generated slot. */
  async requireFree(clinicId: string, doctorId: string, startsAt: Date, db: Db, opts: { excludeAppointmentId?: string; enforceWindow?: boolean } = {}) {
    const local = utcToLocal(startsAt);
    const hh = `${String(Math.floor(local.minutes / 60)).padStart(2, '0')}:${String(local.minutes % 60).padStart(2, '0')}`;
    if (!TIME_RE.test(hh)) throw new BadRequestException('Invalid time');
    const result = await this.forDate(clinicId, doctorId, local.date, { db, ...opts });
    const slot = result.slots.find((s) => s.time === hh);
    if (!slot) throw new BadRequestException({ message: result.closedReason ?? "That time is not part of the doctor's schedule", code: 'NOT_A_SLOT' });
    if (!slot.available) throw new ConflictException({ message: slot.reason === 'booked' ? 'That slot has just been booked. Please choose another time.' : `That time is not available (${slot.reason})`, code: 'SLOT_UNAVAILABLE' });
    return { slot, slotMinutes: result.slotMinutes };
  }
}
