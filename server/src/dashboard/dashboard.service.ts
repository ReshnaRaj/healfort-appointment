import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { AuthUser } from '../common/interfaces';
import { CLINIC_OFFSET_MIN, endOfLocalDay, startOfLocalDay, todayLocal, utcToLocal } from '../common/utils/tz';
import { addDays, bucketOf, daysBetween, resolveRange } from '../common/utils/range';
import { DashboardQueryDto } from './dashboard.dto';

const DAY = 86_400_000;
const num = (v: unknown) => (v == null ? 0 : Number(v));

interface Ctx { clinicId: string; from: string; to: string; start: Date; end: Date; doctorId?: string; departmentId?: string }

@Injectable()
export class DashboardService {
  constructor(private prisma: PrismaService) {}

  /** Resolve preset/custom range to inclusive local dates + UTC bounds, and force doctor scope. */
  private ctx(u: AuthUser, clinicId: string, q: DashboardQueryDto): Ctx {
    const { from, to, start, end } = resolveRange(q.preset, q.from, q.to);
    const doctorId = u.role === 'DOCTOR' ? (u.doctorId ?? '__none__') : q.doctorId;
    return { clinicId, from, to, start, end, doctorId, departmentId: q.departmentId };
  }

  private apptWhere(c: Ctx, range: { gte: Date; lt: Date } = { gte: c.start, lt: c.end }): Prisma.AppointmentWhereInput {
    return { clinicId: c.clinicId, startsAt: range, ...(c.doctorId ? { doctorId: c.doctorId } : {}), ...(c.departmentId ? { departmentId: c.departmentId } : {}) };
  }

  private canSeeRevenue(u: AuthUser) { return u.permissions.includes('reports:read'); }

  private async revenueBetween(c: Ctx, from: Date, to: Date) {
    const r = await this.prisma.payment.aggregate({
      _sum: { amount: true },
      where: {
        clinicId: c.clinicId, status: 'PAID', paidAt: { gte: from, lt: to },
        ...(c.doctorId || c.departmentId ? { appointment: { ...(c.doctorId ? { doctorId: c.doctorId } : {}), ...(c.departmentId ? { departmentId: c.departmentId } : {}) } } : {}),
      },
    });
    return num(r._sum.amount);
  }

  async summary(u: AuthUser, clinicId: string, q: DashboardQueryDto) {
    const c = this.ctx(u, clinicId, q);
    const today = todayLocal();
    const monthStart = `${today.slice(0, 8)}01`;
    const todayStart = startOfLocalDay(today), todayEnd = endOfLocalDay(today);
    const patientScope: Prisma.PatientWhereInput = { clinicId, deletedAt: null, ...(c.doctorId ? { appointments: { some: { doctorId: c.doctorId } } } : {}) };
    const revenue = this.canSeeRevenue(u);

    const [todayCount, byStatus, totalPatients, newPatients, newThisMonth, doctors, departments, revToday, revWeek, revMonth, revRange] = await Promise.all([
      this.prisma.appointment.count({ where: { ...this.apptWhere(c, { gte: todayStart, lt: todayEnd }), status: { not: 'CANCELLED' } } }),
      this.prisma.appointment.groupBy({ by: ['status'], _count: { _all: true }, where: this.apptWhere(c) }),
      this.prisma.patient.count({ where: patientScope }),
      this.prisma.patient.count({ where: { ...patientScope, createdAt: { gte: c.start, lt: c.end } } }),
      this.prisma.patient.count({ where: { ...patientScope, createdAt: { gte: startOfLocalDay(monthStart), lt: todayEnd } } }),
      this.prisma.doctor.count({ where: { clinicId, deletedAt: null, isActive: true, ...(c.doctorId ? { id: c.doctorId } : {}) } }),
      this.prisma.department.count({ where: { clinicId, deletedAt: null, isActive: true } }),
      revenue ? this.revenueBetween(c, todayStart, todayEnd) : null,
      revenue ? this.revenueBetween(c, startOfLocalDay(addDays(today, -6)), todayEnd) : null,
      revenue ? this.revenueBetween(c, startOfLocalDay(monthStart), todayEnd) : null,
      revenue ? this.revenueBetween(c, c.start, c.end) : null,
    ]);

    const st: Record<string, number> = {};
    for (const r of byStatus) st[r.status] = r._count._all;
    const total = Object.values(st).reduce((a, b) => a + b, 0);
    return {
      range: { from: c.from, to: c.to },
      appointments: {
        today: todayCount, total, pending: st.PENDING ?? 0, confirmed: st.CONFIRMED ?? 0, completed: st.COMPLETED ?? 0, cancelled: st.CANCELLED ?? 0,
        checkedIn: st.CHECKED_IN ?? 0, inConsultation: st.IN_CONSULTATION ?? 0, noShow: st.NO_SHOW ?? 0,
      },
      patients: { total: totalPatients, newInRange: newPatients, newThisMonth },
      doctors, departments,
      revenue: revenue ? { today: revToday, week: revWeek, month: revMonth, range: revRange, currency: 'INR' } : null,
    };
  }

