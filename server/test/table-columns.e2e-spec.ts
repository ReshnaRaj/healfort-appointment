import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/database/prisma.service';
import { createApp, login, makeClinic, makeUser } from './helpers';

type Agent = ReturnType<typeof request.agent>;

describe('Customisable table column names (e2e)', () => {
  let app: INestApplication; let prisma: PrismaService;
  let clinicA: any, clinicB: any;
  let adminA: Agent, adminB: Agent, recA: Agent, doctorA: Agent, sup: Agent;

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    clinicA = await makeClinic(prisma, 'tca'); clinicB = await makeClinic(prisma, 'tcb');
    adminA = (await login(app, (await makeUser(prisma, clinicA.id, 'CLINIC_ADMIN')).email)).agent;
    recA = (await login(app, (await makeUser(prisma, clinicA.id, 'RECEPTIONIST')).email)).agent;
    doctorA = (await login(app, (await makeUser(prisma, clinicA.id, 'DOCTOR')).email)).agent;
    adminB = (await login(app, (await makeUser(prisma, clinicB.id, 'CLINIC_ADMIN')).email)).agent;
    sup = (await login(app, (await makeUser(prisma, clinicA.id, 'SUPER_ADMIN')).email)).agent;
  });
  afterAll(async () => { await app.close(); });

  const get = (agent: Agent) => agent.get('/api/admin/table-columns');
  const put = (agent: Agent, table: string, labels: Record<string, unknown>) => agent.put(`/api/admin/table-columns/${table}`).send({ labels });

  it('requires authentication', async () => {
    await request(app.getHttpServer()).get('/api/admin/table-columns').expect(401);
    await request(app.getHttpServer()).put('/api/admin/table-columns/appointments').send({ labels: { id: 'x' } }).expect(401);
  });

  it('starts empty: no rows means "use the built-in names"', async () => {
    expect((await get(adminA).expect(200)).body.data).toEqual({});
  });

  it('saves names and returns them again later (persistence)', async () => {
    const res = await put(adminA, 'appointments', { patientName: 'Client', doctorName: 'Consultant' }).expect(200);
    expect(res.body.data.labels).toEqual({ patientName: 'Client', doctorName: 'Consultant' });
    // a brand-new session (fresh login = what a page refresh sees) gets them from the database
    const { agent: fresh } = await login(app, (await prisma.user.findFirst({ where: { clinicId: clinicA.id, role: 'CLINIC_ADMIN' } }))!.email);
    expect((await get(fresh).expect(200)).body.data).toEqual({ appointments: { patientName: 'Client', doctorName: 'Consultant' } });
    expect(await prisma.tableColumnLabel.count({ where: { clinicId: clinicA.id } })).toBe(2);
  });

  it('every role of the clinic sees the names, so all pages stay consistent', async () => {
    for (const agent of [recA, doctorA, adminA]) {
      expect((await get(agent).expect(200)).body.data.appointments.patientName).toBe('Client');
    }
  });

  it('updates in place, never duplicating rows, and trims/cleans the text', async () => {
    await put(adminA, 'appointments', { patientName: '  <b>Customer</b>   Name  ' }).expect(200);
    const data = (await get(adminA)).body.data;
    expect(data.appointments.patientName).toBe('Customer Name');
    expect(await prisma.tableColumnLabel.count({ where: { clinicId: clinicA.id, tableKey: 'appointments', columnKey: 'patientName' } })).toBe(1);
  });

  it('null or empty text resets a single column and leaves the others', async () => {
    await put(adminA, 'appointments', { patientName: null }).expect(200);
    expect((await get(adminA)).body.data.appointments).toEqual({ doctorName: 'Consultant' });
    await put(adminA, 'appointments', { doctorName: '   ' }).expect(200);
    expect((await get(adminA)).body.data.appointments).toBeUndefined();
  });

  it('DELETE resets a whole table but only that table', async () => {
    await put(adminA, 'patients', { name: 'Client', phone: 'Mobile' }).expect(200);
    await put(adminA, 'doctors', { specialty: 'Field' }).expect(200);
    const res = await adminA.delete('/api/admin/table-columns/patients').expect(200);
    expect(res.body.data.removed).toBe(2);
    expect((await get(adminA)).body.data).toEqual({ doctors: { specialty: 'Field' } });
  });

  describe('permissions', () => {
    it('reading is open to the clinic\'s staff, but changing needs settings:write', async () => {
      for (const agent of [recA, doctorA]) {
        await put(agent, 'appointments', { patientName: 'Hacked' }).expect(403);
        await agent.delete('/api/admin/table-columns/appointments').expect(403);
      }
      expect(JSON.stringify((await get(adminA)).body.data)).not.toContain('Hacked');
    });
  });

  describe('validation', () => {
    it('rejects bad table keys, bad column keys and non-object bodies', async () => {
      await put(adminA, 'Bad_Table', { a: 'x' }).expect(400);
      await put(adminA, 'a'.repeat(61), { a: 'x' }).expect(400);
      await put(adminA, 'ok-table', { 'bad key!': 'x' }).expect(400);
      await put(adminA, 'ok-table', { '1starts': 'x' }).expect(400);
      await put(adminA, 'ok-table', { __proto__x: 'x' }).expect(400);
      await adminA.put('/api/admin/table-columns/ok-table').send({ labels: 'nope' }).expect(400);
      await adminA.put('/api/admin/table-columns/ok-table').send({}).expect(400);
      await adminA.put('/api/admin/table-columns/ok-table').send({ labels: { a: 'x' }, clinicId: clinicB.id }).expect(400); // unknown field
      await put(adminA, 'ok-table', {}).expect(400);
    });
    it('rejects over-long or non-text names and too many columns at once', async () => {
      await put(adminA, 'ok-table', { a: 'x'.repeat(41) }).expect(400);
      await put(adminA, 'ok-table', { a: 123 }).expect(400);
      await put(adminA, 'ok-table', Object.fromEntries(Array.from({ length: 101 }, (_, i) => [`c${i}`, 'x']))).expect(400);
      expect((await get(adminA)).body.data['ok-table']).toBeUndefined();
    });
    it('accepts exactly 40 characters and non-English text', async () => {
      await put(adminA, 'ok-table', { a: 'x'.repeat(40), b: 'രോഗി' }).expect(200);
      expect((await get(adminA)).body.data['ok-table']).toEqual({ a: 'x'.repeat(40), b: 'രോഗി' });
    });
    it('a failed request changes nothing (all-or-nothing)', async () => {
      await put(adminA, 'atomic', { good: 'Fine', bad: 'y'.repeat(41) }).expect(400);
      expect((await get(adminA)).body.data.atomic).toBeUndefined();
    });
  });

  describe('clinic isolation', () => {
    it('another clinic neither sees nor can overwrite these names, and gets its own', async () => {
      await put(adminA, 'users', { email: 'Login' }).expect(200);
      expect((await get(adminB)).body.data.users).toBeUndefined();
      await put(adminB, 'users', { email: 'Mail' }).expect(200);
      expect((await get(adminA)).body.data.users).toEqual({ email: 'Login' });
      expect((await get(adminB)).body.data.users).toEqual({ email: 'Mail' });
      await adminB.delete('/api/admin/table-columns/users').expect(200);
      expect((await get(adminA)).body.data.users).toEqual({ email: 'Login' });
    });
    it('a clinic admin cannot target another clinic with X-Clinic-Id', async () => {
      await adminB.put('/api/admin/table-columns/leak').set('X-Clinic-Id', clinicA.id).send({ labels: { a: 'x' } }).expect(200);
      expect(await prisma.tableColumnLabel.count({ where: { clinicId: clinicA.id, tableKey: 'leak' } })).toBe(0);
      expect(await prisma.tableColumnLabel.count({ where: { clinicId: clinicB.id, tableKey: 'leak' } })).toBe(1);
    });
    it('a Super Admin acting inside a clinic reads and writes that clinic\'s names', async () => {
      await sup.put('/api/admin/table-columns/services').set('X-Clinic-Id', clinicB.id).send({ labels: { price: 'Fee' } }).expect(200);
      expect((await get(adminB)).body.data.services).toEqual({ price: 'Fee' });
      expect((await get(adminA)).body.data.services).toBeUndefined();
      expect((await sup.get('/api/admin/table-columns').set('X-Clinic-Id', clinicB.id)).body.data.services).toEqual({ price: 'Fee' });
    });
  });

  it('is audited, and removing a clinic removes its names', async () => {
    const logs = await prisma.activityLog.findMany({ where: { clinicId: clinicA.id, module: 'settings', action: { startsWith: 'table_columns.' } } });
    expect(logs.length).toBeGreaterThan(0);
    const doomed = await makeClinic(prisma, 'doomed');
    await prisma.tableColumnLabel.create({ data: { clinicId: doomed.id, tableKey: 't', columnKey: 'c', label: 'L' } });
    await prisma.activityLog.deleteMany({ where: { clinicId: doomed.id } });
    await prisma.clinicSetting.deleteMany({ where: { clinicId: doomed.id } });
    await prisma.clinic.delete({ where: { id: doomed.id } });
    expect(await prisma.tableColumnLabel.count({ where: { clinicId: doomed.id } })).toBe(0);
  });
});
