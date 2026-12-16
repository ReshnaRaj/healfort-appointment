import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/database/prisma.service';
import { localToUtc } from '../src/common/utils/tz';
import { createApp, login, makeClinic, makeUser } from './helpers';

describe('Departments, services, settings, CMS & public content (e2e)', () => {
  let app: INestApplication; let prisma: PrismaService;
  let clinic: any, other: any, admin: any, rec: any, doc: any, otherAdmin: any;
  const pub = (path: string, c = clinic) => request(app.getHttpServer()).get(`/api/public/${path}`).set('X-Clinic-Slug', c.slug);

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    clinic = await makeClinic(prisma, 'ct-a'); other = await makeClinic(prisma, 'ct-b');
    const a = await makeUser(prisma, clinic.id, 'CLINIC_ADMIN'); const r = await makeUser(prisma, clinic.id, 'RECEPTIONIST');
    const d = await makeUser(prisma, clinic.id, 'DOCTOR'); const o = await makeUser(prisma, other.id, 'CLINIC_ADMIN');
    admin = (await login(app, a.email)).agent; rec = (await login(app, r.email)).agent; doc = (await login(app, d.email)).agent; otherAdmin = (await login(app, o.email)).agent;
  });
  afterAll(async () => { await app.close(); });

  describe('departments', () => {
    let dept: any;
    it('creates with generated slug, de-taggs text, and rejects unsafe image URLs', async () => {
      const r = await admin.post('/api/admin/departments').send({ name: '<b>Cardiology</b>', description: 'Heart <script>alert(1)</script>care' }).expect(201);
      dept = r.body.data;
      expect(dept.name).toBe('Cardiology'); expect(dept.slug).toBe('cardiology'); expect(dept.description).toBe('Heart alert(1)care');
      await admin.post('/api/admin/departments').send({ name: 'Bad', imageUrl: 'javascript:alert(1)' }).expect(400);
      await admin.post('/api/admin/departments').send({ name: 'Bad', imageUrl: '//evil.com/x.png' }).expect(400);
      await admin.post('/api/admin/departments').send({ name: 'Bad', unknownField: 1 }).expect(400);
    });
    it('generates unique slugs, but an explicit duplicate slug is 409', async () => {
      const r = await admin.post('/api/admin/departments').send({ name: 'Cardiology' }).expect(201);
      expect(r.body.data.slug).toBe('cardiology-2');
      await admin.post('/api/admin/departments').send({ name: 'X Dept', slug: 'cardiology' }).expect(409);
      await admin.patch(`/api/admin/departments/${r.body.data.id}`).send({ slug: 'cardiology' }).expect(409);
    });
    it('the same slug may exist in another clinic', async () => {
      await otherAdmin.post('/api/admin/departments').send({ name: 'Cardiology' }).expect(201);
    });
    it('is permission-gated: receptionist reads, cannot write; doctor cannot write', async () => {
      await rec.get('/api/admin/departments?all=true').expect(200);
      await rec.post('/api/admin/departments').send({ name: 'Nope' }).expect(403);
      await doc.delete(`/api/admin/departments/${dept.id}`).expect(403);
    });
    it('management list includes counts and supports search/status; light list hides inactive', async () => {
      await admin.patch(`/api/admin/departments/${dept.id}`).send({ status: 'DRAFT' }).expect(200);
      const m = await admin.get('/api/admin/departments?all=true&search=cardio').expect(200);
      expect(m.body.data.length).toBeGreaterThanOrEqual(2); expect(m.body.data[0]._count).toBeDefined();
      const f = await admin.get('/api/admin/departments?all=true&status=DRAFT').expect(200);
      expect(f.body.data.map((x: any) => x.id)).toContain(dept.id);
      await admin.patch(`/api/admin/departments/${dept.id}`).send({ isActive: false }).expect(200);
      const light = await admin.get('/api/admin/departments').expect(200);
      expect(light.body.data.map((x: any) => x.id)).not.toContain(dept.id);
    });
    it('is tenant-isolated', async () => {
      await otherAdmin.get(`/api/admin/departments/${dept.id}`).expect(404);
      await otherAdmin.patch(`/api/admin/departments/${dept.id}`).send({ name: 'Hack' }).expect(404);
      await otherAdmin.delete(`/api/admin/departments/${dept.id}`).expect(404);
    });
    it('refuses delete with upcoming appointments; soft-deletes otherwise and detaches services', async () => {
      const d2 = (await admin.post('/api/admin/departments').send({ name: 'Ortho' })).body.data;
      const svc = (await admin.post('/api/admin/services').send({ name: 'X-Ray', departmentId: d2.id, price: 300 }).expect(201)).body.data;
      const doctor = await prisma.doctor.create({ data: { clinicId: clinic.id, slug: 'dr-ct', name: 'Dr CT', specialty: 'x' } });
      const patient = await prisma.patient.create({ data: { clinicId: clinic.id, patientCode: 'P-CT', fullName: 'CT P', phone: '9111111111', phoneNormalized: '9111111111' } });
      const start = new Date(Date.now() + 3 * 86_400_000);
      const ap = await prisma.appointment.create({ data: { clinicId: clinic.id, code: 'CT-1', bookingToken: `t-${Date.now()}`, patientId: patient.id, doctorId: doctor.id, departmentId: d2.id, startsAt: start, endsAt: new Date(+start + 1_200_000), status: 'CONFIRMED' } });
      const res = await admin.delete(`/api/admin/departments/${d2.id}`).expect(409);
      expect(res.body.error?.code ?? res.body.code).toBe('HAS_APPOINTMENTS');
      await prisma.appointment.update({ where: { id: ap.id }, data: { status: 'CANCELLED' } });
      await admin.delete(`/api/admin/departments/${d2.id}`).expect(200);
      await admin.get(`/api/admin/departments/${d2.id}`).expect(404);
      const s = await admin.get(`/api/admin/services/${svc.id}`).expect(200);
      expect(s.body.data.departmentId).toBeNull();
    });
  });

  describe('services', () => {
    it('validates price/duration, department ownership, and stores Decimal precisely', async () => {
      const dept = (await admin.post('/api/admin/departments').send({ name: 'Dental' })).body.data;
      const r = await admin.post('/api/admin/services').send({ name: 'Cleaning', departmentId: dept.id, price: 499.5, durationMinutes: 45 }).expect(201);
      expect(Number(r.body.data.price)).toBe(499.5); expect(r.body.data.department.name).toBe('Dental');
      await admin.post('/api/admin/services').send({ name: 'Neg', price: -1 }).expect(400);
      await admin.post('/api/admin/services').send({ name: 'Frac', price: 1.234 }).expect(400);
      await admin.post('/api/admin/services').send({ name: 'Dur', durationMinutes: 2 }).expect(400);
      await admin.post('/api/admin/services').send({ name: 'Foreign', departmentId: 'does-not-exist' }).expect(400);
      const od = (await otherAdmin.post('/api/admin/departments').send({ name: 'Theirs' })).body.data;
      await admin.post('/api/admin/services').send({ name: 'Cross', departmentId: od.id }).expect(400);
    });
    it('filters, paginates, gates writes, soft-deletes and isolates tenants', async () => {
      const s = (await admin.post('/api/admin/services').send({ name: 'Consult Z', price: 100 }).expect(201)).body.data;
      const l = await admin.get('/api/admin/services?search=Consult%20Z&limit=5').expect(200);
      expect(l.body.data.map((x: any) => x.id)).toContain(s.id); expect(l.body.meta.total).toBeGreaterThanOrEqual(1);
      await rec.post('/api/admin/services').send({ name: 'No' }).expect(403);
      await rec.get('/api/admin/services').expect(200);
      await otherAdmin.get(`/api/admin/services/${s.id}`).expect(404);
      await otherAdmin.delete(`/api/admin/services/${s.id}`).expect(404);
      await admin.delete(`/api/admin/services/${s.id}`).expect(200);
      await admin.get(`/api/admin/services/${s.id}`).expect(404);
    });
  });

  describe('settings', () => {
    it('reads and updates general/branding; validates colours and URLs', async () => {
      const r = await admin.patch('/api/admin/settings').send({ clinicName: 'Renamed Clinic', tagline: 'Care <i>first</i>', primaryColor: '#112233', phone: '+91 98765 43210', logoUrl: '/api/uploads/abc.png' }).expect(200);
      expect(r.body.data.tagline).toBe('Care first'); expect(r.body.data.primaryColor).toBe('#112233');
      expect((await prisma.clinic.findUnique({ where: { id: clinic.id } }))!.name).toBe('Renamed Clinic');
      await admin.patch('/api/admin/settings').send({ primaryColor: 'red' }).expect(400);
      await admin.patch('/api/admin/settings').send({ logoUrl: 'javascript:alert(1)' }).expect(400);
      await admin.patch('/api/admin/settings').send({ email: 'not-an-email' }).expect(400);
      await admin.patch('/api/admin/settings').send({ clinicName: null }).expect(400);
      await admin.patch('/api/admin/settings').send({ mapEmbedUrl: 'https://evil.com/embed' }).expect(400);
      await admin.patch('/api/admin/settings').send({ bookingWindowDays: 0 }).expect(400);
    });
    it('validates working hours (order, breaks within hours, no overlaps) and day keys', async () => {
      const ok = { mon: { open: '09:00', close: '17:00', breaks: [{ start: '13:00', end: '14:00' }] }, sun: { closed: true } };
      const r = await admin.patch('/api/admin/settings').send({ workingHours: ok }).expect(200);
      expect(r.body.data.workingHours.sun).toEqual({ closed: true }); expect(r.body.data.workingHours.mon.breaks).toHaveLength(1);
      await admin.patch('/api/admin/settings').send({ workingHours: { mon: { open: '17:00', close: '09:00' } } }).expect(400);
      await admin.patch('/api/admin/settings').send({ workingHours: { mon: { open: '09:00', close: '17:00', breaks: [{ start: '08:00', end: '10:00' }] } } }).expect(400);
      await admin.patch('/api/admin/settings').send({ workingHours: { mon: { open: '09:00', close: '17:00', breaks: [{ start: '12:00', end: '14:00' }, { start: '13:00', end: '15:00' }] } } }).expect(400);
      await admin.patch('/api/admin/settings').send({ workingHours: { funday: { open: '09:00', close: '10:00' } } }).expect(400);
      await admin.patch('/api/admin/settings').send({ workingHours: { mon: { open: '9am', close: '5pm' } } }).expect(400);
    });
    it('validates holidays, social links and notifications', async () => {
      const r = await admin.patch('/api/admin/settings').send({ holidays: [{ date: '2027-01-26', name: 'Republic <b>Day</b>' }, '2027-08-15'] }).expect(200);
      expect(r.body.data.holidays).toEqual([{ date: '2027-01-26', name: 'Republic Day' }, { date: '2027-08-15', name: '' }]);
      await admin.patch('/api/admin/settings').send({ holidays: [{ date: '2027-02-30x' }] }).expect(400);
      await admin.patch('/api/admin/settings').send({ holidays: ['2027-01-01', '2027-01-01'] }).expect(400);
      await admin.patch('/api/admin/settings').send({ socialLinks: { facebook: 'https://facebook.com/x' } }).expect(200);
      await admin.patch('/api/admin/settings').send({ socialLinks: { facebook: 'javascript:alert(1)' } }).expect(400);
      await admin.patch('/api/admin/settings').send({ socialLinks: { myspace: 'https://x.com' } }).expect(400);
      await admin.patch('/api/admin/settings').send({ notifications: { newBookingEmail: true, recipientEmails: ['a@b.co'] } }).expect(200);
      await admin.patch('/api/admin/settings').send({ notifications: { newBookingEmail: 'yes' } }).expect(400);
      await admin.patch('/api/admin/settings').send({ notifications: { bogus: true } }).expect(400);
    });
    it('changed working hours/holidays really affect slot availability', async () => {
      const doctor = await prisma.doctor.create({ data: { clinicId: clinic.id, slug: 'dr-set', name: 'Dr Set', specialty: 's', slotDurationMinutes: 30 } });
      await prisma.doctorSchedule.createMany({ data: [0, 1, 2, 3, 4, 5, 6].map((dow) => ({ clinicId: clinic.id, doctorId: doctor.id, dayOfWeek: dow, startTime: '09:00', endTime: '17:00' })) });
      const date = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
      const dow = new Date(`${date}T00:00:00Z`).getUTCDay(); const key = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][dow];
      await admin.patch('/api/admin/settings').send({ holidays: [], workingHours: { [key]: { open: '09:00', close: '17:00', breaks: [{ start: '12:00', end: '13:00' }] } } }).expect(200);
      let r = await admin.get(`/api/admin/appointments/slots?doctorId=${doctor.id}&date=${date}`).expect(200);
      let avail = r.body.data.slots.filter((s: any) => s.available).map((s: any) => s.time);
      expect(avail).not.toContain('12:00'); expect(avail).toContain('11:30'); expect(avail).toContain('13:00');
      await admin.patch('/api/admin/settings').send({ holidays: [{ date, name: 'Closed' }] }).expect(200);
      r = await admin.get(`/api/admin/appointments/slots?doctorId=${doctor.id}&date=${date}`).expect(200);
      expect(r.body.data.slots.filter((s: any) => s.available)).toHaveLength(0);
    });
    it('is permission-gated and tenant-isolated', async () => {
      await rec.get('/api/admin/settings').expect(403);
      await rec.patch('/api/admin/settings').send({ tagline: 'x' }).expect(403);
      const o = await otherAdmin.get('/api/admin/settings').expect(200);
      expect(o.body.data.clinicName).toBe('Clinic ct-b');
    });
  });

  describe('CMS pages: draft / publish', () => {
    const content = { hero: { title: 'Welcome', subtitle: 'Hello' } };
    it('save creates a draft that is NOT public until published', async () => {
      const r = await admin.put('/api/admin/cms/pages/home').send({ title: 'Home', content, seoTitle: 'Home SEO' }).expect(200);
      expect(r.body.data.status).toBe('DRAFT');
      await pub('pages/home').expect(404);
    });
    it('publish makes the published copy public; later draft edits stay hidden until republish', async () => {
      await admin.post('/api/admin/cms/pages/home/publish').expect(200);
      let p = await pub('pages/home').expect(200);
      expect(p.body.data.content.hero.title).toBe('Welcome');
      const e = await admin.put('/api/admin/cms/pages/home').send({ title: 'Home', content: { hero: { title: 'Draft v2' } } }).expect(200);
      expect(e.body.data.status).toBe('PUBLISHED'); expect(e.body.data.hasUnpublishedChanges).toBe(true);
      p = await pub('pages/home').expect(200);
      expect(p.body.data.content.hero.title).toBe('Welcome');
      const pv = await admin.get('/api/admin/cms/pages/home/preview').expect(200);
      expect(pv.body.data.content.hero.title).toBe('Draft v2'); expect(pv.body.data.preview).toBe(true);
      await admin.post('/api/admin/cms/pages/home/publish').expect(200);
      expect((await pub('pages/home').expect(200)).body.data.content.hero.title).toBe('Draft v2');
    });
    it('unpublish hides the page again; list shows state without content', async () => {
      await admin.post('/api/admin/cms/pages/home/unpublish').expect(200);
      await pub('pages/home').expect(404);
      const l = await admin.get('/api/admin/cms/pages').expect(200);
      const row = l.body.data.find((x: any) => x.key === 'home');
      expect(row.status).toBe('DRAFT'); expect(row.draft).toBeUndefined();
    });
    it('strips HTML from content, rejects bad keys and oversized content, gates permissions, isolates tenants', async () => {
      await admin.put('/api/admin/cms/pages/about').send({ title: 'About', content: { blocks: [{ text: '<img src=x onerror=alert(1)>Safe' }] } }).expect(200);
      const g = await admin.get('/api/admin/cms/pages/about').expect(200);
      expect(g.body.data.draft.blocks[0].text).toBe('Safe');
      await admin.put('/api/admin/cms/pages/Bad_Key!').send({ title: 'x1', content: {} }).expect(400);
      await admin.put('/api/admin/cms/pages/big').send({ title: 'Big', content: { t: 'x'.repeat(250_000) } }).expect(400);
      await rec.put('/api/admin/cms/pages/about').send({ title: 'No', content: {} }).expect(403);
      await rec.get('/api/admin/cms/pages').expect(403);
      await otherAdmin.get('/api/admin/cms/pages/about').expect(404);
      await pub('pages/about', other).expect(404);
    });
  });

  describe('testimonials, gallery, blog', () => {
    it('only PUBLISHED items appear publicly; soft-deleted disappear', async () => {
      const t1 = (await admin.post('/api/admin/cms/testimonials').send({ authorName: 'Asha', quote: 'Wonderful care here', rating: 5, status: 'PUBLISHED' }).expect(201)).body.data;
      await admin.post('/api/admin/cms/testimonials').send({ authorName: 'Draft Person', quote: 'Not yet public' }).expect(201);
      await admin.post('/api/admin/cms/testimonials').send({ authorName: 'Bad', quote: 'Rating out of range', rating: 9 }).expect(400);
      let r = await pub('testimonials').expect(200);
      expect(r.body.data.map((x: any) => x.authorName)).toEqual(['Asha']);
      expect(r.body.data[0].id).toBeUndefined();
      await admin.delete(`/api/admin/cms/testimonials/${t1.id}`).expect(200);
      r = await pub('testimonials').expect(200); expect(r.body.data).toHaveLength(0);
      await otherAdmin.patch(`/api/admin/cms/testimonials/${t1.id}`).send({ quote: 'hijack attempt' }).expect(404);
    });
    it('gallery validates image URLs and publishes selectively', async () => {
      await admin.post('/api/admin/cms/gallery').send({ imageUrl: 'data:text/html,<script>', caption: 'x' }).expect(400);
      await admin.post('/api/admin/cms/gallery').send({ imageUrl: '/api/uploads/aaaa.png', caption: 'Lobby', status: 'PUBLISHED' }).expect(201);
      await admin.post('/api/admin/cms/gallery').send({ imageUrl: 'https://example.com/hidden.jpg' }).expect(201);
      const r = await pub('gallery').expect(200);
      expect(r.body.data).toEqual([{ imageUrl: '/api/uploads/aaaa.png', caption: 'Lobby' }]);
    });
    it('blog: slug generation, draft hidden, publish sets publishedAt, XSS stripped, unique slug', async () => {
      const b = (await admin.post('/api/admin/cms/blog').send({ title: 'Heart Health 101', body: 'Eat well. <script>alert(1)</script>Stay active.', excerpt: 'Tips' }).expect(201)).body.data;
      expect(b.slug).toBe('heart-health-101'); expect(b.body).toBe('Eat well. alert(1)Stay active.');
      await pub(`blog/${b.slug}`).expect(404);
      expect((await pub('blog')).body.data).toHaveLength(0);
      const p = (await admin.patch(`/api/admin/cms/blog/${b.id}`).send({ status: 'PUBLISHED' }).expect(200)).body.data;
      expect(p.publishedAt).toBeTruthy();
      expect((await pub(`blog/${b.slug}`).expect(200)).body.data.title).toBe('Heart Health 101');
      const dup = (await admin.post('/api/admin/cms/blog').send({ title: 'Heart Health 101', body: 'Again' }).expect(201)).body.data;
      expect(dup.slug).toBe('heart-health-101-2');
      await admin.post('/api/admin/cms/blog').send({ title: 'Other', slug: 'heart-health-101', body: 'x' }).expect(409);
      await admin.patch(`/api/admin/cms/blog/${b.id}`).send({ status: 'DRAFT' }).expect(200);
      await pub(`blog/${b.slug}`).expect(404);
    });
  });

  describe('public API', () => {
    it('exposes only published departments/services and public-safe clinic info', async () => {
      await admin.post('/api/admin/departments').send({ name: 'Pub Dept', status: 'PUBLISHED' }).expect(201);
      await admin.post('/api/admin/departments').send({ name: 'Hidden Dept', status: 'DRAFT' }).expect(201);
      await admin.post('/api/admin/services').send({ name: 'Pub Service', price: 250, status: 'PUBLISHED' }).expect(201);
      await admin.post('/api/admin/services').send({ name: 'Hidden Service', status: 'DRAFT' }).expect(201);
      const d = (await pub('departments').expect(200)).body.data.map((x: any) => x.name);
      expect(d).toContain('Pub Dept'); expect(d).not.toContain('Hidden Dept');
      const s = (await pub('services').expect(200)).body.data;
      expect(s.map((x: any) => x.name)).toContain('Pub Service'); expect(s.map((x: any) => x.name)).not.toContain('Hidden Service');
      expect(s[0].id).toBeUndefined();
      const c = (await pub('clinic').expect(200)).body.data;
      expect(c.primaryColor).toBeDefined(); expect(c.notifications).toBeUndefined(); expect(c.workingHours).toBeDefined();
    });
    it('is isolated per clinic and returns cache headers', async () => {
      const res = await pub('departments', other).expect(200);
      expect(res.body.data.map((x: any) => x.name)).not.toContain('Pub Dept');
      expect(res.headers['cache-control']).toContain('max-age');
    });
  });

  describe('audit trail', () => {
    it('records content changes without leaking content bodies', async () => {
      const logs = await prisma.activityLog.findMany({ where: { clinicId: clinic.id, module: { in: ['cms', 'settings', 'departments', 'services'] } } });
      const actions = logs.map((l) => l.action);
      expect(actions).toEqual(expect.arrayContaining(['cms.published', 'settings.updated', 'department.created', 'service.created']));
      expect(JSON.stringify(logs)).not.toContain('Draft v2');
    });
  });
});
