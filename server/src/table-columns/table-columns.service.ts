import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { stripHtml } from '../common/utils/content';

export type ColumnLabels = Record<string, string>;

export const TABLE_KEY_RE = /^[a-z0-9][a-z0-9-]{0,59}$/;
export const COLUMN_KEY_RE = /^[A-Za-z][A-Za-z0-9_-]{0,39}$/;
export const MAX_LABEL_LENGTH = 40;
const MAX_KEYS_PER_REQUEST = 100;
/** Hard ceiling per clinic: the UI only ever defines a few hundred columns, so this just stops abuse. */
const MAX_LABELS_PER_CLINIC = 1000;

@Injectable()
export class TableColumnsService {
  constructor(private prisma: PrismaService) {}

  /** Every custom name of the clinic: { tableKey: { columnKey: label } }. */
  async list(clinicId: string): Promise<Record<string, ColumnLabels>> {
    const rows = await this.prisma.tableColumnLabel.findMany({ where: { clinicId }, orderBy: [{ tableKey: 'asc' }, { columnKey: 'asc' }] });
    const out: Record<string, ColumnLabels> = {};
    for (const r of rows) (out[r.tableKey] ??= {})[r.columnKey] = r.label;
    return out;
  }

  assertTableKey(tableKey: string) {
    if (!TABLE_KEY_RE.test(tableKey)) throw new BadRequestException('Invalid table key');
  }

  /** Saves the given names for one table and returns the table's resulting names. null / empty text resets a column. */
  async set(clinicId: string, tableKey: string, input: Record<string, string | null>) {
    this.assertTableKey(tableKey);
    const entries = Object.entries(input);
    if (!entries.length) throw new BadRequestException('No column names supplied');
    if (entries.length > MAX_KEYS_PER_REQUEST) throw new BadRequestException(`At most ${MAX_KEYS_PER_REQUEST} columns per request`);

    const toSave: [string, string][] = [];
    const toReset: string[] = [];
    for (const [columnKey, raw] of entries) {
      if (!COLUMN_KEY_RE.test(columnKey)) throw new BadRequestException(`Invalid column key "${columnKey.slice(0, 40)}"`);
      if (raw !== null && typeof raw !== 'string') throw new BadRequestException(`The name for "${columnKey}" must be text`);
      const label = raw === null ? '' : stripHtml(raw).replace(/\s+/g, ' ').trim();
      if (label.length > MAX_LABEL_LENGTH) throw new BadRequestException(`The name for "${columnKey}" is longer than ${MAX_LABEL_LENGTH} characters`);
      if (label) toSave.push([columnKey, label]); else toReset.push(columnKey);
    }

    await this.prisma.$transaction(async (tx) => {
      if (toSave.length) {
        const existing = await tx.tableColumnLabel.findMany({ where: { clinicId, tableKey, columnKey: { in: toSave.map(([k]) => k) } }, select: { columnKey: true } });
        const fresh = toSave.length - existing.length;
        if (fresh > 0 && (await tx.tableColumnLabel.count({ where: { clinicId } })) + fresh > MAX_LABELS_PER_CLINIC) {
          throw new BadRequestException('Too many custom column names for this clinic');
        }
      }
      for (const [columnKey, label] of toSave) {
        await tx.tableColumnLabel.upsert({
          where: { clinicId_tableKey_columnKey: { clinicId, tableKey, columnKey } },
          update: { label },
          create: { clinicId, tableKey, columnKey, label },
        });
      }
      if (toReset.length) await tx.tableColumnLabel.deleteMany({ where: { clinicId, tableKey, columnKey: { in: toReset } } });
    });

    return { tableKey, labels: (await this.list(clinicId))[tableKey] ?? {}, saved: toSave.map(([k]) => k), reset: toReset };
  }

  /** Removes every custom name of one table. */
  async resetTable(clinicId: string, tableKey: string) {
    this.assertTableKey(tableKey);
    const { count } = await this.prisma.tableColumnLabel.deleteMany({ where: { clinicId, tableKey } });
    return { tableKey, labels: {} as ColumnLabels, removed: count };
  }
}
