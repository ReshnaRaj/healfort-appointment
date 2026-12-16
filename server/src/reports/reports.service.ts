import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { AuthUser } from '../common/interfaces';
import { CLINIC_OFFSET_MIN, todayLocal } from '../common/utils/tz';
import { addDays, bucketOf, DateRange, resolveRange } from '../common/utils/range';
import { ReportQueryDto } from './reports.dto';

export interface Column { key: string; label: string }
export interface Table { columns: Column[]; rows: Record<string, string | number>[] }
export interface Report { type: string; range: { from: string; to: string }; group: string; summary: Record<string, number | string>; tables: Record<string, Table> }

interface Ctx { clinicId: string; range: DateRange; doctorId?: string; departmentId?: string; group: 'day' | 'week' | 'month' }

const n = (v: unknown) => (v == null ? 0 : Number(v));
const money = (v: unknown) => Math.round(n(v) * 100) / 100;
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const label = (s: string) => s.toLowerCase().split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
const UNASSIGNED = 'Unassigned';

@Injectable()
export class ReportsService {
  constructor(private prisma: PrismaService) {}

  private ctx(u: AuthUser, clinicId: string, q: ReportQueryDto): Ctx {
    const range = resolveRange(q.preset, q.from, q.to);
    // A doctor who has been granted report access still only ever sees their own numbers.
    const doctorId = u.role === 'DOCTOR' ? (u.doctorId ?? '__none__') : q.doctorId;
    return { clinicId, range, doctorId, departmentId: q.departmentId, group: q.group };
  }
  private apptWhere(c: Ctx): Prisma.AppointmentWhereInput {
    return { clinicId: c.clinicId, startsAt: { gte: c.range.start, lt: c.range.end }, ...(c.doctorId ? { doctorId: c.doctorId } : {}), ...(c.departmentId ? { departmentId: c.departmentId } : {}) };
  }
  /** SQL fragment restricting an `Appointment a` alias to the same filters. */
  private apptSql(c: Ctx, alias = 'a') {
    const a = Prisma.raw(alias);
    return Prisma.sql`${c.doctorId ? Prisma.sql`AND ${a}.doctorId = ${c.doctorId}` : Prisma.empty} ${c.departmentId ? Prisma.sql`AND ${a}.departmentId = ${c.departmentId}` : Prisma.empty}`;
  }
  private periods(c: Ctx) {
    const keys: string[] = [];
    for (let i = 0; i < c.range.days; i++) { const k = bucketOf(addDays(c.range.from, i), c.group); if (!keys.includes(k)) keys.push(k); }
    return keys;
  }
  private empty(type: string, c: Ctx, summary: Report['summary'], tables: Report['tables']): Report {
    return { type, range: { from: c.range.from, to: c.range.to }, group: c.group, summary, tables };
  }

  async build(type: string, u: AuthUser, clinicId: string, q: ReportQueryDto): Promise<Report> {
    const c = this.ctx(u, clinicId, q);
    switch (type) {
      case 'appointments': return this.appointments(c);
      case 'revenue': return this.revenue(c);
      case 'doctors': return this.doctors(c);
      case 'departments': return this.departments(c);
      case 'patients': return this.patients(c);
      default: throw new BadRequestException('Unknown report');
    }
  }

