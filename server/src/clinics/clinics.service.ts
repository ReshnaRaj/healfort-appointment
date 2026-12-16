import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../database/prisma.service';
import { CreateClinicDto, UpdateClinicDto } from './dto/clinic.dto';

@Injectable()
export class ClinicsService {
  constructor(private prisma: PrismaService) {}

  list() {
    return this.prisma.clinic.findMany({ where: { deletedAt: null }, orderBy: { createdAt: 'desc' }, include: { _count: { select: { users: true, doctors: true, patients: true } } } });
  }

  async get(id: string) {
    const c = await this.prisma.clinic.findFirst({ where: { id, deletedAt: null } });
    if (!c) throw new NotFoundException('Clinic not found');
    return c;
  }

  /** Creates the clinic, its default settings and its first Clinic Admin atomically. */
  async create(dto: CreateClinicDto) {
    if (await this.prisma.clinic.findUnique({ where: { slug: dto.slug } })) throw new ConflictException('Clinic slug already in use');
    const email = dto.adminEmail.toLowerCase();
    if (await this.prisma.user.findUnique({ where: { email } })) throw new ConflictException('Admin email already in use');
    const passwordHash = await bcrypt.hash(dto.adminPassword, 12);
    return this.prisma.$transaction(async (tx) => {
      const clinic = await tx.clinic.create({ data: { name: dto.name, slug: dto.slug } });
      await tx.clinicSetting.create({ data: { clinicId: clinic.id, clinicName: dto.name } });
      await tx.user.create({ data: { clinicId: clinic.id, email, name: dto.adminName, passwordHash, role: 'CLINIC_ADMIN' } });
      return clinic;
    });
  }

  async update(id: string, dto: UpdateClinicDto) {
    await this.get(id);
    return this.prisma.clinic.update({ where: { id }, data: dto });
  }
}
