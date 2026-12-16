import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/database/prisma.service';
import { localToUtc, todayLocal } from '../src/common/utils/tz';
import { createApp, login, makeClinic, makeUser } from './helpers';

const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

describe('Dashboard (e2e)', () => {
  let app: INestApplication; let prisma: PrismaService;
  let clinic: any, other: any, admin: any, rec: any, docA: any, otherAdmin: any;
  let d1: any, d2: any, dept1: any, dept2: any, patient: any;
  const today = todayLocal();
  let seq = 0;

  const appt = (doctorId: string, date: string, hhmm: string, status: string, extra: any = {}) => {
    const startsAt = localToUtc(date, hhmm);
    return prisma.appointment.create({
      data: { clinicId: clinic.id, code: `DB-${Date.now()}-${++seq}`, bookingToken: `tok-${Date.now()}-${seq}-${Math.random().toString(36).slice(2)}`, patientId: patient.id, doctorId, startsAt, endsAt: new Date(startsAt.getTime() + 1_200_000), status: status as any, ...extra },
    });
  };
  const pay = (appointmentId: string, amount: number, status: string, date = today) =>
    prisma.payment.create({ data: { clinicId: clinic.id, appointmentId, amount, status: status as any, paidAt: localToUtc(date, '12:00') } });

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    clinic = await makeClinic(prisma, 'db-a'); other = await makeClinic(prisma, 'db-b');
    const a = await makeUser(prisma, clinic.id, 'CLINIC_ADMIN'); const r = await makeUser(prisma, clinic.id, 'RECEPTIONIST');
    const du = await makeUser(prisma, clinic.id, 'DOCTOR'); const o = await makeUser(prisma, other.id, 'CLINIC_ADMIN');
    dept1 = await prisma.department.create({ data: { clinicId: clinic.id, slug: 'cardio', name: 'Cardiology' } });
    dept2 = await prisma.department.create({ data: { clinicId: clinic.id, slug: 'ortho', name: 'Orthopaedics' } });
    d1 = await prisma.doctor.create({ data: { clinicId: clinic.id, slug: 'dr-one', name: 'Dr One', specialty: 'Cardiology', userId: du.id } });
    d2 = await prisma.doctor.create({ data: { clinicId: clinic.id, slug: 'dr-two', name: 'Dr Two', specialty: 'Ortho' } });
    patient = await prisma.patient.create({ data: { clinicId: clinic.id, patientCode: 'P-DB1', fullName: 'Dash Patient', phone: '9000000001', phoneNormalized: '9000000001' } });

    // d1/dept1: today COMPLETED(paid 500), today PENDING, yesterday CANCELLED(refunded 300), 3 days ago COMPLETED(pending pay 200)
    const a1 = await appt(d1.id, today, '10:00', 'COMPLETED', { departmentId: dept1.id });
    await appt(d1.id, today, '10:30', 'PENDING', { departmentId: dept1.id });
    const a3 = await appt(d1.id, addDays(today, -1), '10:00', 'CANCELLED', { departmentId: dept1.id });
    const a4 = await appt(d1.id, addDays(today, -3), '10:00', 'COMPLETED', { departmentId: dept1.id });
    // d2/dept2: today CONFIRMED (paid 1000)
    const a5 = await appt(d2.id, today, '11:00', 'CONFIRMED', { departmentId: dept2.id });
    await pay(a1.id, 500, 'PAID'); await pay(a3.id, 300, 'REFUNDED', addDays(today, -1)); await pay(a4.id, 200, 'PENDING', addDays(today, -3)); await pay(a5.id, 1000, 'PAID');
    // another clinic's data must never leak
    const op = await prisma.patient.create({ data: { clinicId: other.id, patientCode: 'P-OT', fullName: 'Other', phone: '9000000002', phoneNormalized: '9000000002' } });
    const od = await prisma.doctor.create({ data: { clinicId: other.id, slug: 'dr-o', name: 'Dr Other', specialty: 'X' } });
    const ostart = localToUtc(today, '10:00');
    const oa = await prisma.appointment.create({ data: { clinicId: other.id, code: 'OT-1', bookingToken: `tok-o-${Date.now()}`, patientId: op.id, doctorId: od.id, startsAt: ostart, endsAt: new Date(ostart.getTime() + 1_200_000), status: 'COMPLETED' } });
    await prisma.payment.create({ data: { clinicId: other.id, appointmentId: oa.id, amount: 99999, status: 'PAID', paidAt: ostart } });

    admin = (await login(app, a.email)).agent; rec = (await login(app, r.email)).agent; docA = (await login(app, du.email)).agent; otherAdmin = (await login(app, o.email)).agent;
  });
  afterAll(async () => { await app.close(); });

  it('requires authentication', async () => {
    const request = (await import('supertest')).default;
    await request(app.getHttpServer()).get('/api/admin/dashboard/summary').expect(401);
  });

  describe('summary', () => {
    it('counts today (excluding cancelled) and statuses within the range, scoped to the clinic', async () => {
      const s = (await admin.get('/api/admin/dashboard/summary?preset=last7').expect(200)).body.data;
      expect(s.appointments.today).toBe(3);
      expect(s.appointments).toMatchObject({ total: 5, pending: 1, confirmed: 1, completed: 2, cancelled: 1 });
      expect(s.doctors).toBe(2); expect(s.departments).toBe(2);
      expect(s.patients.total).toBe(1);
    });
    it('"today" and "yesterday" presets use the clinic-local day', async () => {
      const t = (await admin.get('/api/admin/dashboard/summary?preset=today').expect(200)).body.data;
      expect(t.appointments.total).toBe(3);
      const y = (await admin.get('/api/admin/dashboard/summary?preset=yesterday').expect(200)).body.data;
      expect(y.appointments.total).toBe(1); expect(y.appointments.cancelled).toBe(1);
    });
    it('supports custom ranges and rejects invalid ones', async () => {
      const f = addDays(today, -3), t = addDays(today, -3);
      const s = (await admin.get(`/api/admin/dashboard/summary?preset=custom&from=${f}&to=${t}`).expect(200)).body.data;
      expect(s.appointments.total).toBe(1);
      await admin.get(`/api/admin/dashboard/summary?preset=custom&from=${t}`).expect(400);
      await admin.get(`/api/admin/dashboard/summary?preset=custom&from=${today}&to=${addDays(today, -1)}`).expect(400);
      await admin.get(`/api/admin/dashboard/summary?preset=custom&from=2020-01-01&to=2022-01-01`).expect(400);
      await admin.get('/api/admin/dashboard/summary?preset=bogus').expect(400);
      await admin.get('/api/admin/dashboard/summary?preset=custom&from=nope&to=nope').expect(400);
    });
    it('filters by doctor and by department', async () => {
      const a = (await admin.get(`/api/admin/dashboard/summary?preset=last7&doctorId=${d2.id}`).expect(200)).body.data;
      expect(a.appointments.total).toBe(1); expect(a.appointments.confirmed).toBe(1);
      const b = (await admin.get(`/api/admin/dashboard/summary?preset=last7&departmentId=${dept1.id}`).expect(200)).body.data;
      expect(b.appointments.total).toBe(4);
    });
    it('revenue counts only PAID payments (refunded and pending excluded)', async () => {
      const s = (await admin.get('/api/admin/dashboard/summary?preset=last7').expect(200)).body.data;
      expect(s.revenue.today).toBe(1500); expect(s.revenue.range).toBe(1500); expect(s.revenue.week).toBe(1500);
      const d = (await admin.get(`/api/admin/dashboard/summary?preset=last7&doctorId=${d1.id}`).expect(200)).body.data;
      expect(d.revenue.range).toBe(500);
    });
    it('hides revenue from roles without reports:read', async () => {
      const s = (await rec.get('/api/admin/dashboard/summary?preset=last7').expect(200)).body.data;
      expect(s.revenue).toBeNull();
      await rec.get('/api/admin/dashboard/revenue?preset=last7').expect(403);
    });
  });

  describe('statistics & revenue series', () => {
    it('returns a zero-filled daily series that sums to the total, and status distribution', async () => {
      const s = (await admin.get('/api/admin/dashboard/appointment-statistics?preset=last7').expect(200)).body.data;
      expect(s.series).toHaveLength(7);
      expect(s.series.reduce((a: number, x: any) => a + x.total, 0)).toBe(5);
      expect(s.series[6]).toMatchObject({ label: today, total: 3, completed: 1, cancelled: 0 });
      expect(s.completedVsCancelled).toEqual({ completed: 2, cancelled: 1 });
      expect(Object.fromEntries(s.statusDistribution.map((x: any) => [x.status, x.count]))).toMatchObject({ COMPLETED: 2, PENDING: 1, CONFIRMED: 1, CANCELLED: 1 });
      expect(s.registrations).toHaveLength(6);
      expect(s.registrations[5].count).toBe(1);
    });
    it('groups by week and month without losing counts', async () => {
      for (const group of ['week', 'month']) {
        const s = (await admin.get(`/api/admin/dashboard/appointment-statistics?preset=last30&group=${group}`).expect(200)).body.data;
        expect(s.series.reduce((a: number, x: any) => a + x.total, 0)).toBe(5);
        expect(s.series.length).toBeLessThan(8);
      }
    });
    it('revenue series sums PAID only and respects filters', async () => {
      const r = (await admin.get('/api/admin/dashboard/revenue?preset=last7').expect(200)).body.data;
      expect(r.total).toBe(1500); expect(r.series).toHaveLength(7); expect(r.series[6].amount).toBe(1500);
      const f = (await admin.get(`/api/admin/dashboard/revenue?preset=last7&departmentId=${dept2.id}`).expect(200)).body.data;
      expect(f.total).toBe(1000);
    });
  });

  describe('lists & widgets', () => {
    it('today list contains only this clinic\'s appointments with patient/doctor details', async () => {
      const r = (await admin.get('/api/admin/dashboard/appointments').expect(200)).body.data;
      expect(r.today).toHaveLength(4 - 1);
      expect(r.today[0]).toMatchObject({ patient: { fullName: 'Dash Patient' }, doctor: { name: expect.any(String) } });
      expect(r.today.every((a: any) => a.code.startsWith('DB-'))).toBe(true);
      expect(r.upcoming.every((a: any) => ['PENDING', 'CONFIRMED'].includes(a.status))).toBe(true);
    });
    it('doctor availability reports leave and inactive doctors', async () => {
      await prisma.doctorLeave.create({ data: { clinicId: clinic.id, doctorId: d2.id, startsAt: localToUtc(today, '00:00'), endsAt: localToUtc(addDays(today, 1), '00:00'), fullDay: true } });
      const r = (await admin.get('/api/admin/dashboard/doctor-availability').expect(200)).body.data;
      const by = Object.fromEntries(r.items.map((i: any) => [i.name, i]));
      expect(by['Dr Two'].status).toBe('ON_LEAVE');
      expect(by['Dr One'].status).toBe('UNAVAILABLE'); // no sessions configured today
      expect(by['Dr One'].todayAppointments).toBe(2);
      await prisma.doctorSchedule.create({ data: { clinicId: clinic.id, doctorId: d1.id, dayOfWeek: new Date(`${today}T00:00:00Z`).getUTCDay(), startTime: '00:00', endTime: '23:59' } });
      const again = (await admin.get('/api/admin/dashboard/doctor-availability').expect(200)).body.data;
      expect(again.items.find((i: any) => i.name === 'Dr One').status).toBe('AVAILABLE');
    });
    it('recent activities require activity_logs:read and exclude auth/users noise', async () => {
      await prisma.activityLog.createMany({ data: [
        { clinicId: clinic.id, action: 'login', module: 'auth', summary: 'Login' },
        { clinicId: clinic.id, action: 'appointment.created', module: 'appointments', summary: 'Appointment created' },
      ] });
      const r = (await admin.get('/api/admin/dashboard/recent-activities').expect(200)).body.data;
      expect(r.length).toBeGreaterThan(0); expect(r.some((x: any) => x.module === 'auth')).toBe(false);
      await rec.get('/api/admin/dashboard/recent-activities').expect(403);
    });
  });

  describe('role & tenant isolation', () => {
    it('a doctor only sees their own appointments, and cannot widen scope with doctorId', async () => {
      const s = (await docA.get(`/api/admin/dashboard/summary?preset=last7&doctorId=${d2.id}`).expect(200)).body.data;
      expect(s.appointments.total).toBe(4); expect(s.revenue).toBeNull();
      const l = (await docA.get('/api/admin/dashboard/appointments').expect(200)).body.data;
      expect(l.today.every((a: any) => a.doctor.id === d1.id)).toBe(true);
    });
    it('another clinic sees none of this data, and X-Clinic-Id is ignored for non-super-admins', async () => {
      const s = (await otherAdmin.get('/api/admin/dashboard/summary?preset=last7').set('X-Clinic-Id', clinic.id).expect(200)).body.data;
      expect(s.appointments.total).toBe(1); expect(s.revenue.range).toBe(99999); expect(s.doctors).toBe(1);
      const r = (await otherAdmin.get('/api/admin/dashboard/revenue?preset=today').expect(200)).body.data;
      expect(r.total).toBe(99999);
    });
  });
});
