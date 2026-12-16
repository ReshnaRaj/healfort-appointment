import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { AuthUser } from '../common/interfaces';
import { normalizePhone } from '../common/utils/phone';
import { buildOrderBy, pageMeta, skip, PaginationQueryDto } from '../common/utils/pagination';
import { CreateNoteDto, CreatePatientDto, CreateVisitDto, PatientQueryDto, UpdateMedicalDto, UpdatePatientDto } from './dto/patient.dto';

const BASIC_SELECT = {
  id: true, patientCode: true, fullName: true, phone: true, email: true, dateOfBirth: true, gender: true, address: true,
  emergencyContactName: true, emergencyContactPhone: true, isActive: true, createdAt: true, updatedAt: true,
} satisfies Prisma.PatientSelect;
const MEDICAL_SELECT = { medicalHistory: true, allergies: true } satisfies Prisma.PatientSelect;

@Injectable()
export class PatientsService {
  constructor(private prisma: PrismaService) {}

  private canMedical(u: AuthUser) { return u.permissions.includes('patients:medical'); }

  /** Doctors only see patients they have an appointment or visit with ("permitted" records). */
  private scope(u: AuthUser): Prisma.PatientWhereInput {
    return u.role === 'DOCTOR' && u.doctorId
      ? { OR: [{ appointments: { some: { doctorId: u.doctorId } } }, { visits: { some: { doctorId: u.doctorId } } }] }
      : u.role === 'DOCTOR' ? { id: '__none__' } : {};
  }

  private async find(u: AuthUser, clinicId: string, id: string, withMedical = false) {
    const p = await this.prisma.patient.findFirst({
      where: { id, clinicId, deletedAt: null, ...this.scope(u) },
      select: { ...BASIC_SELECT, ...(withMedical ? MEDICAL_SELECT : {}) },
    });
    if (!p) throw new NotFoundException('Patient not found');
    return p;
  }

  async list(u: AuthUser, clinicId: string, q: PatientQueryDto) {
    const digits = q.search ? q.search.replace(/\D/g, '') : '';
    const where: Prisma.PatientWhereInput = {
      AND: [
        { clinicId, deletedAt: null },
        this.scope(u),
        q.gender ? { gender: q.gender } : {},
        q.isActive ? { isActive: q.isActive === 'true' } : {},
        q.registeredFrom || q.registeredTo ? { createdAt: { ...(q.registeredFrom ? { gte: new Date(q.registeredFrom) } : {}), ...(q.registeredTo ? { lte: new Date(q.registeredTo) } : {}) } } : {},
        q.search ? { OR: [
          { fullName: { contains: q.search } }, { patientCode: { contains: q.search } }, { email: { contains: q.search } },
          ...(digits.length >= 3 ? [{ phoneNormalized: { contains: digits } }] : []),
        ] } : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.patient.findMany({ where, select: BASIC_SELECT, orderBy: buildOrderBy(q.sortBy, q.sortOrder, ['fullName', 'createdAt', 'patientCode', 'dateOfBirth']), skip: skip(q.page, q.limit), take: q.limit }),
      this.prisma.patient.count({ where }),
    ]);
    const ids = rows.map((r) => r.id);
    const [counts, last] = await Promise.all([
      this.prisma.appointment.groupBy({ by: ['patientId'], where: { clinicId, patientId: { in: ids } }, _count: { _all: true } }),
      this.prisma.appointment.groupBy({ by: ['patientId'], where: { clinicId, patientId: { in: ids }, status: 'COMPLETED' }, _max: { startsAt: true } }),
    ]);
    const cMap = new Map(counts.map((c) => [c.patientId, c._count._all]));
    const lMap = new Map(last.map((c) => [c.patientId, c._max.startsAt]));
    return { items: rows.map((r) => ({ ...r, totalAppointments: cMap.get(r.id) ?? 0, lastVisit: lMap.get(r.id) ?? null })), meta: pageMeta(total, q.page, q.limit) };
  }

  /** Returns the record plus a flag telling the controller whether sensitive fields were disclosed (for audit). */
  async get(u: AuthUser, clinicId: string, id: string) {
    const withMedical = this.canMedical(u);
    const p = await this.find(u, clinicId, id, withMedical);
    return { patient: { ...p, medicalAccess: withMedical }, disclosedMedical: withMedical };
  }

  /** PAT-000001 style codes from an atomic per-clinic counter (row-locked increment inside the transaction). */
  private createWithCode(clinicId: string, data: Omit<Prisma.PatientUncheckedCreateInput, 'clinicId' | 'patientCode'>) {
    return this.prisma.$transaction(async (tx) => {
      const { patientSeq } = await tx.clinic.update({ where: { id: clinicId }, data: { patientSeq: { increment: 1 } }, select: { patientSeq: true } });
      return tx.patient.create({ data: { ...data, clinicId, patientCode: `PAT-${String(patientSeq).padStart(6, '0')}` }, select: BASIC_SELECT });
    });
  }

  async create(u: AuthUser, clinicId: string, dto: CreatePatientDto) {
    if ((dto.medicalHistory || dto.allergies) && !this.canMedical(u)) throw new ForbiddenException('You cannot record medical details');
    const phoneNormalized = normalizePhone(dto.phone);
    if (phoneNormalized.length < 10) throw new BadRequestException('Phone number must contain at least 10 digits');
    if (!dto.allowDuplicate) {
      const dup = await this.prisma.patient.findFirst({ where: { clinicId, deletedAt: null, phoneNormalized, fullName: { equals: dto.fullName.trim() } }, select: { id: true, patientCode: true } });
      if (dup) throw new ConflictException({ message: `A patient named ${dto.fullName} with this phone already exists (${dup.patientCode})`, code: 'DUPLICATE_PATIENT', existingId: dup.id });
    }
    const { allowDuplicate, dateOfBirth, ...rest } = dto;
    return this.createWithCode(clinicId, { ...rest, fullName: dto.fullName.trim(), phoneNormalized, dateOfBirth: dateOfBirth ? new Date(`${dateOfBirth}T00:00:00.000Z`) : undefined });
  }

