import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { ActivityLogQueryDto } from './dto/query.dto';
import { pageMeta, skip } from '../common/utils/pagination';

export interface LogInput {
  clinicId: string;
  userId?: string;
  userName?: string;
  action: string;
  module: string;
  entityId?: string;
  summary?: string;
  changes?: Record<string, unknown>;
  ip?: string;
}

const FORBIDDEN_KEYS = /pass|token|secret|hash|note|diagnos|prescri|medical|allerg|credential/i;

/** Strip anything that could be a credential or clinical detail before persisting. */
function safeChanges(changes?: Record<string, unknown>) {
  if (!changes) return undefined;
  return Object.fromEntries(Object.entries(changes).filter(([k]) => !FORBIDDEN_KEYS.test(k))) as Prisma.InputJsonObject;
}

@Injectable()
export class ActivityLogsService {
  private readonly logger = new Logger(ActivityLogsService.name);
  constructor(private prisma: PrismaService) {}

  /** Never throws: audit logging must not break the business action. */
  async log(input: LogInput): Promise<void> {
    try {
      await this.prisma.activityLog.create({
        data: { ...input, summary: input.summary?.slice(0, 500), changes: safeChanges(input.changes) },
      });
    } catch (e) {
      this.logger.warn(`Failed to write activity log: ${(e as Error).message}`);
    }
  }

  private where(clinicId: string, q: ActivityLogQueryDto): Prisma.ActivityLogWhereInput {
    return {
      clinicId,
      ...(q.module ? { module: q.module } : {}),
      ...(q.action ? { action: q.action } : {}),
      ...(q.userId ? { userId: q.userId } : {}),
      ...(q.from || q.to ? { createdAt: { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lte: new Date(q.to) } : {}) } } : {}),
      ...(q.search ? { OR: [{ summary: { contains: q.search } }, { userName: { contains: q.search } }, { action: { contains: q.search } }] } : {}),
    };
  }

  async list(clinicId: string, q: ActivityLogQueryDto) {
    const where = this.where(clinicId, q);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.activityLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip: skip(q.page, q.limit), take: q.limit }),
      this.prisma.activityLog.count({ where }),
    ]);
    return { items, meta: pageMeta(total, q.page, q.limit) };
  }

  async modules(clinicId: string) {
    const rows = await this.prisma.activityLog.findMany({ where: { clinicId }, distinct: ['module'], select: { module: true }, orderBy: { module: 'asc' } });
    return rows.map((r) => r.module);
  }

  exportRows(clinicId: string, q: ActivityLogQueryDto) {
    return this.prisma.activityLog.findMany({ where: this.where(clinicId, q), orderBy: { createdAt: 'desc' }, take: 10_000, select: { createdAt: true, userName: true, module: true, action: true, summary: true, entityId: true, ip: true } });
  }

  recent(clinicId: string, limit = 10) {
    return this.prisma.activityLog.findMany({ where: { clinicId }, orderBy: { createdAt: 'desc' }, take: limit });
  }
}
