import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { setupApp, setupSwagger } from '../src/setup-app';

describe('Swagger / OpenAPI (e2e)', () => {
  let app: INestApplication;
  beforeAll(async () => { const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    setupApp(app); setupSwagger(app);
    await app.init(); });
  afterAll(async () => { await app.close(); });

  it('serves the docs UI and JSON', async () => {
    const ui = await request(app.getHttpServer()).get('/api/docs');
    expect(ui.status).toBe(200);
    const res = await request(app.getHttpServer()).get('/api/docs-json');
    expect(res.status).toBe(200);
    expect(res.body.info.title).toBe('Clinic Management API');
  });

  it('documents every module', async () => {
    const res = await request(app.getHttpServer()).get('/api/docs-json');
    const paths = Object.keys(res.body.paths);
    for (const p of [
      '/api/auth/login', '/api/admin/appointments', '/api/admin/doctors', '/api/admin/patients', '/api/admin/dashboard/summary',
      '/api/admin/departments', '/api/admin/services', '/api/admin/settings', '/api/admin/cms/pages/{key}',
      '/api/admin/cctv/cameras', '/api/admin/reports/{type}', '/api/admin/activity-logs', '/api/public/clinic', '/api/public/appointments',
    ]) expect(paths).toContain(p);
    const tags = new Set<string>();
    Object.values<any>(res.body.paths).forEach((ops) => Object.values<any>(ops).forEach((op) => (op.tags ?? []).forEach((t: string) => tags.add(t))));
    expect(tags.size).toBeGreaterThanOrEqual(10);
  });

  it('never exposes secrets in the schema', async () => {
    const res = await request(app.getHttpServer()).get('/api/docs-json');
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|rtsp:\/\/|JWT_SECRET/i);
  });
});
