import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { buildOrderBy, pageMeta, skip, PaginationQueryDto } from '../common/utils/pagination';
import { endOfLocalDay, localToUtc, toMinutes } from '../common/utils/tz';
import { CreateDoctorDto, DoctorQueryDto, LeaveDto, ScheduleSessionDto, UpdateDoctorDto } from './dto/doctor.dto';

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 150) || 'doctor';

const LIST_INCLUDE = {
  departments: { select: { department: { select: { id: true, name: true } } } },
} satisfies Prisma.DoctorInclude;

@Injectable()
export class DoctorsService {
  constructor(private prisma: PrismaService) {}

  private shape<T extends { departments: { department: { id: string; name: string } }[] }>(d: T) {
    const { departments, ...rest } = d;
    return { ...rest, departments: departments.map((x) => x.department) };
  }

  /** Clinic-scoped lookup: another clinic's doctor id is indistinguishable from a missing one. */
  async findOrThrow(clinicId: string, id: string) {
    const d = await this.prisma.doctor.findFirst({ where: { id, clinicId, deletedAt: null } });
    if (!d) throw new NotFoundException('Doctor not found');
    return d;
  }

  private async assertRefs(clinicId: string, departmentIds?: string[], serviceIds?: string[]) {
    if (departmentIds?.length) {
      const n = await this.prisma.department.count({ where: { id: { in: departmentIds }, clinicId, deletedAt: null } });
      if (n !== departmentIds.length) throw new BadRequestException('One or more departments are invalid');
    }
    if (serviceIds?.length) {
      const n = await this.prisma.service.count({ where: { id: { in: serviceIds }, clinicId, deletedAt: null } });
      if (n !== serviceIds.length) throw new BadRequestException('One or more services are invalid');
    }
  }

  async list(clinicId: string, q: DoctorQueryDto) {
    const where: Prisma.DoctorWhereInput = {
      clinicId, deletedAt: null,
      ...(q.isActive ? { isActive: q.isActive === 'true' } : {}),
      ...(q.departmentId ? { departments: { some: { departmentId: q.departmentId } } } : {}),
      ...(q.search ? { OR: [{ name: { contains: q.search } }, { specialty: { contains: q.search } }, { email: { contains: q.search } }, { phone: { contains: q.search } }] } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.doctor.findMany({ where, include: LIST_INCLUDE, orderBy: buildOrderBy(q.sortBy, q.sortOrder === 'desc' && !q.sortBy ? 'asc' : q.sortOrder, ['name', 'specialty', 'experienceYears', 'consultationFee', 'createdAt', 'displayOrder'], 'name'), skip: skip(q.page, q.limit), take: q.limit }),
      this.prisma.doctor.count({ where }),
    ]);
    const now = new Date();
    const onLeave = await this.prisma.doctorLeave.findMany({
      where: { clinicId, doctorId: { in: rows.map((r) => r.id) }, startsAt: { lte: now }, endsAt: { gt: now } }, select: { doctorId: true },
    });
    const leaveSet = new Set(onLeave.map((l) => l.doctorId));
    return { items: rows.map((r) => ({ ...this.shape(r), onLeaveNow: leaveSet.has(r.id) })), meta: pageMeta(total, q.page, q.limit) };
  }

  async get(clinicId: string, id: string) {
    const d = await this.prisma.doctor.findFirst({
      where: { id, clinicId, deletedAt: null },
      include: { ...LIST_INCLUDE, services: { select: { service: { select: { id: true, name: true } } } }, user: { select: { id: true, email: true, isActive: true } } },
    });
    if (!d) throw new NotFoundException('Doctor not found');
    const { services, ...rest } = this.shape(d);
    return { ...rest, services: services.map((s) => s.service) };
  }

  private async uniqueSlug(clinicId: string, base: string, explicit: boolean) {
    let slug = base; let i = 1;
    while (await this.prisma.doctor.findUnique({ where: { clinicId_slug: { clinicId, slug } }, select: { id: true } })) {
      if (explicit) throw new ConflictException('Slug already in use');
      slug = `${base}-${++i}`;
    }
    return slug;
  }

  async create(clinicId: string, dto: CreateDoctorDto) {
    await this.assertRefs(clinicId, dto.departmentIds, dto.serviceIds);
    const slug = await this.uniqueSlug(clinicId, dto.slug ?? slugify(dto.name), !!dto.slug);
    let passwordHash: string | undefined;
    if (dto.loginEmail) {
      if (await this.prisma.user.findUnique({ where: { email: dto.loginEmail.toLowerCase() } })) throw new ConflictException('Login email already in use');
      passwordHash = await bcrypt.hash(dto.loginPassword!, 12);
    }
    const { departmentIds, serviceIds, loginEmail, loginPassword, slug: _s, ...data } = dto;
    return this.prisma.$transaction(async (tx) => {
      const user = loginEmail ? await tx.user.create({ data: { clinicId, email: loginEmail.toLowerCase(), name: dto.name, role: 'DOCTOR', passwordHash: passwordHash! } }) : null;
      const doctor = await tx.doctor.create({
        data: {
          ...data, expertise: data.expertise as Prisma.InputJsonValue | undefined, clinicId, slug, userId: user?.id,
          departments: departmentIds?.length ? { create: departmentIds.map((departmentId) => ({ departmentId })) } : undefined,
          services: serviceIds?.length ? { create: serviceIds.map((serviceId) => ({ serviceId })) } : undefined,
        },
      });
      return doctor;
    });
  }

