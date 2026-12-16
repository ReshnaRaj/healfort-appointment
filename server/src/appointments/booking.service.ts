import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { randomBytes } from 'crypto';
import { SlotsService } from './slots.service';
import { utcToLocal } from '../common/utils/tz';

export interface BookingInput {
  clinicId: string; patientId: string; doctorId: string; startsAt: Date;
  departmentId?: string | null; serviceId?: string | null; type?: any; source: any; status: any;
  reason?: string | null; internalNotes?: string | null; createdById?: string | null; enforceWindow?: boolean;
}

const TOKEN_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newBookingToken = () => 'HF-' + Array.from(randomBytes(10), (b) => TOKEN_ALPHABET[b % TOKEN_ALPHABET.length]).join('');

/**
 * Concurrency-safe slot reservation.
 *  1. Row-lock the doctor (SELECT … FOR UPDATE) so bookings for one doctor are serialised.
 *  2. Re-validate the slot inside the transaction (READ COMMITTED ⇒ sees every committed booking).
 *  3. Insert the reservation; UNIQUE(doctorId, startsAt, slotIndex) is the final backstop if anything slips through.
 */
@Injectable()
export class BookingService {
  constructor(private prisma: PrismaService, private slots: SlotsService) {}

  async lockDoctor(tx: Prisma.TransactionClient, clinicId: string, doctorId: string) {
    await tx.$queryRaw`SELECT id FROM Doctor WHERE id = ${doctorId} AND clinicId = ${clinicId} FOR UPDATE`;
  }

  private async pickSlotIndex(tx: Prisma.TransactionClient, doctorId: string, startsAt: Date, max: number, exclude?: string) {
    const rows = await tx.appointmentSlot.findMany({ where: { doctorId, startsAt, ...(exclude ? { appointmentId: { not: exclude } } : {}) }, select: { slotIndex: true } });
    const used = new Set(rows.map((r) => r.slotIndex));
    for (let i = 0; i < max; i++) if (!used.has(i)) return i;
    throw new ConflictException({ message: 'That slot has just been booked. Please choose another time.', code: 'SLOT_UNAVAILABLE' });
  }

  private async maxPerSlot(tx: Prisma.TransactionClient, clinicId: string, doctorId: string, startsAt: Date) {
    const l = utcToLocal(startsAt);
    const hh = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
    const s = await tx.doctorSchedule.findFirst({ where: { clinicId, doctorId, dayOfWeek: l.dow, startTime: { lte: hh(l.minutes) }, endTime: { gt: hh(l.minutes) } } });
    return s?.maxPerSlot ?? 1;
  }

  /** Runs `extra` inside the same transaction (used by the public flow to create/match the patient atomically). */
  async book<T = void>(input: BookingInput, extra?: (tx: Prisma.TransactionClient) => Promise<{ patientId: string; result: T }>) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockDoctor(tx, input.clinicId, input.doctorId);
        const { slot, slotMinutes } = await this.slots.requireFree(input.clinicId, input.doctorId, input.startsAt, tx, { enforceWindow: input.enforceWindow });
        const patient = extra ? await extra(tx) : { patientId: input.patientId, result: undefined as T };
        const { appointmentSeq } = await tx.clinic.update({ where: { id: input.clinicId }, data: { appointmentSeq: { increment: 1 } }, select: { appointmentSeq: true } });
        const endsAt = new Date(input.startsAt.getTime() + slotMinutes * 60_000);
        const confirmed = input.status === 'CONFIRMED';
        const appt = await tx.appointment.create({
          data: {
            clinicId: input.clinicId, code: `APT-${String(appointmentSeq).padStart(6, '0')}`, bookingToken: newBookingToken(),
            patientId: patient.patientId, doctorId: input.doctorId, departmentId: input.departmentId ?? undefined, serviceId: input.serviceId ?? undefined,
            startsAt: slot.startsAt, endsAt, status: input.status, type: input.type ?? 'CONSULTATION', source: input.source,
            reason: input.reason ?? undefined, internalNotes: input.internalNotes ?? undefined, createdById: input.createdById ?? undefined, confirmedAt: confirmed ? new Date() : undefined,
          },
        });
        const idx = await this.pickSlotIndex(tx, input.doctorId, slot.startsAt, await this.maxPerSlot(tx, input.clinicId, input.doctorId, slot.startsAt));
        await tx.appointmentSlot.create({ data: { clinicId: input.clinicId, doctorId: input.doctorId, appointmentId: appt.id, slotIndex: idx, startsAt: slot.startsAt, endsAt } });
        return { appointment: appt, extra: patient.result };
      }, { isolationLevel: 'ReadCommitted', maxWait: 10_000, timeout: 15_000 });
    } catch (e: any) {
      if (e?.code === 'P2002') throw new ConflictException({ message: 'That slot has just been booked. Please choose another time.', code: 'SLOT_UNAVAILABLE' });
      throw e;
    }
  }

  /** Moves an appointment (and its reservation) to a new slot/doctor atomically. */
  async move(clinicId: string, appointmentId: string, doctorId: string, startsAt: Date, enforceWindow = false) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const cur = await tx.appointment.findFirst({ where: { id: appointmentId, clinicId } });
        if (!cur) return null;
        // lock both doctors in a stable order to avoid deadlocks when changing doctor
        for (const id of [...new Set([cur.doctorId, doctorId])].sort()) await this.lockDoctor(tx, clinicId, id);
        const { slot, slotMinutes } = await this.slots.requireFree(clinicId, doctorId, startsAt, tx, { excludeAppointmentId: appointmentId, enforceWindow });
        const endsAt = new Date(slot.startsAt.getTime() + slotMinutes * 60_000);
        await tx.appointmentSlot.deleteMany({ where: { appointmentId } });
        const idx = await this.pickSlotIndex(tx, doctorId, slot.startsAt, await this.maxPerSlot(tx, clinicId, doctorId, slot.startsAt));
        await tx.appointmentSlot.create({ data: { clinicId, doctorId, appointmentId, slotIndex: idx, startsAt: slot.startsAt, endsAt } });
        return tx.appointment.update({ where: { id: appointmentId }, data: { doctorId, startsAt: slot.startsAt, endsAt, needsReview: false } });
      }, { isolationLevel: 'ReadCommitted', maxWait: 10_000, timeout: 15_000 });
    } catch (e: any) {
      if (e?.code === 'P2002') throw new ConflictException({ message: 'That slot has just been booked. Please choose another time.', code: 'SLOT_UNAVAILABLE' });
      throw e;
    }
  }
}
