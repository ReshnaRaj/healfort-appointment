import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/database/prisma.service';
import { createApp, login, makeClinic, makeUser } from './helpers';

describe('Doctors, schedules, leave, patients, uploads (e2e)', () => {
  let app: INestApplication; let prisma: PrismaService;
  let clinicA: any, clinicB: any, adminA: any, recA: any, adminB: any, docUser: any;
  let admin: any, rec: any, adminBAgent: any;
  let dept: any;

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    clinicA = await makeClinic(prisma, 'dp-a'); clinicB = await makeClinic(prisma, 'dp-b');
    adminA = await makeUser(prisma, clinicA.id, 'CLINIC_ADMIN'); recA = await makeUser(prisma, clinicA.id, 'RECEPTIONIST');
    adminB = await makeUser(prisma, clinicB.id, 'CLINIC_ADMIN');
    docUser = await makeUser(prisma, clinicA.id, 'DOCTOR');
    admin = (await login(app, adminA.email)).agent; rec = (await login(app, recA.email)).agent; adminBAgent = (await login(app, adminB.email)).agent;
    dept = await prisma.department.create({ data: { clinicId: clinicA.id, slug: 'ortho', name: 'Orthopaedic' } });
  });
  afterAll(async () => { await app.close(); });

  const mkDoctor = (agent: any, body: any = {}) => agent.post('/api/admin/doctors').send({ name: 'Dr Test Person', specialty: 'Ortho', ...body });

  describe('doctors', () => {
    it('creates with generated unique slugs, department link and decimal fee', async () => {
      const a = await mkDoctor(admin, { departmentIds: [dept.id], consultationFee: 500.5, slotDurationMinutes: 20 }).expect(201);
      const b = await mkDoctor(admin).expect(201);
      expect(a.body.data.slug).toBe('dr-test-person'); expect(b.body.data.slug).toBe('dr-test-person-2');
      const got = await admin.get(`/api/admin/doctors/${a.body.data.id}`).expect(200);
      expect(got.body.data.departments.map((d: any) => d.name)).toEqual(['Orthopaedic']);
      expect(Number(got.body.data.consultationFee)).toBe(500.5);
    });
    it('preserves an explicit slug and rejects duplicates / bad refs / bad image urls', async () => {
      await mkDoctor(admin, { slug: 'dr-amal-raj' }).expect(201);
      await mkDoctor(admin, { slug: 'dr-amal-raj' }).expect(409);
      await mkDoctor(admin, { departmentIds: ['nope'] }).expect(400);
      await mkDoctor(admin, { imageUrl: 'javascript:alert(1)' }).expect(400);
    });
    it('enforces permissions: receptionist can read but not write', async () => {
      await rec.get('/api/admin/doctors').expect(200);
      await mkDoctor(rec).expect(403);
    });
    it('isolates clinics', async () => {
      const d = (await mkDoctor(admin).expect(201)).body.data;
      await adminBAgent.get(`/api/admin/doctors/${d.id}`).expect(404);
      await adminBAgent.patch(`/api/admin/doctors/${d.id}`).send({ name: 'x y' }).expect(404);
      await adminBAgent.delete(`/api/admin/doctors/${d.id}`).expect(404);
      const list = await adminBAgent.get('/api/admin/doctors').expect(200);
      expect(list.body.data.find((x: any) => x.id === d.id)).toBeUndefined();
    });
    it('creates a linked doctor login that has doctor permissions only', async () => {
      const email = `doclogin-${Date.now()}@test.local`;
      const d = (await mkDoctor(admin, { loginEmail: email, loginPassword: 'Doctor-Pass-123' }).expect(201)).body.data;
      const { agent } = await login(app, email, 'Doctor-Pass-123');
      const me = await agent.get('/api/auth/me').expect(200);
      expect(me.body.data.role).toBe('DOCTOR'); expect(me.body.data.doctor.id).toBe(d.id);
      await agent.post('/api/admin/doctors').send({ name: 'Nope Nope', specialty: 'x' }).expect(403);
    });
    it('searches, filters and paginates', async () => {
      const r = await admin.get('/api/admin/doctors?search=Test Person&limit=5').expect(200);
      expect(r.body.data.length).toBeGreaterThan(0);
      expect(r.body.data.every((d: any) => d.name.includes('Test Person'))).toBe(true);
      expect(r.body.meta.limit).toBe(5);
      const byDept = await admin.get(`/api/admin/doctors?departmentId=${dept.id}`).expect(200);
      expect(byDept.body.data.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('schedules', () => {
    let doctorId: string;
    beforeAll(async () => { doctorId = (await mkDoctor(admin, { name: 'Dr Schedule Test' }).expect(201)).body.data.id; });

    it('sets multiple sessions per day and reads them back ordered', async () => {
      const sessions = [
        { dayOfWeek: 1, startTime: '14:00', endTime: '17:00' }, { dayOfWeek: 1, startTime: '09:00', endTime: '13:00' },
        { dayOfWeek: 2, startTime: '09:00', endTime: '13:00', maxPerSlot: 2 },
      ];
      await admin.patch(`/api/admin/doctors/${doctorId}/schedules`).send({ sessions }).expect(200);
      const r = await admin.get(`/api/admin/doctors/${doctorId}/schedules`).expect(200);
      expect(r.body.data.map((s: any) => `${s.dayOfWeek}@${s.startTime}`)).toEqual(['1@09:00', '1@14:00', '2@09:00']);
    });
    it('rejects overlapping, inverted and malformed sessions', async () => {
      const bad = (sessions: any[]) => admin.patch(`/api/admin/doctors/${doctorId}/schedules`).send({ sessions }).expect(400);
      await bad([{ dayOfWeek: 1, startTime: '09:00', endTime: '12:00' }, { dayOfWeek: 1, startTime: '11:00', endTime: '14:00' }]);
      await bad([{ dayOfWeek: 1, startTime: '12:00', endTime: '09:00' }]);
      await bad([{ dayOfWeek: 9, startTime: '09:00', endTime: '10:00' }]);
      await bad([{ dayOfWeek: 1, startTime: '9am', endTime: '10:00' }]);
    });
    it('POST appends and refuses overlap with existing sessions', async () => {
      await admin.post(`/api/admin/doctors/${doctorId}/schedules`).send({ sessions: [{ dayOfWeek: 3, startTime: '10:00', endTime: '12:00' }] }).expect(201);
      await admin.post(`/api/admin/doctors/${doctorId}/schedules`).send({ sessions: [{ dayOfWeek: 3, startTime: '11:00', endTime: '13:00' }] }).expect(400);
    });
    it('receptionist cannot change schedules', async () => {
      await rec.patch(`/api/admin/doctors/${doctorId}/schedules`).send({ sessions: [] }).expect(403);
    });
  });

  describe('leave + appointment flagging + deletion guard', () => {
    let doctorId: string, patientId: string, apptId: string;
    const day = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);

    beforeAll(async () => {
      doctorId = (await mkDoctor(admin, { name: 'Dr Leave Test' }).expect(201)).body.data.id;
      const p = await prisma.patient.create({ data: { clinicId: clinicA.id, patientCode: `PAT-L${Date.now()}`, fullName: 'Leave Patient', phone: '9000000001', phoneNormalized: '9000000001' } });
      patientId = p.id;
      const startsAt = new Date(`${day}T04:30:00.000Z`); // 10:00 IST
      const a = await prisma.appointment.create({ data: { clinicId: clinicA.id, code: `T-${Date.now()}`, bookingToken: `tok${Date.now()}`, patientId, doctorId, startsAt, endsAt: new Date(startsAt.getTime() + 900_000), status: 'CONFIRMED' } });
      apptId = a.id;
    });

    it('rejects invalid ranges', async () => {
      await admin.post(`/api/admin/doctors/${doctorId}/leaves`).send({ startDate: day, endDate: '2000-01-01', fullDay: true }).expect(400);
      await admin.post(`/api/admin/doctors/${doctorId}/leaves`).send({ startDate: day, endDate: day, fullDay: false }).expect(400);
      await admin.post(`/api/admin/doctors/${doctorId}/leaves`).send({ startDate: day, endDate: day, fullDay: false, startTime: '12:00', endTime: '11:00' }).expect(400);
    });
    it('partial leave that misses the appointment does not flag it', async () => {
      const r = await admin.post(`/api/admin/doctors/${doctorId}/leaves`).send({ startDate: day, endDate: day, fullDay: false, startTime: '14:00', endTime: '16:00' }).expect(201);
      expect(r.body.data.affectedAppointments).toBe(0);
      await admin.delete(`/api/admin/doctors/${doctorId}/leaves/${r.body.data.leave.id}`).expect(200);
    });
    it('full-day leave flags (not cancels) the confirmed appointment; deleting leave unflags', async () => {
      const r = await admin.post(`/api/admin/doctors/${doctorId}/leaves`).send({ startDate: day, endDate: day, fullDay: true, reason: 'Conference' }).expect(201);
      expect(r.body.data.affectedAppointments).toBe(1);
      let a = await prisma.appointment.findUniqueOrThrow({ where: { id: apptId } });
      expect(a.needsReview).toBe(true); expect(a.status).toBe('CONFIRMED');
      await admin.patch(`/api/admin/doctors/${doctorId}/leaves/${r.body.data.leave.id}`).send({ startDate: day, endDate: day, fullDay: false, startTime: '15:00', endTime: '16:00' }).expect(200);
      a = await prisma.appointment.findUniqueOrThrow({ where: { id: apptId } });
      expect(a.needsReview).toBe(false);
      const again = await admin.post(`/api/admin/doctors/${doctorId}/leaves`).send({ startDate: day, endDate: day, fullDay: true }).expect(201);
      expect((await prisma.appointment.findUniqueOrThrow({ where: { id: apptId } })).needsReview).toBe(true);
      await admin.delete(`/api/admin/doctors/${doctorId}/leaves/${again.body.data.leave.id}`).expect(200);
      expect((await prisma.appointment.findUniqueOrThrow({ where: { id: apptId } })).needsReview).toBe(false);
    });
    it('other clinic cannot touch the leave', async () => {
      const l = (await admin.post(`/api/admin/doctors/${doctorId}/leaves`).send({ startDate: day, endDate: day, fullDay: true }).expect(201)).body.data.leave;
      await adminBAgent.delete(`/api/admin/doctors/${doctorId}/leaves/${l.id}`).expect(404);
    });
    it('refuses to delete a doctor with upcoming appointments but allows deactivation', async () => {
      const r = await admin.delete(`/api/admin/doctors/${doctorId}`).expect(409);
      expect(r.body.code).toBe('HAS_APPOINTMENTS');
      await admin.patch(`/api/admin/doctors/${doctorId}`).send({ isActive: false }).expect(200);
    });
    it('lists the doctor\'s appointments', async () => {
      const r = await admin.get(`/api/admin/doctors/${doctorId}/appointments?scope=upcoming`).expect(200);
      expect(r.body.data.map((x: any) => x.id)).toContain(apptId);
    });
    it('deletes a doctor without appointments (soft)', async () => {
      const d = (await mkDoctor(admin, { name: 'Dr Remove Me' }).expect(201)).body.data;
      await admin.delete(`/api/admin/doctors/${d.id}`).expect(200);
      await admin.get(`/api/admin/doctors/${d.id}`).expect(404);
      expect((await prisma.doctor.findUnique({ where: { id: d.id } }))?.deletedAt).not.toBeNull();
    });
  });

  describe('patients', () => {
    let pid: string;
    const body = { fullName: 'Asha Fictional', phone: '+91 98765 43210', gender: 'FEMALE', dateOfBirth: '1990-05-01' };

    it('registers with sequential code and normalised phone; flags duplicates', async () => {
      const r = await rec.post('/api/admin/patients').send(body).expect(201);
      pid = r.body.data.id;
      expect(r.body.data.patientCode).toMatch(/^PAT-\d{6}$/);
      expect((await prisma.patient.findUniqueOrThrow({ where: { id: pid } })).phoneNormalized).toBe('9876543210');
      const dup = await rec.post('/api/admin/patients').send({ ...body, phone: '9876543210' }).expect(409);
      expect(dup.body.code).toBe('DUPLICATE_PATIENT');
      await rec.post('/api/admin/patients').send({ ...body, phone: '9876543210', allowDuplicate: true }).expect(201);
    });
    it('generates unique codes under concurrent registration', async () => {
      const rs = await Promise.all(Array.from({ length: 8 }, (_, i) => rec.post('/api/admin/patients').send({ fullName: `Parallel ${i}`, phone: `90000000${10 + i}` })));
      expect(rs.every((r) => r.status === 201)).toBe(true);
      expect(new Set(rs.map((r) => r.body.data.patientCode)).size).toBe(8);
    });
    it('validates input', async () => {
      await rec.post('/api/admin/patients').send({ fullName: 'A', phone: '1' }).expect(400);
      await rec.post('/api/admin/patients').send({ ...body, phone: '9111111111', clinicId: clinicB.id }).expect(400);
    });
    it('hides medical data from receptionists and blocks them writing it', async () => {
      await rec.post('/api/admin/patients').send({ fullName: 'Med Test', phone: '9222222222', allergies: 'penicillin' }).expect(403);
      await rec.patch(`/api/admin/patients/${pid}/medical`).send({ allergies: 'x' }).expect(403);
      const g = await rec.get(`/api/admin/patients/${pid}`).expect(200);
      expect(g.body.data).not.toHaveProperty('medicalHistory'); expect(g.body.data).not.toHaveProperty('allergies');
    });
    it('lets clinic admin record medical data, and audits viewing it without logging content', async () => {
      await admin.patch(`/api/admin/patients/${pid}/medical`).send({ allergies: 'Penicillin', medicalHistory: 'Fictional knee surgery 2020' }).expect(200);
      const g = await admin.get(`/api/admin/patients/${pid}`).expect(200);
      expect(g.body.data.allergies).toBe('Penicillin');
      const logs = await prisma.activityLog.findMany({ where: { clinicId: clinicA.id, entityId: pid, action: { startsWith: 'patient.medical' } } });
      expect(logs.map((l) => l.action)).toEqual(expect.arrayContaining(['patient.medical_updated', 'patient.medical_viewed']));
      expect(JSON.stringify(logs)).not.toMatch(/Penicillin|knee/);
    });
    it('searches by name, phone digits and code; filters by gender', async () => {
      expect((await rec.get('/api/admin/patients?search=Asha').expect(200)).body.data.length).toBeGreaterThan(0);
      expect((await rec.get('/api/admin/patients?search=98765').expect(200)).body.data.length).toBeGreaterThan(0);
      expect((await rec.get('/api/admin/patients?gender=MALE&search=Asha').expect(200)).body.data.length).toBe(0);
    });
    it('isolates clinics', async () => {
      await adminBAgent.get(`/api/admin/patients/${pid}`).expect(404);
      await adminBAgent.patch(`/api/admin/patients/${pid}`).send({ fullName: 'Hacked Name' }).expect(404);
      await adminBAgent.post(`/api/admin/patients/${pid}/notes`).send({ content: 'x' }).expect(404);
      expect((await adminBAgent.get('/api/admin/patients').expect(200)).body.data.find((p: any) => p.id === pid)).toBeUndefined();
    });
    it('adds and lists internal notes with author, and audits access', async () => {
      await rec.post(`/api/admin/patients/${pid}/notes`).send({ content: 'Prefers morning slots' }).expect(201);
      const n = await rec.get(`/api/admin/patients/${pid}/notes`).expect(200);
      expect(n.body.data[0].author.name).toBeTruthy(); expect(n.body.data[0].content).toBe('Prefers morning slots');
      expect(await prisma.activityLog.count({ where: { entityId: pid, action: 'patient.notes_viewed' } })).toBeGreaterThan(0);
    });
    it('doctor only sees patients they have treated; can add visits for themselves', async () => {
      const dd = (await mkDoctor(admin, { name: 'Dr Scoped', loginEmail: `scoped-${Date.now()}@test.local`, loginPassword: 'Doctor-Pass-123' }).expect(201)).body.data;
      const email = (await prisma.user.findUniqueOrThrow({ where: { id: dd.userId } })).email;
      const { agent: doc } = await login(app, email, 'Doctor-Pass-123');
      await doc.get(`/api/admin/patients/${pid}`).expect(404);
      expect((await doc.get('/api/admin/patients').expect(200)).body.data.length).toBe(0);
      const startsAt = new Date(Date.now() + 86_400_000);
      await prisma.appointment.create({ data: { clinicId: clinicA.id, code: `S-${Date.now()}`, bookingToken: `st${Date.now()}`, patientId: pid, doctorId: dd.id, startsAt, endsAt: new Date(startsAt.getTime() + 900_000) } });
      const g = await doc.get(`/api/admin/patients/${pid}`).expect(200);
      expect(g.body.data.allergies).toBe('Penicillin'); // doctors hold patients:medical
      await doc.post(`/api/admin/patients/${pid}/visits`).send({ doctorId: dd.id, consultationNotes: 'Fictional notes', followUpDate: '2027-01-10' }).expect(201);
      await doc.post(`/api/admin/patients/${pid}/visits`).send({ doctorId: 'someone-else' }).expect(403);
      await doc.patch(`/api/admin/patients/${pid}`).send({ fullName: 'Doctor Edit' }).expect(403);
      await rec.post(`/api/admin/patients/${pid}/visits`).send({ doctorId: dd.id }).expect(403);
      const v = await doc.get(`/api/admin/patients/${pid}/visits`).expect(200);
      expect(v.body.data[0].consultationNotes).toBe('Fictional notes');
      const vr = await admin.get(`/api/admin/patients/${pid}/visits`).expect(200); // clinic admin holds medical too
      expect(vr.body.data.length).toBe(1);
    });
    it('deactivates instead of deleting', async () => {
      const p = (await rec.post('/api/admin/patients').send({ fullName: 'Deactivate Me', phone: '9333333333' }).expect(201)).body.data;
      await rec.delete(`/api/admin/patients/${p.id}`).expect(200);
      expect((await prisma.patient.findUniqueOrThrow({ where: { id: p.id } })).isActive).toBe(false);
      expect((await rec.get('/api/admin/patients?isActive=false&search=Deactivate').expect(200)).body.data.length).toBe(1);
    });
  });

  describe('uploads', () => {
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
    it('accepts real images, serves them, rejects fakes and oversize files', async () => {
      const ok = await admin.post('/api/admin/uploads/image').attach('file', png, { filename: 'x.png', contentType: 'image/png' }).expect(201);
      expect(ok.body.data.url).toMatch(/^\/api\/uploads\/[a-f0-9]{32}\.png$/);
      await admin.get(ok.body.data.url).expect(200);
      await admin.post('/api/admin/uploads/image').attach('file', Buffer.from('<script>alert(1)</script>'), { filename: 'x.png', contentType: 'image/png' }).expect(400);
      await admin.post('/api/admin/uploads/image').attach('file', Buffer.concat([png, Buffer.alloc(3 * 1024 * 1024)]), { filename: 'big.png', contentType: 'image/png' }).expect(413);
      await rec.post('/api/admin/uploads/image').attach('file', png, { filename: 'x.png', contentType: 'image/png' }).expect(403);
    });
  });
});
