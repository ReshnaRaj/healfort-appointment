import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { AuthUser } from '../common/interfaces';
import { buildOrderBy, pageMeta, skip } from '../common/utils/pagination';
import { effectivePermissions } from '../common/permissions';
import { CreateUserDto, SetOverridesDto, UpdateUserDto, UserQueryDto } from './dto/user.dto';

const SAFE_SELECT = { id: true, clinicId: true, name: true, email: true, role: true, isActive: true, lastLoginAt: true, createdAt: true } satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  async list(clinicId: string, q: UserQueryDto) {
    const where: Prisma.UserWhereInput = {
      clinicId, deletedAt: null,
      ...(q.role ? { role: q.role } : {}),
      ...(q.search ? { OR: [{ name: { contains: q.search } }, { email: { contains: q.search } }] } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({ where, select: SAFE_SELECT, orderBy: buildOrderBy(q.sortBy, q.sortOrder, ['name', 'email', 'role', 'createdAt', 'lastLoginAt']), skip: skip(q.page, q.limit), take: q.limit }),
      this.prisma.user.count({ where }),
    ]);
    return { items, meta: pageMeta(total, q.page, q.limit) };
  }

  /** Scoped lookup – a user id from another clinic simply does not exist for the caller. */
  private async find(clinicId: string, id: string) {
    const u = await this.prisma.user.findFirst({ where: { id, clinicId, deletedAt: null }, include: { overrides: true } });
    if (!u) throw new NotFoundException('User not found');
    return u;
  }

  async get(clinicId: string, id: string) {
    const u = await this.find(clinicId, id);
    return { id: u.id, name: u.name, email: u.email, role: u.role, isActive: u.isActive, lastLoginAt: u.lastLoginAt, createdAt: u.createdAt, overrides: u.overrides.map((o) => ({ permission: o.permission, granted: o.granted })), permissions: effectivePermissions(u.role, u.overrides) };
  }

  private assertCanAssign(actor: AuthUser, role: string) {
    if (role === 'SUPER_ADMIN' && actor.role !== 'SUPER_ADMIN') throw new ForbiddenException('Only a Super Admin can manage Super Admin accounts');
  }

  async create(actor: AuthUser, clinicId: string, dto: CreateUserDto) {
    this.assertCanAssign(actor, dto.role);
    const email = dto.email.toLowerCase();
    if (await this.prisma.user.findUnique({ where: { email } })) throw new ConflictException('Email already in use');
    const passwordHash = await bcrypt.hash(dto.password, 12);
    return this.prisma.user.create({ data: { clinicId, name: dto.name, email, role: dto.role, passwordHash }, select: SAFE_SELECT });
  }

  async update(actor: AuthUser, clinicId: string, id: string, dto: UpdateUserDto) {
    const target = await this.find(clinicId, id);
    this.assertCanAssign(actor, target.role);
    if (dto.role) this.assertCanAssign(actor, dto.role);
    if (id === actor.userId && (dto.isActive === false || (dto.role && dto.role !== actor.role))) throw new BadRequestException('You cannot deactivate or change the role of your own account');
    const updated = await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.update({ where: { id }, data: dto, select: SAFE_SELECT });
      // Deactivation or a role change ends all existing sessions.
      if (dto.isActive === false || dto.role) await tx.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      return u;
    });
    return updated;
  }

  async remove(actor: AuthUser, clinicId: string, id: string) {
    if (id === actor.userId) throw new BadRequestException('You cannot delete your own account');
    const target = await this.find(clinicId, id);
    this.assertCanAssign(actor, target.role);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id }, data: { deletedAt: new Date(), isActive: false, email: `deleted+${id}@invalid.local` } }),
      this.prisma.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
  }

  /** Super Admin only (enforced in controller): per-user grants/denies, e.g. CCTV for a receptionist. */
  async setOverrides(clinicId: string, id: string, dto: SetOverridesDto) {
    await this.find(clinicId, id);
    await this.prisma.$transaction([
      this.prisma.userPermissionOverride.deleteMany({ where: { userId: id } }),
      this.prisma.userPermissionOverride.createMany({ data: dto.overrides.map((o) => ({ userId: id, permission: o.permission, granted: o.granted })) }),
    ]);
    return this.get(clinicId, id);
  }
}
