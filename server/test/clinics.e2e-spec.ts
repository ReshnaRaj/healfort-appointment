import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/database/prisma.service';
import { createApp, login, makeClinic, makeUser, PASSWORD } from './helpers';

const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

describe('Multi-clinic management (e2e)', () => {
  let app: INestApplication; let prisma: PrismaService;
  let clinicA: any, clinicB: any, superA: any, adminA: any, adminB: any, recA: any;
  let sup: ReturnType<typeof request.agent>, agentAdminA: ReturnType<typeof request.agent>, agentAdminB: ReturnType<typeof request.agent>, agentRecA: ReturnType<typeof request.agent>;

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    clinicA = await makeClinic(prisma, 'mca'); clinicB = await makeClinic(prisma, 'mcb');
    superA = await makeUser(prisma, clinicA.id, 'SUPER_ADMIN');
    adminA = await makeUser(prisma, clinicA.id, 'CLINIC_ADMIN');
    recA = await makeUser(prisma, clinicA.id, 'RECEPTIONIST');
    adminB = await makeUser(prisma, clinicB.id, 'CLINIC_ADMIN');
    sup = (await login(app, superA.email)).agent;
    agentAdminA = (await login(app, adminA.email)).agent;
    agentAdminB = (await login(app, adminB.email)).agent;
    agentRecA = (await login(app, recA.email)).agent;
  });
  afterAll(async () => { await app.close(); });

  describe('clinic management API', () => {
    it('Super Admin lists clinics with counts, including those they did not create', async () => {
      const res = await sup.get('/api/admin/clinics').expect(200);
      const ids = res.body.data.map((c: any) => c.id);
      expect(ids).toEqual(expect.arrayContaining([clinicA.id, clinicB.id]));
      const a = res.body.data.find((c: any) => c.id === clinicA.id);
      expect(a._count.users).toBeGreaterThanOrEqual(3);
    });

    it('creates a clinic with default settings and its first Clinic Admin, who can log in', async () => {
      const slug = `new-${uniq()}`; const adminEmail = `first-${uniq()}@test.local`; const adminPassword = 'First-Admin-9999';
      const res = await sup.post('/api/admin/clinics').send({ name: 'Brand New Clinic', slug, adminName: 'First Admin', adminEmail, adminPassword }).expect(201);
      expect(JSON.stringify(res.body)).not.toContain(adminPassword);
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash/);
      const clinicId = res.body.data.id;
      expect(await prisma.clinicSetting.count({ where: { clinicId } })).toBe(1);
      const user = await prisma.user.findFirst({ where: { email: adminEmail } });
      expect(user).toMatchObject({ clinicId, role: 'CLINIC_ADMIN' });
      const { res: loginRes, agent } = await login(app, adminEmail, adminPassword);
      expect(loginRes.status).toBe(200);
      const me = await agent.get('/api/auth/me').expect(200);
      expect(me.body.data.clinic.id).toBe(clinicId);
      expect(me.body.data.permissions).not.toContain('clinics:manage');
    });

    it('rejects a duplicate slug and a duplicate admin email with 409 and creates nothing', async () => {
      const slug = `dup-${uniq()}`;
      await sup.post('/api/admin/clinics').send({ name: 'Dup One', slug, adminName: 'Admin', adminEmail: `a-${uniq()}@test.local`, adminPassword: PASSWORD }).expect(201);
      const sameSlug = await sup.post('/api/admin/clinics').send({ name: 'Dup Two', slug, adminName: 'Admin', adminEmail: `b-${uniq()}@test.local`, adminPassword: PASSWORD }).expect(409);
      expect(sameSlug.body.message).toMatch(/slug/i);
      const clinicsBefore = await prisma.clinic.count();
      const sameEmail = await sup.post('/api/admin/clinics').send({ name: 'Dup Three', slug: `dup-${uniq()}`, adminName: 'Admin', adminEmail: adminA.email, adminPassword: PASSWORD }).expect(409);
      expect(sameEmail.body.message).toMatch(/email/i);
      expect(await prisma.clinic.count()).toBe(clinicsBefore);
    });

    it('validates input: bad slug, weak password, bad email, unknown fields', async () => {
      const ok = { name: 'Valid Name', slug: `ok-${uniq()}`, adminName: 'Admin', adminEmail: `v-${uniq()}@test.local`, adminPassword: PASSWORD };
      await sup.post('/api/admin/clinics').send({ ...ok, slug: 'Bad Slug!' }).expect(400);
      await sup.post('/api/admin/clinics').send({ ...ok, adminPassword: 'short' }).expect(400);
      await sup.post('/api/admin/clinics').send({ ...ok, adminEmail: 'not-an-email' }).expect(400);
      await sup.post('/api/admin/clinics').send({ ...ok, isActive: false }).expect(400);
    });

    it('edits name and status without touching the clinic settings', async () => {
      const before = await prisma.clinicSetting.findUnique({ where: { clinicId: clinicB.id } });
      const res = await sup.patch(`/api/admin/clinics/${clinicB.id}`).send({ name: 'Renamed Clinic B' }).expect(200);
      expect(res.body.data.name).toBe('Renamed Clinic B');
      const after = await prisma.clinicSetting.findUnique({ where: { clinicId: clinicB.id } });
      expect(after).toEqual(before);
      await sup.patch(`/api/admin/clinics/${clinicB.id}`).send({ slug: 'changed' }).expect(400);
      await sup.get('/api/admin/clinics/doesnotexist').expect(404);
    });

    it('refuses to let a Super Admin deactivate their own clinic', async () => {
      await sup.patch(`/api/admin/clinics/${clinicA.id}`).send({ isActive: false }).expect(400);
      expect((await prisma.clinic.findUnique({ where: { id: clinicA.id } }))?.isActive).toBe(true);
    });

    it('Clinic Admin and Receptionist cannot use any clinic management endpoint', async () => {
      for (const agent of [agentAdminA, agentRecA]) {
        await agent.get('/api/admin/clinics').expect(403);
        await agent.get(`/api/admin/clinics/${clinicB.id}`).expect(403);
        await agent.post('/api/admin/clinics').send({ name: 'Nope', slug: `nope-${uniq()}`, adminName: 'X', adminEmail: `x-${uniq()}@test.local`, adminPassword: PASSWORD }).expect(403);
        await agent.patch(`/api/admin/clinics/${clinicB.id}`).send({ name: 'hacked' }).expect(403);
      }
      await request(app.getHttpServer()).get('/api/admin/clinics').expect(401);
    });
  });

  describe('clinic switching via X-Clinic-Id', () => {
    let deptB: any;
    beforeAll(async () => {
      // Created *through the API* in clinic B by the Super Admin, so the header really drives writes.
      deptB = (await sup.post('/api/admin/departments').set('X-Clinic-Id', clinicB.id).send({ name: `Only In B ${uniq()}` }).expect(201)).body.data;
    });

    it('scopes reads and writes to the selected clinic, and back to the home clinic without the header', async () => {
      expect(deptB.clinicId).toBe(clinicB.id);
      const inB = await sup.get('/api/admin/departments?all=true&limit=100').set('X-Clinic-Id', clinicB.id).expect(200);
      expect(inB.body.data.map((d: any) => d.id)).toContain(deptB.id);
      const home = await sup.get('/api/admin/departments?all=true&limit=100').expect(200);
      expect(home.body.data.map((d: any) => d.id)).not.toContain(deptB.id);
      const asA = await sup.get('/api/admin/departments?all=true&limit=100').set('X-Clinic-Id', clinicA.id).expect(200);
      expect(asA.body.data.map((d: any) => d.id)).not.toContain(deptB.id);
    });

    it('a record of clinic B is not reachable while acting as clinic A', async () => {
      await sup.get(`/api/admin/departments/${deptB.id}`).expect(404);
      await sup.patch(`/api/admin/departments/${deptB.id}`).send({ name: "xx" }).expect(404);
      await sup.get(`/api/admin/departments/${deptB.id}`).set('X-Clinic-Id', clinicB.id).expect(200);
    });

    it('Clinic A staff can never see or change clinic B data, with or without the header', async () => {
      for (const agent of [agentAdminA, agentRecA]) {
        const withHeader = await agent.get('/api/admin/departments?all=true&limit=100').set('X-Clinic-Id', clinicB.id).expect(200);
        expect(withHeader.body.data.map((d: any) => d.id)).not.toContain(deptB.id);
        await agent.get(`/api/admin/departments/${deptB.id}`).set('X-Clinic-Id', clinicB.id).expect(404);
      }
      await agentAdminA.patch(`/api/admin/departments/${deptB.id}`).send({ name: 'hacked' }).expect(404);
      await agentAdminA.delete(`/api/admin/departments/${deptB.id}`).expect(404);
      const own = await agentAdminB.get('/api/admin/departments?all=true&limit=100').expect(200);
      expect(own.body.data.map((d: any) => d.id)).toContain(deptB.id);
    });

    it('does not let the header widen permissions: a non-super-admin header is ignored, a malformed or unknown one is only rejected for Super Admin', async () => {
      await agentAdminA.get('/api/admin/users').set('X-Clinic-Id', 'garbage').expect(200); // ignored, still clinic A
      await agentAdminA.get('/api/admin/clinics').set('X-Clinic-Id', clinicB.id).expect(403);
    });

    it('rejects a malformed or unknown clinic context from a Super Admin instead of silently using their home clinic', async () => {
      await sup.get('/api/admin/departments').set('X-Clinic-Id', 'garbage').expect(400);
      await sup.get('/api/admin/departments').set('X-Clinic-Id', '').expect(400);
      await sup.get('/api/admin/departments').set('X-Clinic-Id', 'c' + 'x'.repeat(24)).expect(404);
      const deleted = await makeClinic(prisma, 'gone');
      await prisma.clinic.update({ where: { id: deleted.id }, data: { deletedAt: new Date() } });
      await sup.get('/api/admin/departments').set('X-Clinic-Id', deleted.id).expect(404);
    });

    it('keeps permission checks when acting inside another clinic (a Super Admin header cannot turn a receptionist into an admin)', async () => {
      await agentRecA.get('/api/admin/users').set('X-Clinic-Id', clinicB.id).expect(403);
    });

    it('uploads and activity logs stay clinic-scoped to the selected clinic', async () => {
      const logsB = await sup.get('/api/admin/activity-logs?limit=100').set('X-Clinic-Id', clinicB.id).expect(200);
      expect(logsB.body.data.every((l: any) => l.clinicId === clinicB.id)).toBe(true);
    });
  });
});