  // ───────── Appointments ─────────
  private async appointments(c: Ctx): Promise<Report> {
    const where = this.apptWhere(c);
    const [byStatus, bySource, byType, rows] = await Promise.all([
      this.prisma.appointment.groupBy({ by: ['status'], _count: { _all: true }, where }),
      this.prisma.appointment.groupBy({ by: ['source'], _count: { _all: true }, where }),
      this.prisma.appointment.groupBy({ by: ['type'], _count: { _all: true }, where }),
      this.prisma.$queryRaw<{ d: string; status: string; cnt: bigint }[]>`
        SELECT DATE_FORMAT(DATE_ADD(a.startsAt, INTERVAL ${CLINIC_OFFSET_MIN} MINUTE), '%Y-%m-%d') AS d, a.status AS status, COUNT(*) AS cnt
        FROM Appointment a WHERE a.clinicId = ${c.clinicId} AND a.startsAt >= ${c.range.start} AND a.startsAt < ${c.range.end} ${this.apptSql(c)}
        GROUP BY d, status`,
    ]);
    const st = Object.fromEntries(byStatus.map((r) => [r.status, r._count._all])) as Record<string, number>;
    const total = byStatus.reduce((a, r) => a + r._count._all, 0);
    const open = (st.PENDING ?? 0) + (st.CONFIRMED ?? 0) + (st.CHECKED_IN ?? 0) + (st.IN_CONSULTATION ?? 0);

    const buckets = new Map(this.periods(c).map((k) => [k, { total: 0, completed: 0, cancelled: 0, noShow: 0, open: 0 }]));
    for (const r of rows) {
      const b = buckets.get(bucketOf(r.d, c.group)); if (!b) continue;
      const cnt = n(r.cnt); b.total += cnt;
      if (r.status === 'COMPLETED') b.completed += cnt; else if (r.status === 'CANCELLED') b.cancelled += cnt; else if (r.status === 'NO_SHOW') b.noShow += cnt; else b.open += cnt;
    }
    const breakdown = (items: { k: string; n: number }[]): Table => ({ columns: [{ key: 'name', label: 'Name' }, { key: 'count', label: 'Appointments' }, { key: 'share', label: 'Share %' }], rows: items.sort((a, b) => b.n - a.n).map((i) => ({ name: label(i.k), count: i.n, share: pct(i.n, total) })) });
    return this.empty('appointments', c,
      { total, completed: st.COMPLETED ?? 0, cancelled: st.CANCELLED ?? 0, noShow: st.NO_SHOW ?? 0, open, completionRate: pct(st.COMPLETED ?? 0, total), cancellationRate: pct(st.CANCELLED ?? 0, total), noShowRate: pct(st.NO_SHOW ?? 0, total) },
      {
        main: { columns: [{ key: 'period', label: 'Period' }, { key: 'total', label: 'Total' }, { key: 'completed', label: 'Completed' }, { key: 'cancelled', label: 'Cancelled' }, { key: 'noShow', label: 'No-show' }, { key: 'open', label: 'Open' }], rows: [...buckets].map(([period, v]) => ({ period, ...v })) },
        status: breakdown(byStatus.map((r) => ({ k: r.status, n: r._count._all }))),
        source: breakdown(bySource.map((r) => ({ k: r.source, n: r._count._all }))),
        type: breakdown(byType.map((r) => ({ k: r.type, n: r._count._all }))),
      });
  }

  // ───────── Revenue (PAID only, by payment date) ─────────
  private async revenue(c: Ctx): Promise<Report> {
    const filtered = !!(c.doctorId || c.departmentId);
    const join = Prisma.sql`LEFT JOIN Appointment a ON a.id = p.appointmentId`;
    const base = Prisma.sql`p.clinicId = ${c.clinicId} AND p.paidAt >= ${c.range.start} AND p.paidAt < ${c.range.end} ${filtered ? this.apptSql(c) : Prisma.empty}`;
    const [series, byMethod, byDoctor, byDept, refunded] = await Promise.all([
      this.prisma.$queryRaw<{ d: string; amt: unknown; cnt: bigint }[]>`
        SELECT DATE_FORMAT(DATE_ADD(p.paidAt, INTERVAL ${CLINIC_OFFSET_MIN} MINUTE), '%Y-%m-%d') AS d, SUM(p.amount) AS amt, COUNT(*) AS cnt
        FROM Payment p ${join} WHERE p.status = 'PAID' AND ${base} GROUP BY d`,
      this.prisma.$queryRaw<{ k: string; amt: unknown; cnt: bigint }[]>`SELECT p.method AS k, SUM(p.amount) AS amt, COUNT(*) AS cnt FROM Payment p ${join} WHERE p.status = 'PAID' AND ${base} GROUP BY p.method`,
      this.prisma.$queryRaw<{ k: string | null; amt: unknown; cnt: bigint }[]>`SELECT d.name AS k, SUM(p.amount) AS amt, COUNT(*) AS cnt FROM Payment p ${join} LEFT JOIN Doctor d ON d.id = a.doctorId WHERE p.status = 'PAID' AND ${base} GROUP BY d.name`,
      this.prisma.$queryRaw<{ k: string | null; amt: unknown; cnt: bigint }[]>`SELECT dp.name AS k, SUM(p.amount) AS amt, COUNT(*) AS cnt FROM Payment p ${join} LEFT JOIN Department dp ON dp.id = a.departmentId WHERE p.status = 'PAID' AND ${base} GROUP BY dp.name`,
      this.prisma.$queryRaw<{ amt: unknown; cnt: bigint }[]>`SELECT SUM(p.amount) AS amt, COUNT(*) AS cnt FROM Payment p ${join} WHERE p.status = 'REFUNDED' AND ${base}`,
    ]);
    const buckets = new Map(this.periods(c).map((k) => [k, { payments: 0, revenue: 0 }]));
    for (const r of series) { const b = buckets.get(bucketOf(r.d, c.group)); if (b) { b.payments += n(r.cnt); b.revenue += n(r.amt); } }
    const total = money([...buckets.values()].reduce((a, b) => a + b.revenue, 0));
    const count = [...buckets.values()].reduce((a, b) => a + b.payments, 0);
    const by = (rows: { k: string | null; amt: unknown; cnt: bigint }[], nameCol: string, fmt = (s: string) => s): Table => ({
      columns: [{ key: 'name', label: nameCol }, { key: 'payments', label: 'Payments' }, { key: 'revenue', label: 'Revenue (INR)' }, { key: 'share', label: 'Share %' }],
      rows: rows.map((r) => ({ name: r.k ? fmt(r.k) : UNASSIGNED, payments: n(r.cnt), revenue: money(r.amt), share: pct(n(r.amt), total) })).sort((a, b) => b.revenue - a.revenue),
    });
    return this.empty('revenue', c,
      { totalRevenue: total, payments: count, averagePayment: count ? money(total / count) : 0, refundedAmount: money(refunded[0]?.amt), refundedCount: n(refunded[0]?.cnt), currency: 'INR' },
      {
        main: { columns: [{ key: 'period', label: 'Period' }, { key: 'payments', label: 'Payments' }, { key: 'revenue', label: 'Revenue (INR)' }], rows: [...buckets].map(([period, v]) => ({ period, payments: v.payments, revenue: money(v.revenue) })) },
        method: by(byMethod, 'Payment method', label), doctor: by(byDoctor, 'Doctor'), department: by(byDept, 'Department'),
      });
  }