  async appointments(u: AuthUser, clinicId: string, q: DashboardQueryDto) {
    const c = this.ctx(u, clinicId, q);
    const today = todayLocal();
    const sel = {
      id: true, code: true, startsAt: true, endsAt: true, status: true, type: true, needsReview: true,
      patient: { select: { id: true, fullName: true, patientCode: true } },
      doctor: { select: { id: true, name: true } },
      department: { select: { id: true, name: true } },
      service: { select: { id: true, name: true } },
    } satisfies Prisma.AppointmentSelect;
    const [todayList, upcoming] = await Promise.all([
      this.prisma.appointment.findMany({ where: this.apptWhere(c, { gte: startOfLocalDay(today), lt: endOfLocalDay(today) }), orderBy: { startsAt: 'asc' }, take: 100, select: sel }),
      this.prisma.appointment.findMany({ where: { ...this.apptWhere(c, { gte: new Date(), lt: new Date(Date.now() + 30 * DAY) }), status: { in: ['PENDING', 'CONFIRMED'] } }, orderBy: { startsAt: 'asc' }, take: 8, select: sel }),
    ]);
    return { today: todayList, upcoming };
  }

  async statistics(u: AuthUser, clinicId: string, q: DashboardQueryDto) {
    const c = this.ctx(u, clinicId, q);
    const filters = Prisma.sql`${c.doctorId ? Prisma.sql`AND doctorId = ${c.doctorId}` : Prisma.empty} ${c.departmentId ? Prisma.sql`AND departmentId = ${c.departmentId}` : Prisma.empty}`;
    const rows = await this.prisma.$queryRaw<{ d: string; status: string; n: bigint }[]>`
      SELECT DATE_FORMAT(DATE_ADD(startsAt, INTERVAL ${CLINIC_OFFSET_MIN} MINUTE), '%Y-%m-%d') AS d, status, COUNT(*) AS n
      FROM Appointment
      WHERE clinicId = ${c.clinicId} AND startsAt >= ${c.start} AND startsAt < ${c.end} ${filters}
      GROUP BY d, status`;

    const days = daysBetween(c.from, c.to) + 1;
    const perDay = new Map<string, { total: number; completed: number; cancelled: number }>();
    for (let i = 0; i < days; i++) perDay.set(addDays(c.from, i), { total: 0, completed: 0, cancelled: 0 });
    const dist: Record<string, number> = {};
    for (const r of rows) {
      const n = num(r.n); const slot = perDay.get(r.d); if (!slot) continue;
      slot.total += n;
      if (r.status === 'COMPLETED') slot.completed += n;
      if (r.status === 'CANCELLED') slot.cancelled += n;
      dist[r.status] = (dist[r.status] ?? 0) + n;
    }

    const bucket = (d: string) => bucketOf(d, q.group);
    const buckets = new Map<string, { label: string; total: number; completed: number; cancelled: number }>();
    for (const [d, v] of perDay) {
      const k = bucket(d);
      const b = buckets.get(k) ?? { label: k, total: 0, completed: 0, cancelled: 0 };
      b.total += v.total; b.completed += v.completed; b.cancelled += v.cancelled;
      buckets.set(k, b);
    }

    // Patient registrations for the last 6 clinic-local months (independent of the selected range)
    const today = todayLocal();
    const firstMonth = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 6, 1)).toISOString().slice(0, 10);
    const reg = await this.prisma.$queryRaw<{ m: string; n: bigint }[]>`
      SELECT DATE_FORMAT(DATE_ADD(p.createdAt, INTERVAL ${CLINIC_OFFSET_MIN} MINUTE), '%Y-%m') AS m, COUNT(*) AS n
      FROM Patient p
      WHERE p.clinicId = ${c.clinicId} AND p.deletedAt IS NULL AND p.createdAt >= ${startOfLocalDay(firstMonth)}
      ${c.doctorId ? Prisma.sql`AND EXISTS (SELECT 1 FROM Appointment a WHERE a.patientId = p.id AND a.doctorId = ${c.doctorId})` : Prisma.empty}
      GROUP BY m`;
    const regMap = new Map(reg.map((r) => [r.m, num(r.n)]));
    const registrations = Array.from({ length: 6 }, (_, i) => {
      const dt = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 - (5 - i), 1));
      const key = dt.toISOString().slice(0, 7);
      return { label: key, count: regMap.get(key) ?? 0 };
    });

    return {
      range: { from: c.from, to: c.to }, group: q.group,
      series: [...buckets.values()],
      statusDistribution: Object.entries(dist).map(([status, count]) => ({ status, count })),
      completedVsCancelled: { completed: dist.COMPLETED ?? 0, cancelled: dist.CANCELLED ?? 0 },
      registrations,
    };
  }

  /** Only PAID payments count (by paid date); REFUNDED and PENDING are excluded. */
  async revenue(u: AuthUser, clinicId: string, q: DashboardQueryDto) {
    const c = this.ctx(u, clinicId, q);
    const join = c.doctorId || c.departmentId;
    const rows = await this.prisma.$queryRaw<{ d: string; amount: unknown; n: bigint }[]>`
      SELECT DATE_FORMAT(DATE_ADD(p.paidAt, INTERVAL ${CLINIC_OFFSET_MIN} MINUTE), '%Y-%m-%d') AS d, SUM(p.amount) AS amount, COUNT(*) AS n
      FROM Payment p
      ${join ? Prisma.sql`JOIN Appointment a ON a.id = p.appointmentId` : Prisma.empty}
      WHERE p.clinicId = ${c.clinicId} AND p.status = 'PAID' AND p.paidAt >= ${c.start} AND p.paidAt < ${c.end}
      ${c.doctorId ? Prisma.sql`AND a.doctorId = ${c.doctorId}` : Prisma.empty}
      ${c.departmentId ? Prisma.sql`AND a.departmentId = ${c.departmentId}` : Prisma.empty}
      GROUP BY d`;
    const map = new Map(rows.map((r) => [r.d, { amount: num(r.amount), n: num(r.n) }]));
    const days = daysBetween(c.from, c.to) + 1;
    const series = Array.from({ length: days }, (_, i) => { const d = addDays(c.from, i); return { label: d, amount: map.get(d)?.amount ?? 0, payments: map.get(d)?.n ?? 0 }; });
    const total = Math.round(series.reduce((a, s) => a + s.amount, 0) * 100) / 100;
    return { range: { from: c.from, to: c.to }, currency: 'INR', total, series };
  }

  recentActivities(clinicId: string, limit = 10) {
    return this.prisma.activityLog.findMany({
      where: { clinicId, module: { notIn: ['auth', 'users'] } },
      orderBy: { createdAt: 'desc' }, take: limit,
      select: { id: true, action: true, module: true, summary: true, userName: true, createdAt: true },
    });
  }

  /** Today's availability: AVAILABLE now / ON_LEAVE / UNAVAILABLE (inactive, off today, or outside sessions). */
  async doctorAvailability(u: AuthUser, clinicId: string, q: DashboardQueryDto) {
    const c = this.ctx(u, clinicId, q);
    const now = new Date();
    const local = utcToLocal(now);
    const todayStart = startOfLocalDay(local.date), todayEnd = endOfLocalDay(local.date);
    const doctors = await this.prisma.doctor.findMany({
      where: { clinicId, deletedAt: null, ...(c.doctorId ? { id: c.doctorId } : {}), ...(c.departmentId ? { departments: { some: { departmentId: c.departmentId } } } : {}) },
      orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }], take: 100,
      select: {
        id: true, name: true, specialty: true, imageUrl: true, isActive: true, isAvailable: true,
        schedules: { where: { isActive: true, dayOfWeek: local.dow }, select: { startTime: true, endTime: true } },
        leaves: { where: { startsAt: { lt: todayEnd }, endsAt: { gt: todayStart } }, select: { startsAt: true, endsAt: true, fullDay: true } },
      },
    });
    const counts = await this.prisma.appointment.groupBy({ by: ['doctorId'], _count: { _all: true }, where: { clinicId, startsAt: { gte: todayStart, lt: todayEnd }, status: { not: 'CANCELLED' } } });
    const countMap = new Map(counts.map((r) => [r.doctorId, r._count._all]));
    const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

    const items = doctors.map((d) => {
      const onLeave = d.leaves.some((l) => l.fullDay || (l.startsAt <= now && l.endsAt > now));
      const inSession = d.schedules.some((s) => mins(s.startTime) <= local.minutes && local.minutes < mins(s.endTime));
      let status: 'AVAILABLE' | 'ON_LEAVE' | 'UNAVAILABLE'; let reason: string;
      if (!d.isActive || !d.isAvailable) { status = 'UNAVAILABLE'; reason = 'Marked unavailable'; }
      else if (onLeave) { status = 'ON_LEAVE'; reason = 'On leave today'; }
      else if (!d.schedules.length) { status = 'UNAVAILABLE'; reason = 'No session today'; }
      else if (!inSession) { status = 'UNAVAILABLE'; reason = 'Outside session hours'; }
      else { status = 'AVAILABLE'; reason = 'In session'; }
      return { id: d.id, name: d.name, specialty: d.specialty, imageUrl: d.imageUrl, status, reason, todayAppointments: countMap.get(d.id) ?? 0 };
    });
    return { date: local.date, items };
  }
}
