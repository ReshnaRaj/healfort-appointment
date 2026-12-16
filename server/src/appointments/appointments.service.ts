import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { AppointmentStatus } from '../generated/prisma/enums';
import { PrismaService } from '../database/prisma.service';
import { AuthUser } from '../common/interfaces';
import { pageMeta, skip } from '../common/utils/pagination';
import { endOfLocalDay, startOfLocalDay } from '../common/utils/tz';
import { fmtIst } from '../common/utils/csv';
import { BookingService } from './booking.service';
import { SlotsService } from './slots.service';
import { AppointmentQueryDto, CalendarQueryDto, CreateAppointmentDto, PaymentDto, RescheduleDto, StatusDto, UpdateAppointmentDto } from './dto/appointment.dto';

const LIST_SELECT = {
  id: true, code: true, startsAt: true, endsAt: true, status: true, type: true, source: true, reason: true, needsReview: true, createdAt: true,
  patient: { select: { id: true, fullName: true, phone: true, patientCode: true } },
  doctor: { select: { id: true, name: true, specialty: true } },
  department: { select: { id: true, name: true } },
  service: { select: { id: true, name: true } },
} satisfies Prisma.AppointmentSelect;

/** Allowed status transitions (state machine). Terminal states have no exits. */
export const TRANSITIONS: Record<AppointmentStatus, AppointmentStatus[]> = {
  PENDING: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['CHECKED_IN', 'CANCELLED', 'NO_SHOW'],
  CHECKED_IN: ['IN_CONSULTATION', 'CANCELLED', 'NO_SHOW'],
  IN_CONSULTATION: ['COMPLETED'],
  COMPLETED: [], CANCELLED: [], NO_SHOW: [],
};
const DOCTOR_TARGETS: AppointmentStatus[] = ['IN_CONSULTATION', 'COMPLETED'];
const RELEASES_SLOT: AppointmentStatus[] = ['CANCELLED', 'NO_SHOW'];

@Injectable()
export class AppointmentsService {
  constructor(private prisma: PrismaService, private booking: BookingService, private slots: SlotsService) {}

  /** Doctors only ever see their own appointments. */
  private scope(u: AuthUser): Prisma.AppointmentWhereInput {
    if (u.role !== 'DOCTOR') return {};
    return { doctorId: u.doctorId ?? '__none__' };
  }

  private buildWhere(u: AuthUser, clinicId: string, q: Partial<AppointmentQueryDto>): Prisma.AppointmentWhereInput {
    const digits = q.patientPhone?.replace(/\D/g, '');
    const search = q.search?.trim();
    return {
      AND: [
        { clinicId }, this.scope(u),
        q.dateFrom || q.dateTo ? { startsAt: { ...(q.dateFrom ? { gte: startOfLocalDay(q.dateFrom) } : {}), ...(q.dateTo ? { lt: endOfLocalDay(q.dateTo) } : {}) } } : {},
        q.doctorId ? { doctorId: q.doctorId } : {}, q.departmentId ? { departmentId: q.departmentId } : {}, q.patientId ? { patientId: q.patientId } : {},
        q.status ? { status: q.status } : {}, q.source ? { source: q.source } : {}, q.needsReview ? { needsReview: true } : {},
        q.patientName ? { patient: { fullName: { contains: q.patientName } } } : {},
        digits ? { patient: { phoneNormalized: { contains: digits } } } : {},
        search ? { OR: [{ code: { contains: search } }, { patient: { fullName: { contains: search } } }, { patient: { phoneNormalized: { contains: search.replace(/\D/g, '') || '\u0000' } } }, { doctor: { name: { contains: search } } }] } : {},
      ],
    };
  }

  private orderBy(q: Partial<AppointmentQueryDto>): Prisma.AppointmentOrderByWithRelationInput {
    const dir = q.sortOrder ?? 'desc';
    switch (q.sortBy) {
      case 'patientName': return { patient: { fullName: dir } };
      case 'doctorName': return { doctor: { name: dir } };
      case 'status': return { status: dir };
      case 'createdAt': return { createdAt: dir };
      case 'code': return { code: dir };
      default: return { startsAt: q.sortBy === 'startsAt' ? dir : 'desc' };
    }
  }