  // ───────── Doctors & departments ─────────
  private async perEntity(c: Ctx, entity: 'doctor' | 'department') {
    const field = entity === 'doctor' ? 'doctorId' : 'departmentId';
    const grouped = await this.prisma.appointment.groupBy({ by: [field, 'status'] as any, _count: { _all: true }, where: this.apptWhere(c) });
    const patients = await this.prisma.appointment.groupBy({ by: [field, 'patientId'] as any, where: this.apptWhere(c) });
    const rev = await this.prisma.$queryRaw<{ k: string | null; amt: unknown }[]>`
      SELECT a.${Prisma.raw(field)} AS k, SUM(p.amount) AS amt FROM Payment p JOIN Appointment a ON a.id = p.appointmentId
      WHERE p.clinicId = ${c.clinicId} AND p.status = 'PAID' AND p.paidAt >= ${c.range.start} AND p.paidAt < ${c.range.end} ${this.apptSql(c)} GROUP BY a.${Prisma.raw(field)}`;
    const ids = [...new Set(grouped.map((g: any) => g[field]).filter(Boolean))] as string[];
    const names = new Map<string, string>(
      entity === 'doctor'
        ? (await this.prisma.doctor.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((d) => [d.id, d.name] as [string, string])
        : (await this.prisma.department.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((d) => [d.id, d.name] as [string, string]),
    );
    const acc = new Map<string, { total: number; completed: number; cancelled: number; noShow: number; patients: Set<string>; revenue: number }>();
    const slot = (k: string) => { let v = acc.get(k); if (!v) { v = { total: 0, completed: 0, cancelled: 0, noShow: 0, patients: new Set(), revenue: 0 }; acc.set(k, v); } return v; };
    for (const g of grouped as any[]) { const v = slot(g[field] ?? ''); const cnt = g._count._all; v.total += cnt; if (g.status === 'COMPLETED') v.completed += cnt; if (g.status === 'CANCELLED') v.cancelled += cnt; if (g.status === 'NO_SHOW') v.noShow += cnt; }
    for (const p of patients as any[]) slot(p[field] ?? '').patients.add(p.patientId);
    for (const r of rev) slot(r.k ?? '').revenue += n(r.amt);
    const rows = [...acc].map(([k, v]) => ({
      name: names.get(k) ?? UNASSIGNED, appointments: v.total, completed: v.completed, cancelled: v.cancelled, noShow: v.noShow,
      completionRate: pct(v.completed, v.total), cancellationRate: pct(v.cancelled, v.total), uniquePatients: v.patients.size, revenue: money(v.revenue),
    })).sort((a, b) => b.appointments - a.appointments);
    return rows;
  }
  private entityReport(type: 'doctors' | 'departments', c: Ctx, rows: Awaited<ReturnType<ReportsService['perEntity']>>) {
    const sum = (k: 'appointments' | 'completed' | 'cancelled' | 'noShow' | 'revenue') => rows.reduce((a, r) => a + r[k], 0);
    const col = (t: string) => [{ key: 'name', label: t }, { key: 'appointments', label: 'Appointments' }, { key: 'completed', label: 'Completed' }, { key: 'cancelled', label: 'Cancelled' }, { key: 'noShow', label: 'No-show' }, { key: 'completionRate', label: 'Completion %' }, { key: 'cancellationRate', label: 'Cancellation %' }, { key: 'uniquePatients', label: 'Unique patients' }, { key: 'revenue', label: 'Revenue (INR)' }];
    return this.empty(type, c, { entities: rows.length, appointments: sum('appointments'), completed: sum('completed'), cancelled: sum('cancelled'), noShow: sum('noShow'), revenue: money(sum('revenue')), currency: 'INR' }, { main: { columns: col(type === 'doctors' ? 'Doctor' : 'Department'), rows } });
  }
  private async doctors(c: Ctx) { return this.entityReport('doctors', c, await this.perEntity(c, 'doctor')); }
  private async departments(c: Ctx) { return this.entityReport('departments', c, await this.perEntity(c, 'department')); }

  // ───────── Patients (aggregates only – no names, no medical data) ─────────
  private async patients(c: Ctx): Promise<Report> {
    const scope: Prisma.PatientWhereInput = { clinicId: c.clinicId, deletedAt: null, ...(c.doctorId ? { appointments: { some: { doctorId: c.doctorId } } } : {}), ...(c.departmentId ? { appointments: { some: { departmentId: c.departmentId, ...(c.doctorId ? { doctorId: c.doctorId } : {}) } } } : {}) };
    const created = { gte: c.range.start, lt: c.range.end };
    const [total, newOnes, byGender, activeRows, priorRows, regs] = await Promise.all([
      this.prisma.patient.count({ where: scope }),
      this.prisma.patient.findMany({ where: { ...scope, createdAt: created }, select: { dateOfBirth: true }, take: 50_000 }),
      this.prisma.patient.groupBy({ by: ['gender'], _count: { _all: true }, where: { ...scope, createdAt: created } }),
      this.prisma.appointment.groupBy({ by: ['patientId'], where: this.apptWhere(c) }),
      this.prisma.appointment.groupBy({ by: ['patientId'], where: { ...this.apptWhere(c), startsAt: { lt: c.range.start } } }),
      this.prisma.$queryRaw<{ d: string; cnt: bigint }[]>`
        SELECT DATE_FORMAT(DATE_ADD(p.createdAt, INTERVAL ${CLINIC_OFFSET_MIN} MINUTE), '%Y-%m-%d') AS d, COUNT(*) AS cnt FROM Patient p
        WHERE p.clinicId = ${c.clinicId} AND p.deletedAt IS NULL AND p.createdAt >= ${c.range.start} AND p.createdAt < ${c.range.end}
        ${c.doctorId ? Prisma.sql`AND EXISTS (SELECT 1 FROM Appointment a WHERE a.patientId = p.id AND a.doctorId = ${c.doctorId})` : Prisma.empty}
        ${c.departmentId ? Prisma.sql`AND EXISTS (SELECT 1 FROM Appointment a WHERE a.patientId = p.id AND a.departmentId = ${c.departmentId})` : Prisma.empty}
        GROUP BY d`,
    ]);
    // Returning = seen in the range AND had an appointment before it started.
    const prior = new Set(priorRows.map((r) => r.patientId));
    const returning = activeRows.filter((r) => prior.has(r.patientId)).length;
    const today = new Date(`${todayLocal()}T00:00:00Z`);
    const bands = [['0–17', 0, 17], ['18–34', 18, 34], ['35–49', 35, 49], ['50–64', 50, 64], ['65+', 65, 200]] as const;
    const ageCount = new Map<string, number>([...bands.map((b) => [b[0], 0] as [string, number]), ['Unknown', 0]]);
    for (const p of newOnes) {
      if (!p.dateOfBirth) { ageCount.set('Unknown', ageCount.get('Unknown')! + 1); continue; }
      const age = Math.floor((+today - +p.dateOfBirth) / (365.25 * 86_400_000));
      const b = bands.find((x) => age >= x[1] && age <= x[2])?.[0] ?? 'Unknown';
      ageCount.set(b, ageCount.get(b)! + 1);
    }
    const buckets = new Map(this.periods(c).map((k) => [k, 0]));
    for (const r of regs) { const k = bucketOf(r.d, c.group); if (buckets.has(k)) buckets.set(k, buckets.get(k)! + n(r.cnt)); }
    const newTotal = newOnes.length;
    const dist = (rows: [string, number][]): Table => ({ columns: [{ key: 'name', label: 'Group' }, { key: 'count', label: 'New patients' }, { key: 'share', label: 'Share %' }], rows: rows.map(([name, count]) => ({ name, count, share: pct(count, newTotal) })) });
    return this.empty('patients', c,
      { totalPatients: total, newPatients: newTotal, activePatients: activeRows.length, returningPatients: returning, newPatientsActive: activeRows.length - returning },
      {
        main: { columns: [{ key: 'period', label: 'Period' }, { key: 'newPatients', label: 'New patients' }], rows: [...buckets].map(([period, newPatients]) => ({ period, newPatients })) },
        gender: dist(byGender.map((g) => [label(g.gender), g._count._all] as [string, number])),
        age: dist([...ageCount]),
      });
  }
}
