import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { slugify, uniqueSlug } from '../common/utils/content';
import { pageMeta, skip } from '../common/utils/pagination';
import { CreateDepartmentDto, DepartmentQueryDto, UpdateDepartmentDto } from './dto/department.dto';

const LIVE = ['PENDING', 'CONFIRMED', 'CHECKED_IN', 'IN_CONSULTATION'] as const;

@Injectable()
export class DepartmentsService {
  constructor(private prisma: PrismaService) {}

  /** Light list for forms (active only), or the full management list with counts when `all=true`. */
  async list(clinicId: string, q?: DepartmentQueryDto) {
    if (!q?.all) {
      return this.prisma.department.findMany({ where: { clinicId, deletedAt: null, isActive: true }, select: { id: true, slug: true, name: true }, orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }] });
    }
    const where: Prisma.DepartmentWhereInput = { clinicId, deletedAt: null, ...(q.status ? { status: q.status } : {}), ...(q.search ? { OR: [{ name: { contains: q.search } }, { slug: { contains: q.search } }] } : {}) };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.department.findMany({ where, orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }], skip: skip(q.page, q.limit), take: q.limit, include: { _count: { select: { doctors: true, services: true } } } }),
      this.prisma.department.count({ where }),
    ]);
    return { items, meta: pageMeta(total, q.page, q.limit) };
  }

  private async find(clinicId: string, id: string) {
    const d = await this.prisma.department.findFirst({ where: { id, clinicId, deletedAt: null }, include: { _count: { select: { doctors: true, services: true } } } });
    if (!d) throw new NotFoundException('Department not found');
    return d;
  }
  get(clinicId: string, id: string) { return this.find(clinicId, id); }

  private slugFree = (clinicId: string, ignoreId?: string) => async (slug: string) =>
    !!(await this.prisma.department.findFirst({ where: { clinicId, slug, ...(ignoreId ? { id: { not: ignoreId } } : {}) }, select: { id: true } }));

  async create(clinicId: string, dto: CreateDepartmentDto) {
    const slug = await uniqueSlug(this.slugFree(clinicId), dto.slug ?? slugify(dto.name, 'department'), !!dto.slug);
    const { slug: _s, ...data } = dto;
    return this.prisma.department.create({ data: { ...data, clinicId, slug } });
  }

  async update(clinicId: string, id: string, dto: UpdateDepartmentDto) {
    await this.find(clinicId, id);
    const { slug, ...data } = dto;
    if (slug) await uniqueSlug(this.slugFree(clinicId, id), slug, true);
    return this.prisma.department.update({ where: { id }, data: { ...data, ...(slug ? { slug } : {}) } });
  }

  /** Soft delete; refused while live future appointments reference it. Services are detached, not deleted. */
  async remove(clinicId: string, id: string) {
    await this.find(clinicId, id);
    const future = await this.prisma.appointment.count({ where: { clinicId, departmentId: id, startsAt: { gt: new Date() }, status: { in: [...LIVE] } } });
    if (future > 0) throw new ConflictException({ message: `Department has ${future} upcoming appointment(s). Deactivate it instead, or resolve those appointments first.`, code: 'HAS_APPOINTMENTS' });
    await this.prisma.$transaction([
      this.prisma.service.updateMany({ where: { clinicId, departmentId: id }, data: { departmentId: null } }),
      this.prisma.doctorDepartment.deleteMany({ where: { departmentId: id } }),
      this.prisma.department.update({ where: { id }, data: { deletedAt: new Date(), isActive: false, status: 'DRAFT' } }),
    ]);
  }
}
