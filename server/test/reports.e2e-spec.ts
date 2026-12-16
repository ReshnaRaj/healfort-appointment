import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/database/prisma.service';
import { ActivityLogsService } from '../src/activity-logs/activity-logs.service';
import { localToUtc, todayLocal } from '../src/common/utils/tz';
import { createApp, login, makeClinic, makeUser } from './helpers';

const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

describe('Reports & activity logs (e2e)', () => {
  let app: INestApplication; let prisma: PrismaService;
  let clinic: any, other: any, admin: any, rec: any, docAgent: any, otherAdmin: any;
  let d1: any, d2: any, dept1: any, dept2: any, p1: any, p2: any, p3: any;
  const T = todayLocal();
  let seq = 0;

  const appt = (patientId: string, doctorId: string, departmentId: string, date: string, status: string) => {
    const startsAt = localToUtc(date, '10:00');
    return prisma.appointment.create({ data: { clinicId: clinic.id, code: `RP-${Date.now()}-${++seq}`, bookingToken: `rt-${Date.now()}-${seq}-${Math.random().toString(36).slice(2)}`, patientId, doctorId, departmentId, startsAt, endsAt: new Date(+startsAt + 1_200_000), status: status as any } });
  };
  const pay = (appointmentId: string | null, amount: number, status: string, method: string, date = T) =>
    prisma.payment.create({ data: { clinicId: clinic.id, appointmentId, amount, status: status as any, method: method as any, paidAt: localToUtc(date, '12:00') } });
  const rep = (a: any, type: string, qs = '') => a.get(`/api/admin/reports/${type}?preset=last7${qs}`);

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    clinic = await makeClinic(prisma, 'rp-a'); other = await makeClinic(prisma, 'rp-b');
    const a = await makeUser(prisma, clinic.id, 'CLINIC_ADMIN'); const r = await makeUser(prisma, clinic.id, 'RECEPTIONIST');
    const du = await makeUser(prisma, clinic.id, 'DOCTOR'); const o = await makeUser(prisma, other.id, 'CLINIC_ADMIN');
    await prisma.userPermissionOverride.create({ data: { userId: du.id, permission: 'reports:read', granted: true } });
    dept1 = await prisma.department.create({ data: { clinicId: clinic.id, slug: 'cardio', name: 'Cardiology' } });
    dept2 = await prisma.department.create({ data: { clinicId: clinic.id, slug: 'ortho', name: 'Orthopaedics' } });
    d1 = await prisma.doctor.create({ data: { clinicId: clinic.id, slug: 'dr-one', name: 'Dr One', specialty: 'c', userId: du.id } });
    d2 = await prisma.doctor.create({ data: { clinicId: clinic.id, slug: 'dr-two', name: 'Dr Two', specialty: 'o' } });
    const mkP = (code: string, extra: any) => prisma.patient.create({ data: { clinicId: clinic.id, patientCode: code, fullName: `Pat ${code}`, phone: `9${Math.floor(Math.random() * 1e9)}`.slice(0, 10), phoneNormalized: `${Math.random()}`.slice(2, 12), ...extra } });
    p1 = await mkP('RP1', { gender: 'FEMALE', createdAt: new Date(Date.now() - 30 * 86_400_000) });
    p2 = await mkP('RP2', { gender: 'MALE' });
    p3 = await mkP('RP3', { gender: 'FEMALE', dateOfBirth: new Date('1990-06-15') });

    await appt(p1.id, d1.id, dept1.id, addDays(T, -10), 'COMPLETED');                 // before the 7-day range → makes p1 "returning"
    const a1 = await appt(p1.id, d1.id, dept1.id, T, 'COMPLETED');
    const a2 = await appt(p2.id, d1.id, dept1.id, addDays(T, -1), 'COMPLETED');
    await appt(p2.id, d1.id, dept1.id, addDays(T, -2), 'CANCELLED');
    await appt(p1.id, d1.id, dept1.id, addDays(T, -3), 'NO_SHOW');
    await appt(p2.id, d1.id, dept1.id, T, 'PENDING');
    const a6 = await appt(p1.id, d2.id, dept2.id, T, 'COMPLETED');
    await appt(p3.id, d2.id, dept2.id, addDays(T, -5), 'CONFIRMED');
    await pay(a1.id, 500, 'PAID', 'CASH'); await pay(a2.id, 300, 'PAID', 'UPI', addDays(T, -1)); await pay(a2.id, 200, 'REFUNDED', 'CARD_POS', addDays(T, -1));
    await pay(a6.id, 1000, 'PAID', 'CASH'); await pay(null, 100, 'PAID', 'CASH'); await pay(a1.id, 50, 'PENDING', 'CASH');

    // another clinic's money must never leak in
    const od = await prisma.doctor.create({ data: { clinicId: other.id, slug: 'dr-o', name: 'Dr Other', specialty: 'x' } });
    const op = await prisma.patient.create({ data: { clinicId: other.id, patientCode: 'OP1', fullName: 'Other P', phone: '9000000099', phoneNormalized: '9000000099' } });
    const os = localToUtc(T, '10:00'); const oa = await prisma.appointment.create({ data: { clinicId: other.id, code: 'OR-1', bookingToken: `ot-${Date.now()}`, patientId: op.id, doctorId: od.id, startsAt: os, endsAt: new Date(+os + 1_200_000), status: 'COMPLETED' } });
    await prisma.payment.create({ data: { clinicId: other.id, appointmentId: oa.id, amount: 77777, status: 'PAID', paidAt: os } });

    admin = (await login(app, a.email)).agent; rec = (await login(app, r.email)).agent; docAgent = (await login(app, du.email)).agent; otherAdmin = (await login(app, o.email)).agent;
  });
  afterAll(async () => { await app.close(); });

  describe('appointments report', () => {
    it('computes totals, statuses and rates; daily series sums to the total', async () => {
      const r = (await rep(admin, 'appointments').expect(200)).body.data;
      expect(r.summary).toMatchObject({ total: 7, completed: 3, cancelled: 1, noShow: 1, open: 2, completionRate: 42.9, cancellationRate: 14.3, noShowRate: 14.3 });
      expect(r.tables.main.rows).toHaveLength(7);
      expect(r.tables.main.rows.reduce((a: number, x: any) => a + x.total, 0)).toBe(7);
      expect(r.tables.main.rows.find((x: any) => x.period === T)).toMatchObject({ total: 3, completed: 2, open: 1 });
      const shares = r.tables.status.rows.reduce((a: number, x: any) => a + x.count, 0); expect(shares).toBe(7);
      expect(r.tables.source.rows.length).toBeGreaterThan(0);
    });
    it('weekly/monthly grouping preserves totals', async () => {
      for (const g of ['week', 'month']) {
        const r = (await rep(admin, 'appointments', `&group=${g}`).expect(200)).body.data;
        expect(r.tables.main.rows.reduce((a: number, x: any) => a + x.total, 0)).toBe(7);
      }
    });
    it('filters by doctor and by department', async () => {
      expect((await rep(admin, 'appointments', `&doctorId=${d2.id}`)).body.data.summary.total).toBe(2);
      expect((await rep(admin, 'appointments', `&departmentId=${dept1.id}`)).body.data.summary.total).toBe(5);
    });
    it('validates ranges and report names', async () => {
      await admin.get('/api/admin/reports/appointments?preset=custom&from=2026-01-01').expect(400);
      await admin.get('/api/admin/reports/appointments?preset=custom&from=2026-02-01&to=2026-01-01').expect(400);
      await admin.get('/api/admin/reports/appointments?preset=custom&from=2020-01-01&to=2023-01-01').expect(400);
      await admin.get('/api/admin/reports/bogus?preset=last7').expect(400);
      await admin.get('/api/admin/reports/appointments?preset=nope').expect(400);
    });
  });

  describe('revenue report', () => {
    it('counts only PAID payments; reports refunds separately; excludes pending and other clinics', async () => {
      const r = (await rep(admin, 'revenue').expect(200)).body.data;
      expect(r.summary).toMatchObject({ totalRevenue: 1900, payments: 4, averagePayment: 475, refundedAmount: 200, refundedCount: 1, currency: 'INR' });
      expect(r.tables.main.rows.reduce((a: number, x: any) => a + x.revenue, 0)).toBe(1900);
      expect(r.tables.main.rows.find((x: any) => x.period === T)).toMatchObject({ revenue: 1600, payments: 3 });
    });
    it('breaks revenue down by method, doctor and department (with an Unassigned bucket)', async () => {
      const r = (await rep(admin, 'revenue').expect(200)).body.data;
      const m = Object.fromEntries(r.tables.method.rows.map((x: any) => [x.name, x.revenue])); expect(m).toEqual({ Cash: 1600, Upi: 300 });
      const d = Object.fromEntries(r.tables.doctor.rows.map((x: any) => [x.name, x.revenue])); expect(d).toEqual({ 'Dr One': 800, 'Dr Two': 1000, Unassigned: 100 });
      const dp = Object.fromEntries(r.tables.department.rows.map((x: any) => [x.name, x.revenue])); expect(dp).toEqual({ Cardiology: 800, Orthopaedics: 1000, Unassigned: 100 });
    });
    it('respects doctor/department filters (unlinked payments drop out)', async () => {
      expect((await rep(admin, 'revenue', `&doctorId=${d1.id}`)).body.data.summary.totalRevenue).toBe(800);
      expect((await rep(admin, 'revenue', `&departmentId=${dept2.id}`)).body.data.summary.totalRevenue).toBe(1000);
    });
  });

  describe('doctors, departments & patients reports', () => {
    it('doctor performance rows', async () => {
      const r = (await rep(admin, 'doctors').expect(200)).body.data;
      const one = r.tables.main.rows.find((x: any) => x.name === 'Dr One');
      expect(one).toMatchObject({ appointments: 5, completed: 2, cancelled: 1, noShow: 1, completionRate: 40, uniquePatients: 2, revenue: 800 });
      expect(r.tables.main.rows.find((x: any) => x.name === 'Dr Two')).toMatchObject({ appointments: 2, completed: 1, revenue: 1000 });
      expect(r.summary).toMatchObject({ appointments: 7, revenue: 1800 });
    });
    it('department rows', async () => {
      const r = (await rep(admin, 'departments').expect(200)).body.data;
      expect(r.tables.main.rows.find((x: any) => x.name === 'Cardiology')).toMatchObject({ appointments: 5, revenue: 800 });
      expect(r.tables.main.rows.find((x: any) => x.name === 'Orthopaedics')).toMatchObject({ appointments: 2, revenue: 1000 });
    });
    it('patient aggregates: new, active, returning, gender and age – and no personal data', async () => {
      const r = (await rep(admin, 'patients').expect(200)).body.data;
      expect(r.summary).toMatchObject({ totalPatients: 3, newPatients: 2, activePatients: 3, returningPatients: 1 });
      const g = Object.fromEntries(r.tables.gender.rows.map((x: any) => [x.name, x.count])); expect(g).toEqual({ Female: 1, Male: 1 });
      const age = Object.fromEntries(r.tables.age.rows.map((x: any) => [x.name, x.count])); expect(age['35–49']).toBe(1); expect(age.Unknown).toBe(1);
      expect(r.tables.main.rows.reduce((a: number, x: any) => a + x.newPatients, 0)).toBe(2);
      expect(JSON.stringify(r)).not.toMatch(/Pat RP|9\d{9}/);
    });
  });

  describe('CSV export', () => {
    it('exports exactly the on-screen table, with a proper filename and BOM', async () => {
      const res = await admin.get(`/api/admin/reports/revenue/export?preset=last7`).expect(200);
      expect(res.headers['content-type']).toContain('text/csv'); expect(res.headers['content-disposition']).toMatch(/attachment; filename="revenue-.*\.csv"/);
      const lines = res.text.replace(/^﻿/, '').trim().split(/\r?\n/);
      expect(lines[0]).toBe('Period,Payments,Revenue (INR)'); expect(lines).toHaveLength(8);
      const sum = lines.slice(1).reduce((a, l) => a + Number(l.split(',')[2]), 0); expect(sum).toBe(1900);
    });
    it('exports secondary tables and rejects unknown ones', async () => {
      const m = await admin.get('/api/admin/reports/revenue/export?preset=last7&table=method').expect(200);
      expect(m.text).toContain('Cash'); expect(m.headers['content-disposition']).toContain('revenue-method-');
      await admin.get('/api/admin/reports/revenue/export?preset=last7&table=nope').expect(400);
      await admin.get('/api/admin/reports/nope/export?preset=last7').expect(400);
    });
    it('neutralises spreadsheet formula injection in exported names', async () => {
      await prisma.doctor.create({ data: { clinicId: other.id, slug: 'evil', name: '=HYPERLINK("http://evil.example","x")', specialty: 'x' } });
      const evil = await prisma.doctor.findFirstOrThrow({ where: { clinicId: other.id, slug: 'evil' } });
      const op = await prisma.patient.findFirstOrThrow({ where: { clinicId: other.id } });
      const s = localToUtc(T, '11:00'); await prisma.appointment.create({ data: { clinicId: other.id, code: 'OR-2', bookingToken: `ot2-${Date.now()}`, patientId: op.id, doctorId: evil.id, startsAt: s, endsAt: new Date(+s + 1_200_000), status: 'COMPLETED' } });
      const res = await otherAdmin.get('/api/admin/reports/doctors/export?preset=last7').expect(200);
      expect(res.text).toContain(`'=HYPERLINK`); expect(res.text).not.toMatch(/(^|,|\n)=HYPERLINK/);
    });
    it('audits every export without storing report data', async () => {
      const logs = await prisma.activityLog.findMany({ where: { clinicId: clinic.id, action: 'report.exported' } });
      expect(logs.length).toBeGreaterThanOrEqual(2);
      expect(JSON.stringify(logs)).not.toMatch(/1900|Dr One/);
    });
  });

  describe('access control & isolation', () => {
    it('requires reports:read; receptionists are refused', async () => {
      await rec.get('/api/admin/reports/appointments?preset=last7').expect(403);
      await rec.get('/api/admin/reports/revenue/export?preset=last7').expect(403);
    });
    it('a doctor granted reports:read still only sees their own numbers', async () => {
      const r = (await rep(docAgent, 'doctors', `&doctorId=${d2.id}`).expect(200)).body.data;
      expect(r.tables.main.rows.map((x: any) => x.name)).toEqual(['Dr One']);
      expect((await rep(docAgent, 'appointments', `&doctorId=${d2.id}`)).body.data.summary.total).toBe(5);
    });
    it('another clinic sees only its own data', async () => {
      const r = (await rep(otherAdmin, 'revenue').expect(200)).body.data;
      expect(r.summary.totalRevenue).toBe(77777);
      const x = (await rep(otherAdmin, 'revenue', '&doctorId=' + d1.id).expect(200)).body.data; expect(x.summary.totalRevenue).toBe(0);
    });
  });

  describe('activity logs', () => {
    beforeAll(async () => {
      const logs = app.get(ActivityLogsService);
      await logs.log({ clinicId: clinic.id, action: 'doctor.updated', module: 'doctors', summary: 'Doctor updated', userName: 'Tester', changes: { fields: ['name'], password: 'hunter2', diagnosis: 'secret', token: 'abc' } });
      await logs.log({ clinicId: clinic.id, action: 'patient.created', module: 'patients', summary: 'Patient created', userName: 'Tester' });
    });
    it('strips credentials and clinical content before persisting', async () => {
      const row = await prisma.activityLog.findFirstOrThrow({ where: { clinicId: clinic.id, action: 'doctor.updated' } });
      expect(row.changes).toEqual({ fields: ['name'] });
    });
    it('lists with module/search/date filters and exposes the module list', async () => {
      const l = (await admin.get('/api/admin/activity-logs?module=doctors&search=updated').expect(200)).body;
      expect(l.data.length).toBeGreaterThan(0); expect(l.data.every((x: any) => x.module === 'doctors')).toBe(true);
      const future = (await admin.get(`/api/admin/activity-logs?from=${new Date(Date.now() + 86_400_000).toISOString()}`).expect(200)).body.data; expect(future).toHaveLength(0);
      const mods = (await admin.get('/api/admin/activity-logs/modules').expect(200)).body.data; expect(mods).toEqual(expect.arrayContaining(['doctors', 'patients']));
      await admin.get('/api/admin/activity-logs?from=garbage').expect(400);
    });
    it('is read-only: audit entries cannot be edited or deleted through the API', async () => {
      const row = await prisma.activityLog.findFirstOrThrow({ where: { clinicId: clinic.id } });
      await admin.delete(`/api/admin/activity-logs/${row.id}`).expect(404);
      await admin.patch(`/api/admin/activity-logs/${row.id}`).send({ summary: 'x' }).expect(404);
    });
    it('exports CSV (itself audited), gated by permission, and tenant-isolated', async () => {
      const res = await admin.get('/api/admin/activity-logs/export?module=patients').expect(200);
      expect(res.headers['content-type']).toContain('text/csv'); expect(res.text).toContain('patient.created'); expect(res.text).not.toContain('hunter2');
      expect(await prisma.activityLog.count({ where: { clinicId: clinic.id, action: 'activity_log.exported' } })).toBe(1);
      await rec.get('/api/admin/activity-logs').expect(403); await rec.get('/api/admin/activity-logs/export').expect(403);
      const o = (await otherAdmin.get('/api/admin/activity-logs?module=patients').expect(200)).body.data; expect(o).toHaveLength(0);
    });
  });
});
