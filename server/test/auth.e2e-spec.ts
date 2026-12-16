import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/database/prisma.service';
import { createApp, login, makeClinic, makeUser, PASSWORD } from './helpers';

describe('Auth, RBAC and clinic isolation (e2e)', () => {
  let app: INestApplication; let prisma: PrismaService;
  let clinicA: any, clinicB: any, adminA: any, recA: any, adminB: any, superA: any;

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    clinicA = await makeClinic(prisma, 'a'); clinicB = await makeClinic(prisma, 'b');
    adminA = await makeUser(prisma, clinicA.id, 'CLINIC_ADMIN');
    recA = await makeUser(prisma, clinicA.id, 'RECEPTIONIST');
    adminB = await makeUser(prisma, clinicB.id, 'CLINIC_ADMIN');
    superA = await makeUser(prisma, clinicA.id, 'SUPER_ADMIN');
  });
  afterAll(async () => { await app.close(); });

  it('rejects wrong credentials and unauthenticated access', async () => {
    const { res } = await login(app, adminA.email, 'nope');
    expect(res.status).toBe(401);
    await request(app.getHttpServer()).get('/api/auth/me').expect(401);
  });

  it('logs in with HttpOnly cookies and returns no tokens in the body', async () => {
    const { res } = await login(app, adminA.email);
    expect(res.status).toBe(200);
    const cookies = (res.headers['set-cookie'] as unknown as string[]) ?? [];
    expect(cookies.some((c) => c.startsWith('access_token=') && /HttpOnly/i.test(c))).toBe(true);
    expect(cookies.some((c) => c.startsWith('refresh_token=') && /HttpOnly/i.test(c))).toBe(true);
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|access_token|eyJ/);
  });

  it('enforces role permissions on the server', async () => {
    const rec = (await login(app, recA.email)).agent;
    await rec.get('/api/admin/users').expect(403);
    const admin = (await login(app, adminA.email)).agent;
    await admin.get('/api/admin/users').expect(200);
    await admin.get('/api/admin/clinics').expect(403);
    const sup = (await login(app, superA.email)).agent;
    await sup.get('/api/admin/clinics').expect(200);
  });

  it('isolates clinics: admin cannot read or edit another clinic\'s users, header override ignored', async () => {
    const admin = (await login(app, adminA.email)).agent;
    await admin.get(`/api/admin/users/${adminB.id}`).expect(404);
    await admin.patch(`/api/admin/users/${adminB.id}`).send({ name: 'hacked' }).expect(404);
    const list = await admin.get('/api/admin/users').set('X-Clinic-Id', clinicB.id).expect(200);
    expect(list.body.data.every((u: any) => u.clinicId === clinicA.id)).toBe(true);
    const sup = (await login(app, superA.email)).agent;
    const asB = await sup.get('/api/admin/users').set('X-Clinic-Id', clinicB.id).expect(200);
    expect(asB.body.data.every((u: any) => u.clinicId === clinicB.id)).toBe(true);
  });

  it('prevents privilege escalation and mass assignment', async () => {
    const admin = (await login(app, adminA.email)).agent;
    await admin.post('/api/admin/users').send({ name: 'Evil', email: `e${Date.now()}@t.local`, role: 'SUPER_ADMIN', password: PASSWORD }).expect(403);
    await admin.post('/api/admin/users').send({ name: 'Evil', email: `f${Date.now()}@t.local`, role: 'DOCTOR', password: PASSWORD, clinicId: clinicB.id }).expect(400);
    await admin.patch(`/api/admin/users/${adminA.id}`).send({ isActive: false }).expect(400);
  });

  it('rotates refresh tokens and revokes the family on reuse', async () => {
    const { agent, res } = await login(app, adminA.email);
    const oldRefresh = (res.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('refresh_token='))!.split(';')[0];
    await agent.post('/api/auth/refresh').expect(200);
    const replay = await request(app.getHttpServer()).post('/api/auth/refresh').set('Cookie', oldRefresh);
    expect(replay.status).toBe(401);
    await agent.post('/api/auth/refresh').expect(401); // family revoked
  });

  it('logout revokes the refresh token', async () => {
    const { agent, res } = await login(app, adminA.email);
    const rt = (res.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('refresh_token='))!.split(';')[0];
    await agent.post('/api/auth/logout').expect(200);
    await request(app.getHttpServer()).post('/api/auth/refresh').set('Cookie', rt).expect(401);
  });

  it('change-password invalidates other sessions; weak passwords rejected', async () => {
    const u = await makeUser(prisma, clinicA.id, 'RECEPTIONIST', 'chg');
    const a = (await login(app, u.email)).agent; const b = (await login(app, u.email)).agent;
    await a.post('/api/auth/change-password').send({ currentPassword: PASSWORD, newPassword: 'short1' }).expect(400);
    await a.post('/api/auth/change-password').send({ currentPassword: 'wrong-password-1', newPassword: 'Brand-New-Pass-99' }).expect(400);
    await new Promise((r) => setTimeout(r, 1100));
    await a.post('/api/auth/change-password').send({ currentPassword: PASSWORD, newPassword: 'Brand-New-Pass-99' }).expect(200);
    await a.get('/api/auth/me').expect(200);   // re-issued cookies
    await b.get('/api/auth/me').expect(401);   // old session dead
    expect((await login(app, u.email)).res.status).toBe(401);
    expect((await login(app, u.email, 'Brand-New-Pass-99')).res.status).toBe(200);
  });

  it('password reset: no enumeration, token single-use', async () => {
    const u = await makeUser(prisma, clinicA.id, 'RECEPTIONIST', 'rst');
    const unknown = await request(app.getHttpServer()).post('/api/auth/forgot-password').send({ email: 'nobody@test.local' });
    const known = await request(app.getHttpServer()).post('/api/auth/forgot-password').send({ email: u.email });
    expect(unknown.status).toBe(200); expect(known.body).toEqual(unknown.body);
    // we cannot read the emailed token, so plant a known one
    const { sha256 } = await import('../src/common/utils/crypto');
    const raw = 'reset-token-for-test-' + Date.now() + 'x'.repeat(10);
    await prisma.passwordResetToken.create({ data: { userId: u.id, tokenHash: sha256(raw), expiresAt: new Date(Date.now() + 60000) } });
    await request(app.getHttpServer()).post('/api/auth/reset-password').send({ token: raw, newPassword: 'Reset-Pass-12345' }).expect(200);
    await request(app.getHttpServer()).post('/api/auth/reset-password').send({ token: raw, newPassword: 'Another-Pass-12345' }).expect(400);
    expect((await login(app, u.email, 'Reset-Pass-12345')).res.status).toBe(200);
  });

  it('locks the account after repeated failures', async () => {
    const u = await makeUser(prisma, clinicA.id, 'RECEPTIONIST', 'lock');
    for (let i = 0; i < 5; i++) await login(app, u.email, 'bad-password-1');
    expect((await login(app, u.email)).res.status).toBe(401);
  });

  it('per-user permission override (CCTV grant) is super-admin only', async () => {
    const admin = (await login(app, adminA.email)).agent;
    await admin.put(`/api/admin/users/${recA.id}/permissions`).send({ overrides: [{ permission: 'cctv:view', granted: true }] }).expect(403);
    const sup = (await login(app, superA.email)).agent;
    await sup.put(`/api/admin/users/${recA.id}/permissions`).set('X-Clinic-Id', clinicA.id).send({ overrides: [{ permission: 'cctv:view', granted: true }] }).expect(200);
    const rec = (await login(app, recA.email)).agent;
    const me = await rec.get('/api/auth/me').expect(200);
    expect(me.body.data.permissions).toContain('cctv:view');
    expect(me.body.data.permissions).not.toContain('cctv:manage');
  });
});