  async update(clinicId: string, id: string, dto: UpdateDoctorDto) {
    await this.findOrThrow(clinicId, id);
    await this.assertRefs(clinicId, dto.departmentIds, dto.serviceIds);
    const { departmentIds, serviceIds, expertise, ...data } = dto;
    return this.prisma.$transaction(async (tx) => {
      if (departmentIds) {
        await tx.doctorDepartment.deleteMany({ where: { doctorId: id } });
        await tx.doctorDepartment.createMany({ data: departmentIds.map((departmentId) => ({ doctorId: id, departmentId })) });
      }
      if (serviceIds) {
        await tx.doctorService.deleteMany({ where: { doctorId: id } });
        await tx.doctorService.createMany({ data: serviceIds.map((serviceId) => ({ doctorId: id, serviceId })) });
      }
      const updated = await tx.doctor.update({ where: { id }, data: { ...data, ...(expertise ? { expertise: expertise as Prisma.InputJsonValue } : {}) } });
      if (dto.isActive === false && updated.userId) await tx.user.update({ where: { id: updated.userId }, data: { isActive: false } });
      if (dto.isActive === true && updated.userId) await tx.user.update({ where: { id: updated.userId }, data: { isActive: true } });
      return updated;
    });
  }

  /** Soft delete. Refused while future live appointments exist so nothing is silently orphaned. */
  async remove(clinicId: string, id: string) {
    const d = await this.findOrThrow(clinicId, id);
    const future = await this.prisma.appointment.count({ where: { clinicId, doctorId: id, startsAt: { gt: new Date() }, status: { in: ['PENDING', 'CONFIRMED', 'CHECKED_IN', 'IN_CONSULTATION'] } } });
    if (future > 0) throw new ConflictException({ message: `Doctor has ${future} upcoming appointment(s). Reschedule or cancel them first, or deactivate the doctor instead.`, code: 'HAS_APPOINTMENTS' });
    await this.prisma.$transaction(async (tx) => {
      await tx.doctor.update({ where: { id }, data: { deletedAt: new Date(), isActive: false, showOnWebsite: false } });
      if (d.userId) {
        await tx.user.update({ where: { id: d.userId }, data: { isActive: false } });
        await tx.refreshToken.updateMany({ where: { userId: d.userId, revokedAt: null }, data: { revokedAt: new Date() } });
      }
    });
  }

  async appointments(clinicId: string, id: string, q: PaginationQueryDto & { status?: string; scope?: string }) {
    await this.findOrThrow(clinicId, id);
    const now = new Date();
    const where: Prisma.AppointmentWhereInput = {
      clinicId, doctorId: id,
      ...(q.status ? { status: q.status as any } : {}),
      ...(q.scope === 'upcoming' ? { startsAt: { gte: now } } : q.scope === 'past' ? { startsAt: { lt: now } } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.appointment.findMany({
        where, orderBy: { startsAt: q.scope === 'upcoming' ? 'asc' : 'desc' }, skip: skip(q.page, q.limit), take: q.limit,
        select: { id: true, code: true, startsAt: true, endsAt: true, status: true, type: true, source: true, needsReview: true, patient: { select: { id: true, fullName: true, phone: true } }, department: { select: { name: true } } },
      }),
      this.prisma.appointment.count({ where }),
    ]);
    return { items, meta: pageMeta(total, q.page, q.limit) };
  }

