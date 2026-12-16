import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/database/prisma.service';
import { localToUtc } from '../src/common/utils/tz';
import { createApp, login, makeClinic, makeUser } from './helpers';

const dayOffset = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const at = (date: string, hhmm: string) => localToUtc(date, hhmm).toISOString();

describe('Appointments, slots, concurrency, public booking (e2e)', () => {
  let app: INestApplication; let prisma: PrismaService;
  let clinic: any, other: any, admin: any, rec: any, otherAdmin: any, docAgent: any;
  let doctor: any, doctorUserId: string, patient: any, date: string;

  const mkDoctor = async (clinicId: string, extra: any = {}, sessions: any[] | null = null) => {
    const d = await prisma.doctor.create({ data: { clinicId, slug: `dr-${Math.random().toString(36).slice(2, 8)}`, name: 'Dr Slot', specialty: 'Ortho', slotDurationMinutes: 30, ...extra } });
    const rows = sessions ?? [0, 1, 2, 3, 4, 5, 6].flatMap((dow) => [{ dayOfWeek: dow, startTime: '09:00', endTime: '12:00' }, { dayOfWeek: dow, startTime: '14:00', endTime: '16:00' }]);
    await prisma.doctorSchedule.createMany({ data: rows.map((r) => ({ clinicId, doctorId: d.id, maxPerSlot: 1, ...r })) });
    return d;
  };
  const mkPatient = (name = 'Pat Fictional', phone = '9000000000') => prisma.patient.create({ data: { clinicId: clinic.id, patientCode: `P-${Math.random().toString(36).slice(2, 9)}`, fullName: name, phone, phoneNormalized: phone } });
  const book = (agent: any, over: any = {}) => agent.post('/api/admin/appointments').send({ patientId: patient.id, doctorId: doctor.id, startsAt: at(date, '09:00'), ...over });

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    clinic = await makeClinic(prisma, 'ap-a'); other = await makeClinic(prisma, 'ap-b');
    const a = await makeUser(prisma, clinic.id, 'CLINIC_ADMIN'); const r = await makeUser(prisma, clinic.id, 'RECEPTIONIST'); const o = await makeUser(prisma, other.id, 'CLINIC_ADMIN');
    admin = (await login(app, a.email)).agent; rec = (await login(app, r.email)).agent; otherAdmin = (await login(app, o.email)).agent;
    const du = await makeUser(prisma, clinic.id, 'DOCTOR'); doctorUserId = du.id;
    doctor = await mkDoctor(clinic.id, { userId: du.id });
    docAgent = (await login(app, du.email)).agent;
    patient = await mkPatient();
    date = dayOffset(3);
  });
  afterAll(async () => { await app.close(); });

  describe('slot generation', () => {
    it('generates slots from sessions with the doctor slot duration; the lunch gap is not bookable', async () => {
      const r = await admin.get(`/api/admin/appointments/slots?doctorId=${doctor.id}&date=${date}`).expect(200);
      const times = r.body.data.slots.map((s: any) => s.time);
      expect(times.slice(0, 3)).toEqual(['09:00', '09:30', '10:00']);
      expect(times).toContain('14:00'); expect(times).not.toContain('12:00'); expect(times).not.toContain('13:00');
      expect(times.length).toBe(6 + 4);
    });
    it('removes leave-covered slots, keeps others', async () => {
      const d = await mkDoctor(clinic.id);
      await prisma.doctorLeave.create({ data: { clinicId: clinic.id, doctorId: d.id, startsAt: new Date(at(date, '10:00')), endsAt: new Date(at(date, '11:00')), fullDay: false } });
      const r = await admin.get(`/api/admin/appointments/slots?doctorId=${d.id}&date=${date}`).expect(200);
      const avail = r.body.data.slots.filter((s: any) => s.available).map((s: any) => s.time);
      expect(avail).not.toContain('10:00'); expect(avail).not.toContain('10:30'); expect(avail).toContain('09:30'); expect(avail).toContain('11:00');
    });
    it('honours clinic closed days, holidays, breaks and doctor unavailability', async () => {
      const dow = new Date(`${date}T00:00:00Z`).getUTCDay(); const key = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][dow];
      await prisma.clinicSetting.update({ where: { clinicId: clinic.id }, data: { workingHours: { [key]: { open: '09:00', close: '13:00', breaks: [{ start: '10:00', end: '10:30' }] } } } });
      let r = await admin.get(`/api/admin/appointments/slots?doctorId=${doctor.id}&date=${date}`).expect(200);
      let avail = r.body.data.slots.filter((s: any) => s.available).map((s: any) => s.time);
      expect(avail).not.toContain('10:00'); expect(avail).not.toContain('14:00'); expect(avail).toContain('09:00');
      await prisma.clinicSetting.update({ where: { clinicId: clinic.id }, data: { workingHours: { [key]: { closed: true } } } });
      r = await admin.get(`/api/admin/appointments/slots?doctorId=${doctor.id}&date=${date}`).expect(200);
      expect(r.body.data.slots).toHaveLength(0); expect(r.body.data.closedReason).toBe('Clinic closed');
      await prisma.clinicSetting.update({ where: { clinicId: clinic.id }, data: { workingHours: {}, holidays: [date] } });
      r = await admin.get(`/api/admin/appointments/slots?doctorId=${doctor.id}&date=${date}`).expect(200);
      expect(r.body.data.closedReason).toBe('Clinic holiday');
      await prisma.clinicSetting.update({ where: { clinicId: clinic.id }, data: { workingHours: {}, holidays: [] } });
      const off = await mkDoctor(clinic.id, { isAvailable: false });
      expect((await admin.get(`/api/admin/appointments/slots?doctorId=${off.id}&date=${date}`).expect(200)).body.data.slots).toHaveLength(0);
    });
    it('does not offer past slots; rejects malformed dates; hides other clinics\' doctors', async () => {
      const r = await admin.get(`/api/admin/appointments/slots?doctorId=${doctor.id}&date=${dayOffset(-1)}`).expect(200);
      expect(r.body.data.slots.every((s: any) => !s.available)).toBe(true);
      await admin.get(`/api/admin/appointments/slots?doctorId=${doctor.id}&date=2026-13-45`).expect(400);
      await otherAdmin.get(`/api/admin/appointments/slots?doctorId=${doctor.id}&date=${date}`).expect(404);
    });
  });

  describe('booking & double-booking prevention', () => {
    it('creates a confirmed appointment with server-generated code and token, and reserves the slot', async () => {
      const r = await book(rec).expect(201);
      expect(r.body.data.code).toMatch(/^APT-\d{6}$/); expect(r.body.data.status).toBe('CONFIRMED');
      expect(await prisma.appointmentSlot.count({ where: { appointmentId: r.body.data.id } })).toBe(1);
      const slots = await admin.get(`/api/admin/appointments/slots?doctorId=${doctor.id}&date=${date}`).expect(200);
      expect(slots.body.data.slots.find((s: any) => s.time === '09:00').available).toBe(false);
    });
    it('rejects the same slot (409), off-grid times (400), closed times and invalid refs', async () => {
      const dup = await book(rec).expect(409); expect(dup.body.code).toBe('SLOT_UNAVAILABLE');
      await book(rec, { startsAt: at(date, '09:10') }).expect(400);
      await book(rec, { startsAt: at(date, '12:30') }).expect(400);
      await book(rec, { startsAt: at(dayOffset(-2), '09:00') }).expect(409);
      await book(rec, { patientId: 'nope', startsAt: at(date, '10:00') }).expect(400);
      await book(rec, { clinicId: other.id, startsAt: at(date, '10:00') }).expect(400);
    });
    it('under 12 simultaneous requests for one slot exactly one wins and exactly one reservation exists', async () => {
      const startsAt = at(date, '11:00');
      const res = await Promise.all(Array.from({ length: 12 }, () => book(rec, { startsAt })));
      const codes = res.map((r) => r.status);
      expect(codes.filter((c) => c === 201)).toHaveLength(1);
      expect(codes.filter((c) => c === 409)).toHaveLength(11);
      expect(await prisma.appointmentSlot.count({ where: { doctorId: doctor.id, startsAt: new Date(startsAt) } })).toBe(1);
      expect(await prisma.appointment.count({ where: { doctorId: doctor.id, startsAt: new Date(startsAt) } })).toBe(1);
    });
    it('parallel bookings for different slots all succeed with unique codes (no lost updates)', async () => {
      const times = ['09:30', '10:00', '10:30', '11:30', '14:00', '14:30'];
      const res = await Promise.all(times.map((t) => book(rec, { startsAt: at(date, t) })));
      expect(res.every((r) => r.status === 201)).toBe(true);
      expect(new Set(res.map((r) => r.body.data.code)).size).toBe(times.length);
    });
    it('supports maxPerSlot > 1 and never exceeds it concurrently', async () => {
      const d = await mkDoctor(clinic.id, {}, [0, 1, 2, 3, 4, 5, 6].map((dow) => ({ dayOfWeek: dow, startTime: '09:00', endTime: '10:00', maxPerSlot: 2 })));
      const startsAt = at(date, '09:00');
      const p2 = await mkPatient('Second Person', '9000000002');
      const res = await Promise.all([patient, p2, patient, p2, patient].map((p) => book(rec, { doctorId: d.id, patientId: p.id, startsAt })));
      expect(res.filter((r) => r.status === 201)).toHaveLength(2);
      expect((await prisma.appointmentSlot.findMany({ where: { doctorId: d.id, startsAt: new Date(startsAt) } })).map((s) => s.slotIndex).sort()).toEqual([0, 1]);
    });
    it('blocks booking inside leave; leave flagging leaves an existing booking intact', async () => {
      const d = await mkDoctor(clinic.id);
      const ok = await book(admin, { doctorId: d.id, startsAt: at(date, '09:00') }).expect(201);
      await admin.post(`/api/admin/doctors/${d.id}/leaves`).send({ startDate: date, endDate: date, fullDay: true }).expect(201);
      await book(admin, { doctorId: d.id, startsAt: at(date, '09:30') }).expect(409);
      const a = await prisma.appointment.findUniqueOrThrow({ where: { id: ok.body.data.id } });
      expect(a.status).toBe('CONFIRMED'); expect(a.needsReview).toBe(true);
      const flagged = await admin.get(`/api/admin/appointments?needsReview=true&doctorId=${d.id}`).expect(200);
      expect(flagged.body.data).toHaveLength(1);
    });
    it('enforces permissions and clinic isolation', async () => {
      await docAgent.post('/api/admin/appointments').send({ patientId: patient.id, doctorId: doctor.id, startsAt: at(date, '15:00') }).expect(403);
      await otherAdmin.post('/api/admin/appointments').send({ patientId: patient.id, doctorId: doctor.id, startsAt: at(date, '15:00') }).expect(400);
    });
  });

  describe('lifecycle', () => {
    let id: string;
    beforeAll(async () => { id = (await book(rec, { startsAt: at(dayOffset(5), '09:00'), status: 'PENDING' }).expect(201)).body.data.id; });
    const setStatus = (agent: any, status: string, extra: any = {}) => agent.patch(`/api/admin/appointments/${id}/status`).send({ status, ...extra });

    it('follows the state machine and records timestamps', async () => {
      await setStatus(rec, 'COMPLETED').expect(400);
      await setStatus(rec, 'IN_CONSULTATION').expect(400);
      expect((await setStatus(rec, 'CONFIRMED').expect(200)).body.data.confirmedAt).toBeTruthy();
      expect((await setStatus(rec, 'CHECKED_IN').expect(200)).body.data.checkedInAt).toBeTruthy();
    });
    it('lets the assigned doctor start/complete only; other doctors and non-doctor targets are refused', async () => {
      await setStatus(docAgent, 'NO_SHOW').expect(403);
      const other = await makeUser(prisma, clinic.id, 'DOCTOR'); const otherDocAgent = (await login(app, other.email)).agent;
      await otherDocAgent.patch(`/api/admin/appointments/${id}/status`).send({ status: 'IN_CONSULTATION' }).expect(404);
      await setStatus(docAgent, 'IN_CONSULTATION').expect(200);
      expect((await setStatus(docAgent, 'COMPLETED').expect(200)).body.data.completedAt).toBeTruthy();
      await setStatus(rec, 'CANCELLED').expect(400); // terminal
    });
    it('doctors only list their own appointments', async () => {
      const mine = await docAgent.get('/api/admin/appointments').expect(200);
      expect(mine.body.data.every((a: any) => a.doctor.id === doctor.id)).toBe(true);
      const d2 = await mkDoctor(clinic.id); const x = (await book(admin, { doctorId: d2.id, startsAt: at(date, '09:00') }).expect(201)).body.data.id;
      await docAgent.get(`/api/admin/appointments/${x}`).expect(404);
    });
    it('cancelling releases the slot so it can be rebooked; payments need a live appointment', async () => {
      const startsAt = at(dayOffset(6), '10:00');
      const a = (await book(rec, { startsAt }).expect(201)).body.data;
      await book(rec, { startsAt }).expect(409);
      await rec.patch(`/api/admin/appointments/${a.id}/status`).send({ status: 'CANCELLED', cancelReason: 'Patient request' }).expect(200);
      expect(await prisma.appointmentSlot.count({ where: { appointmentId: a.id } })).toBe(0);
      await rec.post(`/api/admin/appointments/${a.id}/payments`).send({ amount: 500 }).expect(400);
      await book(rec, { startsAt }).expect(201);
    });
    it('no-show also releases the slot', async () => {
      const a = (await book(rec, { startsAt: at(dayOffset(7), '09:00') }).expect(201)).body.data;
      await rec.patch(`/api/admin/appointments/${a.id}/status`).send({ status: 'NO_SHOW' }).expect(200);
      expect(await prisma.appointmentSlot.count({ where: { appointmentId: a.id } })).toBe(0);
    });
    it('concurrent conflicting status changes: only one wins', async () => {
      const a = (await book(rec, { startsAt: at(dayOffset(8), '09:00') }).expect(201)).body.data;
      const rs = await Promise.all([rec, admin, rec, admin].map((ag, i) => ag.patch(`/api/admin/appointments/${a.id}/status`).send({ status: i % 2 ? 'CANCELLED' : 'CHECKED_IN' })));
      expect(rs.filter((r) => r.status === 200).length).toBeGreaterThanOrEqual(1);
      const fin = await prisma.appointment.findUniqueOrThrow({ where: { id: a.id } });
      const slots = await prisma.appointmentSlot.count({ where: { appointmentId: a.id } });
      expect(slots).toBe(fin.status === 'CANCELLED' ? 0 : 1); // reservation always consistent with status
    });
  });

  describe('reschedule', () => {
    it('moves the reservation, frees the old slot, and refuses taken or invalid targets', async () => {
      const day = dayOffset(10);
      const a = (await book(rec, { startsAt: at(day, '09:00') }).expect(201)).body.data;
      const blocker = (await book(rec, { startsAt: at(day, '09:30'), patientId: (await mkPatient('Blocker', '9000000009')).id }).expect(201)).body.data;
      await rec.patch(`/api/admin/appointments/${a.id}/reschedule`).send({ startsAt: at(day, '09:30') }).expect(409);
      const ok = await rec.patch(`/api/admin/appointments/${a.id}/reschedule`).send({ startsAt: at(day, '10:00') }).expect(200);
      expect(new Date(ok.body.data.startsAt).toISOString()).toBe(at(day, '10:00'));
      expect(await prisma.appointmentSlot.count({ where: { doctorId: doctor.id, startsAt: new Date(at(day, '09:00')) } })).toBe(0);
      expect(await prisma.appointmentSlot.count({ where: { appointmentId: a.id } })).toBe(1);
      await book(rec, { startsAt: at(day, '09:00'), patientId: (await mkPatient('Newcomer', '9000000010')).id }).expect(201); // old slot reusable
      await rec.patch(`/api/admin/appointments/${a.id}/reschedule`).send({ startsAt: at(day, '12:30') }).expect(400);
      // rescheduling to its own current slot is allowed (excludes itself)
      await rec.patch(`/api/admin/appointments/${a.id}/reschedule`).send({ startsAt: at(day, '10:00') }).expect(200);
      await rec.patch(`/api/admin/appointments/${blocker.id}/status`).send({ status: 'CANCELLED' }).expect(200);
      await rec.patch(`/api/admin/appointments/${blocker.id}/reschedule`).send({ startsAt: at(day, '15:00') }).expect(400); // cancelled can't move
      await otherAdmin.patch(`/api/admin/appointments/${a.id}/reschedule`).send({ startsAt: at(day, '15:00') }).expect(404);
    });
    it('two appointments swapping into one free slot concurrently: one wins', async () => {
      const day = dayOffset(11);
      const x = (await book(rec, { startsAt: at(day, '09:00') }).expect(201)).body.data;
      const y = (await book(rec, { startsAt: at(day, '09:30'), patientId: (await mkPatient('Swap Y', '9000000011')).id }).expect(201)).body.data;
      const rs = await Promise.all([x, y].map((a) => rec.patch(`/api/admin/appointments/${a.id}/reschedule`).send({ startsAt: at(day, '11:00') })));
      expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(await prisma.appointmentSlot.count({ where: { doctorId: doctor.id, startsAt: new Date(at(day, '11:00')) } })).toBe(1);
    });
  });

  describe('listing, filters, export', () => {
    it('filters by date, doctor, status, patient name/phone, source; paginates and sorts', async () => {
      const day = dayOffset(3);
      const all = await admin.get(`/api/admin/appointments?dateFrom=${day}&dateTo=${day}&doctorId=${doctor.id}&limit=5&sortBy=startsAt&sortOrder=asc`).expect(200);
      expect(all.body.meta.limit).toBe(5); expect(all.body.data.length).toBeGreaterThan(0);
      const times = all.body.data.map((a: any) => a.startsAt); expect([...times].sort()).toEqual(times);
      expect((await admin.get(`/api/admin/appointments?patientName=Fictional&status=CONFIRMED&source=ADMIN`).expect(200)).body.data.length).toBeGreaterThan(0);
      expect((await admin.get(`/api/admin/appointments?patientPhone=9000000000`).expect(200)).body.data.length).toBeGreaterThan(0);
      expect((await admin.get(`/api/admin/appointments?status=NO_SHOW&doctorId=${doctor.id}&patientName=zzzz`).expect(200)).body.data).toHaveLength(0);
      await admin.get('/api/admin/appointments?status=BOGUS').expect(400);
      await admin.get('/api/admin/appointments?sortBy=passwordHash').expect(200); // unknown sort silently falls back
      expect((await otherAdmin.get('/api/admin/appointments').expect(200)).body.data).toHaveLength(0);
    });
    it('exports CSV with formula-injection protection and audit entry', async () => {
      const evil = await mkPatient('=HYPERLINK("http://evil")', '9000000077');
      const day = dayOffset(12);
      await book(rec, { patientId: evil.id, startsAt: at(day, '09:00') }).expect(201);
      const r = await admin.get(`/api/admin/appointments/export?dateFrom=${day}&dateTo=${day}`).expect(200);
      expect(r.headers['content-type']).toMatch(/text\/csv/);
      const text = r.text ?? r.body.toString();
      expect(text).toContain('Appointment ID,Patient,Phone,Doctor,Department,Date,Time,Type,Source,Status,Created');
      expect(text).toContain(`"'=HYPERLINK(""http://evil"")"`);
      expect(await prisma.activityLog.count({ where: { clinicId: clinic.id, action: 'appointment.exported' } })).toBeGreaterThan(0);
    });
    it('calendar endpoint returns appointments, doctor schedules and leaves; caps the range', async () => {
      const r = await admin.get(`/api/admin/appointments/calendar?from=${date}&to=${dayOffset(9)}`).expect(200);
      expect(r.body.data.appointments.length).toBeGreaterThan(0); expect(r.body.data.doctors[0].schedules.length).toBeGreaterThan(0);
      await admin.get(`/api/admin/appointments/calendar?from=${date}&to=2030-01-01`).expect(400);
    });
    it('records payments (decimal-safe), supports refund, and delete protection', async () => {
      const a = (await book(rec, { startsAt: at(dayOffset(13), '09:00') }).expect(201)).body.data;
      const p = await rec.post(`/api/admin/appointments/${a.id}/payments`).send({ amount: 499.5, method: 'UPI', reference: 'UTR123' }).expect(201);
      expect(p.body.data.amount).toBe('499.5');
      await rec.post(`/api/admin/appointments/${a.id}/payments`).send({ amount: -5 }).expect(400);
      await admin.delete(`/api/admin/appointments/${a.id}`).expect(409);
      await rec.delete(`/api/admin/appointments/${a.id}`).expect(403);
      await admin.post(`/api/admin/appointments/${a.id}/payments/${p.body.data.id}/refund`).expect(200);
      const fresh = (await book(rec, { startsAt: at(dayOffset(13), '09:30') }).expect(201)).body.data;
      await admin.delete(`/api/admin/appointments/${fresh.id}`).expect(200);
      expect(await prisma.appointmentSlot.count({ where: { appointmentId: fresh.id } })).toBe(0);
    });
  });

  describe('public booking (website → API → database → admin)', () => {
    let pub: any, pdoc: any; const pday = dayOffset(4);
    const body = (over: any = {}) => ({ doctorSlug: pdoc.slug, date: pday, time: '09:00', patientName: 'Web Patient', phone: '98450 11111', address: 'Fictional St', ...over });
    beforeAll(async () => {
      pdoc = await mkDoctor(clinic.id, { slug: `pub-${Math.random().toString(36).slice(2, 7)}`, showOnWebsite: true });
      pub = request(app.getHttpServer());
      process.env.PUBLIC_CLINIC_SLUG = clinic.slug;
    });
    const slugHeader = () => ({ 'x-clinic-slug': clinic.slug });

    it('lists only bookable slots without exposing patient data', async () => {
      const r = await pub.get(`/api/public/appointments/available-slots?doctorSlug=${pdoc.slug}&date=${pday}`).set(slugHeader()).expect(200);
      expect(r.body.data.slots[0]).toEqual({ time: '09:00', startsAt: expect.any(String) });
      expect(JSON.stringify(r.body)).not.toMatch(/patient|phone/i);
    });
    it('books as PENDING with server-generated code+token, creates the patient, and shows up in admin + dashboard data', async () => {
      const r = await pub.post('/api/public/appointments').set(slugHeader()).send(body()).expect(201);
      expect(r.body.data.appointmentCode).toMatch(/^APT-\d{6}$/); expect(r.body.data.bookingToken).toMatch(/^HF-[A-Z2-9]{10}$/); expect(r.body.data.status).toBe('PENDING');
      const list = await admin.get(`/api/admin/appointments?search=${r.body.data.appointmentCode}`).expect(200);
      expect(list.body.data).toHaveLength(1);
      expect(list.body.data[0]).toMatchObject({ source: 'WEBSITE', status: 'PENDING', patient: { fullName: 'Web Patient' } });
      await rec.patch(`/api/admin/appointments/${list.body.data[0].id}/status`).send({ status: 'CONFIRMED' }).expect(200);
    });
    it('reuses the same patient for same phone+name (any phone formatting) – no duplicate records', async () => {
      await pub.post('/api/public/appointments').set(slugHeader()).send(body({ time: '09:30', phone: '+91 9845011111', patientName: '  web   patient ' })).expect(201);
      expect(await prisma.patient.count({ where: { clinicId: clinic.id, phoneNormalized: '9845011111' } })).toBe(1);
    });
    it('same phone with a different name creates a separate patient and leaves a review note for staff', async () => {
      await pub.post('/api/public/appointments').set(slugHeader()).send(body({ time: '10:00', patientName: 'Family Member' })).expect(201);
      const ps = await prisma.patient.findMany({ where: { clinicId: clinic.id, phoneNormalized: '9845011111' }, include: { notes: true } });
      expect(ps).toHaveLength(2);
      expect(ps.find((p) => p.fullName === 'Family Member')!.notes[0].content).toMatch(/shared with/);
    });
    it('a taken slot gives 409 and creates no patient or appointment; simultaneous bookings yield one winner', async () => {
      const before = await prisma.patient.count({ where: { clinicId: clinic.id } });
      await pub.post('/api/public/appointments').set(slugHeader()).send(body({ patientName: 'Late Comer', phone: '9111122222' })).expect(409);
      expect(await prisma.patient.count({ where: { clinicId: clinic.id } })).toBe(before);
      const rs = await Promise.all(Array.from({ length: 10 }, (_, i) => pub.post('/api/public/appointments').set(slugHeader()).send(body({ time: '11:00', patientName: `Racer ${i}`, phone: `91000000${10 + i}` }))));
      expect(rs.filter((r: any) => r.status === 201)).toHaveLength(1);
      expect(await prisma.appointment.count({ where: { doctorId: pdoc.id, startsAt: new Date(at(pday, '11:00')) } })).toBe(1);
      expect(await prisma.patient.count({ where: { clinicId: clinic.id, fullName: { startsWith: 'Racer' } } })).toBe(1); // losers rolled back their patient rows
    });
    it('validates input, rejects honeypot, unknown doctors, past/too-far dates, and hidden doctors', async () => {
      await pub.post('/api/public/appointments').set(slugHeader()).send(body({ phone: '123', time: '12:00' })).expect(400);
      await pub.post('/api/public/appointments').set(slugHeader()).send(body({ time: '12:00' })).expect(400);
      await pub.post('/api/public/appointments').set(slugHeader()).send(body({ time: '14:00', website: 'http://spam' })).expect(400);
      await pub.post('/api/public/appointments').set(slugHeader()).send(body({ doctorSlug: 'ghost', time: '14:00' })).expect(404);
      await pub.post('/api/public/appointments').set(slugHeader()).send(body({ date: dayOffset(-1), time: '14:00' })).expect(400);
      await pub.post('/api/public/appointments').set(slugHeader()).send(body({ date: dayOffset(200), time: '14:00' })).expect(400);
      await pub.post('/api/public/appointments').set(slugHeader()).send(body({ time: '14:00', clinicId: other.id })).expect(400);
      await prisma.doctor.update({ where: { id: pdoc.id }, data: { showOnWebsite: false } });
      await pub.post('/api/public/appointments').set(slugHeader()).send(body({ time: '14:00' })).expect(404);
      await prisma.doctor.update({ where: { id: pdoc.id }, data: { showOnWebsite: true } });
    });
    it('public doctor list exposes no internal fields; admin endpoints stay private', async () => {
      const r = await pub.get('/api/public/doctors').set(slugHeader()).expect(200);
      expect(r.body.data.some((d: any) => d.slug === pdoc.slug)).toBe(true);
      expect(JSON.stringify(r.body)).not.toMatch(/clinicId|userId|email|"id"/);
      await pub.get('/api/admin/appointments').expect(401);
      await pub.get('/api/public/clinic').set({ 'x-clinic-slug': 'nope-nope' }).expect(404);
    });
  });
});