  async update(u: AuthUser, clinicId: string, id: string, dto: UpdatePatientDto) {
    await this.find(u, clinicId, id);
    const { dateOfBirth, phone, ...rest } = dto;
    return this.prisma.patient.update({
      where: { id },
      data: { ...rest, ...(phone ? { phone, phoneNormalized: normalizePhone(phone) } : {}), ...(dateOfBirth ? { dateOfBirth: new Date(`${dateOfBirth}T00:00:00.000Z`) } : {}) },
      select: BASIC_SELECT,
    });
  }

  async updateMedical(u: AuthUser, clinicId: string, id: string, dto: UpdateMedicalDto) {
    await this.find(u, clinicId, id);
    return this.prisma.patient.update({ where: { id }, data: dto, select: { id: true, ...MEDICAL_SELECT } });
  }

  /** Records are deactivated (kept for history), never hard-deleted. */
  async deactivate(u: AuthUser, clinicId: string, id: string) {
    await this.find(u, clinicId, id);
    await this.prisma.patient.update({ where: { id }, data: { isActive: false } });
  }

  async appointments(u: AuthUser, clinicId: string, id: string, q: PaginationQueryDto) {
    await this.find(u, clinicId, id);
    const where: Prisma.AppointmentWhereInput = { clinicId, patientId: id, ...(u.role === 'DOCTOR' && u.doctorId ? { doctorId: u.doctorId } : {}) };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.appointment.findMany({ where, orderBy: { startsAt: 'desc' }, skip: skip(q.page, q.limit), take: q.limit,
        select: { id: true, code: true, startsAt: true, endsAt: true, status: true, type: true, source: true, doctor: { select: { id: true, name: true } }, department: { select: { name: true } } } }),
      this.prisma.appointment.count({ where }),
    ]);
    return { items, meta: pageMeta(total, q.page, q.limit) };
  }

  async visits(u: AuthUser, clinicId: string, id: string, q: PaginationQueryDto) {
    await this.find(u, clinicId, id);
    const showNotes = this.canMedical(u);
    const where: Prisma.VisitWhereInput = { clinicId, patientId: id, ...(u.role === 'DOCTOR' && u.doctorId ? { doctorId: u.doctorId } : {}) };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.visit.findMany({ where, orderBy: { visitDate: 'desc' }, skip: skip(q.page, q.limit), take: q.limit,
        select: { id: true, visitDate: true, followUpDate: true, consultationNotes: showNotes, diagnosis: showNotes, doctor: { select: { id: true, name: true, departments: { select: { department: { select: { name: true } } } } } } } }),
      this.prisma.visit.count({ where }),
    ]);
    const items = rows.map((v) => ({ ...v, doctor: { id: v.doctor.id, name: v.doctor.name }, department: v.doctor.departments[0]?.department.name ?? null }));
    return { items, meta: pageMeta(total, q.page, q.limit), disclosedMedical: showNotes };
  }

  async addVisit(u: AuthUser, clinicId: string, id: string, dto: CreateVisitDto) {
    await this.find(u, clinicId, id);
    if (u.role === 'DOCTOR' && u.doctorId && dto.doctorId !== u.doctorId) throw new ForbiddenException('Doctors can only add visits for themselves');
    const doctor = await this.prisma.doctor.findFirst({ where: { id: dto.doctorId, clinicId, deletedAt: null }, select: { id: true } });
    if (!doctor) throw new BadRequestException('Invalid doctor');
    if (dto.appointmentId) {
      const a = await this.prisma.appointment.findFirst({ where: { id: dto.appointmentId, clinicId, patientId: id, doctorId: dto.doctorId }, select: { id: true } });
      if (!a) throw new BadRequestException('Appointment does not match this patient and doctor');
    }
    return this.prisma.visit.create({
      data: {
        clinicId, patientId: id, doctorId: dto.doctorId, appointmentId: dto.appointmentId, visitDate: dto.visitDate ? new Date(dto.visitDate) : new Date(),
        consultationNotes: dto.consultationNotes, diagnosis: dto.diagnosis, followUpDate: dto.followUpDate ? new Date(`${dto.followUpDate}T00:00:00.000Z`) : undefined,
      },
      select: { id: true, visitDate: true, followUpDate: true },
    });
  }

  async notes(u: AuthUser, clinicId: string, id: string) {
    await this.find(u, clinicId, id);
    return this.prisma.patientNote.findMany({ where: { clinicId, patientId: id }, orderBy: { createdAt: 'desc' }, take: 100, select: { id: true, content: true, createdAt: true, updatedAt: true, author: { select: { id: true, name: true } } } });
  }

  async addNote(u: AuthUser, clinicId: string, id: string, dto: CreateNoteDto) {
    await this.find(u, clinicId, id);
    return this.prisma.patientNote.create({ data: { clinicId, patientId: id, authorId: u.userId, content: dto.content.trim() }, select: { id: true, content: true, createdAt: true, author: { select: { id: true, name: true } } } });
  }
}