  async list(u: AuthUser, clinicId: string, q: AppointmentQueryDto) {
    const where = this.buildWhere(u, clinicId, q);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.appointment.findMany({ where, select: LIST_SELECT, orderBy: this.orderBy(q), skip: skip(q.page, q.limit), take: q.limit }),
      this.prisma.appointment.count({ where }),
    ]);
    return { items, meta: pageMeta(total, q.page, q.limit) };
  }

  async get(u: AuthUser, clinicId: string, id: string) {
    const a = await this.prisma.appointment.findFirst({
      where: { id, clinicId, ...this.scope(u) },
      select: {
        ...LIST_SELECT, internalNotes: true, cancelReason: true, confirmedAt: true, checkedInAt: true, completedAt: true, cancelledAt: true, updatedAt: true,
        patient: { select: { id: true, fullName: true, phone: true, patientCode: true, email: true, dateOfBirth: true, gender: true } },
        createdBy: { select: { id: true, name: true } },
        payments: { select: { id: true, amount: true, method: true, status: true, reference: true, paidAt: true }, orderBy: { createdAt: 'desc' } },
      },
    });
    if (!a) throw new NotFoundException('Appointment not found');
    return a;
  }

  private async refs(clinicId: string, departmentId?: string, serviceId?: string) {
    if (departmentId && !(await this.prisma.department.count({ where: { id: departmentId, clinicId, deletedAt: null } }))) throw new BadRequestException('Invalid department');
    if (serviceId && !(await this.prisma.service.count({ where: { id: serviceId, clinicId, deletedAt: null } }))) throw new BadRequestException('Invalid service');
  }

  async create(u: AuthUser, clinicId: string, dto: CreateAppointmentDto) {
    const [patient, doctor] = await Promise.all([
      this.prisma.patient.findFirst({ where: { id: dto.patientId, clinicId, deletedAt: null, isActive: true }, select: { id: true } }),
      this.prisma.doctor.findFirst({ where: { id: dto.doctorId, clinicId, deletedAt: null }, select: { id: true } }),
    ]);
    if (!patient) throw new BadRequestException('Patient not found or inactive');
    if (!doctor) throw new BadRequestException('Doctor not found');
    await this.refs(clinicId, dto.departmentId, dto.serviceId);
    const { appointment } = await this.booking.book({
      clinicId, patientId: dto.patientId, doctorId: dto.doctorId, startsAt: new Date(dto.startsAt), departmentId: dto.departmentId, serviceId: dto.serviceId,
      type: dto.type, source: dto.source ?? 'ADMIN', status: dto.status ?? 'CONFIRMED', reason: dto.reason, internalNotes: dto.internalNotes, createdById: u.userId,
    });
    return this.get(u, clinicId, appointment.id);
  }

  async update(u: AuthUser, clinicId: string, id: string, dto: UpdateAppointmentDto) {
    await this.get(u, clinicId, id);
    await this.refs(clinicId, dto.departmentId, dto.serviceId);
    await this.prisma.appointment.update({ where: { id }, data: dto });
    return this.get(u, clinicId, id);
  }

  async setStatus(u: AuthUser, clinicId: string, id: string, dto: StatusDto) {
    const cur = await this.get(u, clinicId, id);
    if (cur.status === dto.status) return cur;
    if (u.role === 'DOCTOR' && !DOCTOR_TARGETS.includes(dto.status)) throw new ForbiddenException('Doctors can only start or complete consultations');
    if (!TRANSITIONS[cur.status].includes(dto.status)) throw new BadRequestException({ message: `Cannot change status from ${cur.status} to ${dto.status}`, code: 'INVALID_TRANSITION' });
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      // conditional update: concurrent status changes cannot both win
      const r = await tx.appointment.updateMany({
        where: { id, clinicId, status: cur.status },
        data: {
          status: dto.status,
          ...(dto.status === 'CONFIRMED' ? { confirmedAt: now } : {}), ...(dto.status === 'CHECKED_IN' ? { checkedInAt: now } : {}),
          ...(dto.status === 'COMPLETED' ? { completedAt: now } : {}),
          ...(dto.status === 'CANCELLED' ? { cancelledAt: now, cancelReason: dto.cancelReason ?? null, needsReview: false } : {}),
          ...(RELEASES_SLOT.includes(dto.status) ? { needsReview: false } : {}),
        },
      });
      if (r.count === 0) throw new ConflictException('Appointment status changed by someone else, please refresh');
      if (RELEASES_SLOT.includes(dto.status)) await tx.appointmentSlot.deleteMany({ where: { appointmentId: id } });
    });
    return this.get(u, clinicId, id);
  }

  async reschedule(u: AuthUser, clinicId: string, id: string, dto: RescheduleDto) {
    const cur = await this.get(u, clinicId, id);
    if (!['PENDING', 'CONFIRMED'].includes(cur.status)) throw new BadRequestException('Only pending or confirmed appointments can be rescheduled');
    const doctorId = dto.doctorId ?? cur.doctor.id;
    const moved = await this.booking.move(clinicId, id, doctorId, new Date(dto.startsAt));
    if (!moved) throw new NotFoundException('Appointment not found');
    return this.get(u, clinicId, id);
  }

  async remove(clinicId: string, id: string) {
    const a = await this.prisma.appointment.findFirst({ where: { id, clinicId }, include: { _count: { select: { payments: true } }, visit: { select: { id: true } } } });
    if (!a) throw new NotFoundException('Appointment not found');
    if (a._count.payments > 0 || a.visit) throw new ConflictException({ message: 'This appointment has payments or a visit record. Cancel it instead of deleting.', code: 'HAS_RECORDS' });
    await this.prisma.appointment.delete({ where: { id } }); // slot reservation cascades
    return { code: a.code };
  }

  // ───── calendar ─────
  async calendar(u: AuthUser, clinicId: string, q: CalendarQueryDto) {
    if (q.to < q.from || (Date.parse(q.to) - Date.parse(q.from)) / 86_400_000 > 45) throw new BadRequestException('Range must be between 0 and 45 days');
    const from = startOfLocalDay(q.from); const to = endOfLocalDay(q.to);
    const doctorFilter = u.role === 'DOCTOR' ? (u.doctorId ?? '__none__') : q.doctorId;
    const [appointments, doctors, leaves] = await Promise.all([
      this.prisma.appointment.findMany({
        where: { clinicId, startsAt: { gte: from, lt: to }, status: { notIn: ['CANCELLED'] }, ...(doctorFilter ? { doctorId: doctorFilter } : {}) },
        select: { id: true, code: true, startsAt: true, endsAt: true, status: true, needsReview: true, patient: { select: { fullName: true } }, doctor: { select: { id: true, name: true } } },
        orderBy: { startsAt: 'asc' }, take: 2000,
      }),
      this.prisma.doctor.findMany({
        where: { clinicId, deletedAt: null, isActive: true, ...(doctorFilter ? { id: doctorFilter } : {}) },
        select: { id: true, name: true, slotDurationMinutes: true, schedules: { where: { isActive: true }, select: { dayOfWeek: true, startTime: true, endTime: true } } }, orderBy: { name: 'asc' },
      }),
      this.prisma.doctorLeave.findMany({ where: { clinicId, startsAt: { lt: to }, endsAt: { gt: from }, ...(doctorFilter ? { doctorId: doctorFilter } : {}) }, select: { doctorId: true, startsAt: true, endsAt: true, fullDay: true } }),
    ]);
    return { appointments, doctors, leaves };
  }

  // ───── CSV ─────
  async exportCsv(u: AuthUser, clinicId: string, q: AppointmentQueryDto) {
    const rows = await this.prisma.appointment.findMany({
      where: this.buildWhere(u, clinicId, q), orderBy: this.orderBy(q), take: 10_000,
      select: { ...LIST_SELECT, patient: { select: { fullName: true, phone: true } } },
    });
    return rows.map((r) => [r.code, r.patient.fullName, r.patient.phone, r.doctor.name, r.department?.name ?? '', fmtIst(r.startsAt, 'date'), fmtIst(r.startsAt, 'time'), r.type, r.source, r.status, fmtIst(r.createdAt, 'datetime')]);
  }

  // ───── payments (revenue is computed only from these) ─────
  async addPayment(u: AuthUser, clinicId: string, id: string, dto: PaymentDto) {
    const a = await this.get(u, clinicId, id);
    if (a.status === 'CANCELLED') throw new BadRequestException('Cannot record a payment for a cancelled appointment');
    return this.prisma.payment.create({
      data: { clinicId, appointmentId: id, patientId: a.patient.id, amount: dto.amount, method: dto.method ?? 'CASH', status: 'PAID', reference: dto.reference, paidAt: new Date(), recordedById: u.userId },
      select: { id: true, amount: true, method: true, status: true, reference: true, paidAt: true },
    });
  }

  async refundPayment(u: AuthUser, clinicId: string, id: string, paymentId: string) {
    await this.get(u, clinicId, id);
    const r = await this.prisma.payment.updateMany({ where: { id: paymentId, clinicId, appointmentId: id, status: 'PAID' }, data: { status: 'REFUNDED' } });
    if (!r.count) throw new NotFoundException('Paid payment not found');
  }

  slotsFor(clinicId: string, doctorId: string, date: string, excludeAppointmentId?: string) {
    return this.slots.forDate(clinicId, doctorId, date, { excludeAppointmentId }).then((r) => ({ ...r, slots: r.slots.map((s) => ({ startsAt: s.startsAt, time: s.time, available: s.available, remaining: s.remaining, reason: s.reason })) }));
  }
}