  // ───────── schedules ─────────
  private validateSessions(sessions: ScheduleSessionDto[]) {
    for (const s of sessions) {
      if (toMinutes(s.startTime) >= toMinutes(s.endTime)) throw new BadRequestException(`Session ${s.startTime}–${s.endTime}: start must be before end`);
    }
    const byDay = new Map<number, ScheduleSessionDto[]>();
    sessions.forEach((s) => byDay.set(s.dayOfWeek, [...(byDay.get(s.dayOfWeek) ?? []), s]));
    for (const list of byDay.values()) {
      const sorted = [...list].sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime));
      for (let i = 1; i < sorted.length; i++) {
        if (toMinutes(sorted[i].startTime) < toMinutes(sorted[i - 1].endTime)) throw new BadRequestException('Working sessions on the same day must not overlap');
      }
    }
  }

  getSchedules(clinicId: string, doctorId: string) {
    return this.findOrThrow(clinicId, doctorId).then(() => this.prisma.doctorSchedule.findMany({
      where: { clinicId, doctorId, isActive: true }, orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
      select: { id: true, dayOfWeek: true, startTime: true, endTime: true, maxPerSlot: true },
    }));
  }

  /** Replaces the whole weekly schedule atomically. Existing bookings are never touched. */
  async setSchedules(clinicId: string, doctorId: string, sessions: ScheduleSessionDto[]) {
    await this.findOrThrow(clinicId, doctorId);
    this.validateSessions(sessions);
    await this.prisma.$transaction([
      this.prisma.doctorSchedule.deleteMany({ where: { clinicId, doctorId } }),
      this.prisma.doctorSchedule.createMany({ data: sessions.map((s) => ({ clinicId, doctorId, dayOfWeek: s.dayOfWeek, startTime: s.startTime, endTime: s.endTime, maxPerSlot: s.maxPerSlot ?? 1 })) }),
    ]);
    return this.getSchedules(clinicId, doctorId);
  }

  async addSchedules(clinicId: string, doctorId: string, sessions: ScheduleSessionDto[]) {
    const existing = await this.getSchedules(clinicId, doctorId);
    this.validateSessions([...existing.map((e) => ({ ...e, maxPerSlot: e.maxPerSlot })), ...sessions]);
    await this.prisma.doctorSchedule.createMany({ data: sessions.map((s) => ({ clinicId, doctorId, dayOfWeek: s.dayOfWeek, startTime: s.startTime, endTime: s.endTime, maxPerSlot: s.maxPerSlot ?? 1 })) });
    return this.getSchedules(clinicId, doctorId);
  }

  // ───────── leaves ─────────
  private leaveRange(dto: LeaveDto) {
    if (dto.endDate < dto.startDate) throw new BadRequestException('End date must not be before start date');
    if (dto.fullDay) return { startsAt: localToUtc(dto.startDate), endsAt: endOfLocalDay(dto.endDate) };
    if (!dto.startTime || !dto.endTime) throw new BadRequestException('Partial-day leave needs start and end times');
    const startsAt = localToUtc(dto.startDate, dto.startTime); const endsAt = localToUtc(dto.endDate, dto.endTime);
    if (endsAt <= startsAt) throw new BadRequestException('Leave must end after it starts');
    return { startsAt, endsAt };
  }

  async getLeaves(clinicId: string, doctorId: string) {
    await this.findOrThrow(clinicId, doctorId);
    return this.prisma.doctorLeave.findMany({ where: { clinicId, doctorId }, orderBy: { startsAt: 'desc' } });
  }

  /**
   * Flags live appointments overlapping any leave of this doctor (never cancels or moves them) and
   * un-flags ones that no longer overlap. Returns how many are currently flagged.
   */
  async recomputeReviewFlags(clinicId: string, doctorId: string) {
    const leaves = await this.prisma.doctorLeave.findMany({ where: { clinicId, doctorId, endsAt: { gt: new Date() } } });
    const live = await this.prisma.appointment.findMany({
      where: { clinicId, doctorId, status: { in: ['PENDING', 'CONFIRMED'] }, endsAt: { gt: new Date() } },
      select: { id: true, startsAt: true, endsAt: true, needsReview: true },
    });
    const shouldFlag = (a: { startsAt: Date; endsAt: Date }) => leaves.some((l) => a.startsAt < l.endsAt && a.endsAt > l.startsAt);
    const flag = live.filter((a) => shouldFlag(a) && !a.needsReview).map((a) => a.id);
    const unflag = live.filter((a) => !shouldFlag(a) && a.needsReview).map((a) => a.id);
    if (flag.length) await this.prisma.appointment.updateMany({ where: { id: { in: flag }, clinicId }, data: { needsReview: true } });
    if (unflag.length) await this.prisma.appointment.updateMany({ where: { id: { in: unflag }, clinicId }, data: { needsReview: false } });
    return live.filter(shouldFlag).length;
  }

  async addLeave(clinicId: string, doctorId: string, dto: LeaveDto) {
    await this.findOrThrow(clinicId, doctorId);
    const range = this.leaveRange(dto);
    const leave = await this.prisma.doctorLeave.create({ data: { clinicId, doctorId, ...range, fullDay: dto.fullDay, reason: dto.reason } });
    return { leave, affectedAppointments: await this.recomputeReviewFlags(clinicId, doctorId) };
  }

  async updateLeave(clinicId: string, doctorId: string, leaveId: string, dto: LeaveDto) {
    const existing = await this.prisma.doctorLeave.findFirst({ where: { id: leaveId, clinicId, doctorId } });
    if (!existing) throw new NotFoundException('Leave not found');
    const range = this.leaveRange(dto);
    const leave = await this.prisma.doctorLeave.update({ where: { id: leaveId }, data: { ...range, fullDay: dto.fullDay, reason: dto.reason } });
    return { leave, affectedAppointments: await this.recomputeReviewFlags(clinicId, doctorId) };
  }

  async removeLeave(clinicId: string, doctorId: string, leaveId: string) {
    const r = await this.prisma.doctorLeave.deleteMany({ where: { id: leaveId, clinicId, doctorId } });
    if (!r.count) throw new NotFoundException('Leave not found');
    await this.recomputeReviewFlags(clinicId, doctorId);
  }
}
