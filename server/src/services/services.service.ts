import { ConflictException, Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { slugify, uniqueSlug } from '../common/utils/content';
import { pageMeta, skip } from '../common/utils/pagination';
import { CreateServiceDto, ServiceQueryDto, UpdateServiceDto } from './dto/service.dto';

const LIVE = ['PENDING', 'CONFIRMED', 'CHECKED_IN', 'IN_CONSULTATION'] as const;
const INCLUDE = { department: { select: { id: true, name: true } } } as const;

@Injectable()
export class ServicesService {
  constructor(private prisma: PrismaService) {}

  async list(clinicId: string, q: ServiceQueryDto) {
    const where: Prisma.ServiceWhereInput = {
      clinicId, deletedAt: null,
      ...(q.all ? {} : { isActive: true }),
      ...(q.departmentId ? { departmentId: q.departmentId } : {}), ...(q.status ? { status: q.status } : {}),
      ...(q.search ? { OR: [{ name: { contains: q.search } }, { slug: { contains: q.search } }] } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.service.findMany({ where, orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }], skip: skip(q.page, q.limit), take: q.limit, include: INCLUDE }),
      this.prisma.service.count({ where }),
    ]);
    return { items, meta: pageMeta(total, q.page, q.limit) };
  }

  private async find(clinicId: string, id: string) {
    const s = await this.prisma.service.findFirst({ where: { id, clinicId, deletedAt: null }, include: INCLUDE });
    if (!s) throw new NotFoundException('Service not found');
    return s;
  }
  get(clinicId: string, id: string) { return this.find(clinicId, id); }

  private async assertDepartment(clinicId: string, departmentId?: string | null) {
    if (!departmentId) return;
    const d = await this.prisma.department.findFirst({ where: { id: departmentId, clinicId, deletedAt: null }, select: { id: true } });
    if (!d) throw new BadRequestException('Department not found in this clinic');
  }
  private slugFree = (clinicId: string, ignoreId?: string) => async (slug: string) =>
    !!(await this.prisma.service.findFirst({ where: { clinicId, slug, ...(ignoreId ? { id: { not: ignoreId } } : {}) }, select: { id: true } }));

  async create(clinicId: string, dto: CreateServiceDto) {
    await this.assertDepartment(clinicId, dto.departmentId);
    const slug = await uniqueSlug(this.slugFree(clinicId), dto.slug ?? slugify(dto.name, 'service'), !!dto.slug);
    const { slug: _s, ...data } = dto;
    return this.prisma.service.create({ data: { ...data, clinicId, slug }, include: INCLUDE });
  }

  async update(clinicId: string, id: string, dto: UpdateServiceDto) {
    await this.find(clinicId, id);
    await this.assertDepartment(clinicId, dto.departmentId);
    const { slug, departmentId, ...data } = dto;
    if (slug) await uniqueSlug(this.slugFree(clinicId, id), slug, true);
    return this.prisma.service.update({ where: { id }, data: { ...data, ...(slug ? { slug } : {}), ...(departmentId !== undefined ? { departmentId: departmentId || null } : {}) }, include: INCLUDE });
  }

  async remove(clinicId: string, id: string) {
    await this.find(clinicId, id);
    const future = await this.prisma.appointment.count({ where: { clinicId, serviceId: id, startsAt: { gt: new Date() }, status: { in: [...LIVE] } } });
    if (future > 0) throw new ConflictException({ message: `Service has ${future} upcoming appointment(s). Deactivate it instead.`, code: 'HAS_APPOINTMENTS' });
    await this.prisma.$transaction([
      this.prisma.doctorService.deleteMany({ where: { serviceId: id } }),
      this.prisma.service.update({ where: { id }, data: { deletedAt: new Date(), isActive: false, status: 'DRAFT' } }),
    ]);
  }
}
