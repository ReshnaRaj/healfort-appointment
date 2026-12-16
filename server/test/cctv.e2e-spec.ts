import { INestApplication } from '@nestjs/common';
import http from 'http';
import { AddressInfo } from 'net';
import request from 'supertest';
import { PrismaService } from '../src/database/prisma.service';
import { createApp, login, makeClinic, makeUser } from './helpers';

const SECRET = 'rtsp://camuser:SuperSecretPw@10.9.9.9/stream1';

describe('CCTV (e2e)', () => {
  let app: INestApplication; let prisma: PrismaService; let gw: http.Server; let gwUrl: string;
  let clinic: any, other: any, admin: any, viewer: any, viewer2: any, rec: any, otherAdmin: any, logsOnly: any;
  let viewerUser: any, viewer2User: any, adminUser: any;
  const gwHits: string[] = []; let registered: string | null = null; let gwAuth: string | undefined;
  const grant = async (userId: string, ...perms: string[]) => prisma.userPermissionOverride.createMany({ data: perms.map((permission) => ({ userId, permission, granted: true })) });
  const mk = (over: any = {}) => admin.post('/api/admin/cctv/cameras').send({ cameraName: 'Cam', cameraIdentifier: `cam-${Math.random().toString(36).slice(2, 8)}`, location: 'Lobby', providerKey: 'simulated', ...over });

  beforeAll(async () => {
    // Mock streaming gateway (go2rtc-like). It also plays the "hostile gateway" in one test.
    gw = http.createServer((req, res) => {
      gwHits.push(`${req.method} ${req.url}`); gwAuth = req.headers.authorization;
      const url = new URL(req.url!, 'http://x');
      if (req.method === 'PUT' && url.pathname === '/api/streams') { registered = url.searchParams.get('src'); res.writeHead(200).end('{}'); return; }
      if (url.pathname === '/api/streams') {
        const name = url.searchParams.get('src');
        if (name === 'ghost') { res.writeHead(404).end(); return; }
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ producers: name === 'idle' ? [] : [{ url: SECRET }] })); return;
      }
      if (url.pathname === '/api/stream.m3u8') {
        const src = url.searchParams.get('src');
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
        if (src === 'evil') return void res.end('#EXTM3U\n#EXTINF:2,\nhttp://evil.example.com/steal.ts\n');
        return void res.end('#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:2\n#EXT-X-MAP:URI="hls/init.mp4"\n#EXTINF:2,\nhls/segment1.ts?id=abc\n#EXTINF:2,\nhls/segment2.ts?id=abc\n');
      }
      if (url.pathname.startsWith('/api/hls/')) { res.setHeader('Content-Type', 'video/mp2t'); res.end(Buffer.from('FAKE-VIDEO-BYTES')); return; }
      res.writeHead(404).end();
    });
    await new Promise<void>((r) => gw.listen(0, '127.0.0.1', r));
    gwUrl = `http://127.0.0.1:${(gw.address() as AddressInfo).port}`;

    ({ app, prisma } = await createApp());
    clinic = await makeClinic(prisma, 'cc-a'); other = await makeClinic(prisma, 'cc-b');
    for (const key of ['simulated', 'go2rtc', 'onvif-nvr']) await prisma.cctvProvider.upsert({ where: { key }, update: {}, create: { key, name: key } });
    adminUser = await makeUser(prisma, clinic.id, 'CLINIC_ADMIN');
    viewerUser = await makeUser(prisma, clinic.id, 'RECEPTIONIST', 'v1'); await grant(viewerUser.id, 'cctv:view');
    viewer2User = await makeUser(prisma, clinic.id, 'RECEPTIONIST', 'v2'); await grant(viewer2User.id, 'cctv:view');
    const recUser = await makeUser(prisma, clinic.id, 'RECEPTIONIST', 'plain');
    const logsUser = await makeUser(prisma, clinic.id, 'RECEPTIONIST', 'lg'); await grant(logsUser.id, 'cctv:logs');
    const o = await makeUser(prisma, other.id, 'CLINIC_ADMIN');
    admin = (await login(app, adminUser.email)).agent; viewer = (await login(app, viewerUser.email)).agent; viewer2 = (await login(app, viewer2User.email)).agent;
    rec = (await login(app, recUser.email)).agent; logsOnly = (await login(app, logsUser.email)).agent; otherAdmin = (await login(app, o.email)).agent;
  });
  afterAll(async () => { await app.close(); await new Promise((r) => gw.close(r)); delete process.env.CCTV_GATEWAY_URL; delete process.env.CCTV_GATEWAY_AUTH; delete process.env.CCTV_TEST_CAM; });

  describe('camera management & credential safety', () => {
    it('creates a simulated camera that is flagged simulated and NEVER live', async () => {
      const r = await mk({ cameraName: 'Demo Lobby' }).expect(201);
      expect(r.body.data).toMatchObject({ isSimulated: true, live: false, status: 'ONLINE', provider: { key: 'simulated' } });
    });
    it('rejects raw camera URLs/passwords as a connection reference, and bad stream names', async () => {
      await mk({ providerKey: 'go2rtc', connectionReference: SECRET }).expect(400);
      await mk({ providerKey: 'go2rtc', connectionReference: 'rtsp://admin:pw@1.2.3.4/x' }).expect(400);
      await mk({ providerKey: 'go2rtc', connectionReference: 'env:lowercase' }).expect(400);
      await mk({ providerKey: 'go2rtc', gatewayStreamName: 'a b/../c' }).expect(400);
      await mk({ providerKey: 'go2rtc', password: 'x' }).expect(400); // unknown fields rejected
    });
    it('rejects unknown providers, simulated-with-stream, and duplicate identifiers', async () => {
      await mk({ providerKey: 'nope' }).expect(400);
      await mk({ providerKey: 'simulated', gatewayStreamName: 'x' }).expect(400);
      await mk({ cameraIdentifier: 'dup-cam' }).expect(201);
      await mk({ cameraIdentifier: 'dup-cam' }).expect(409);
    });
    it('only managers see the stream name/reference; viewers never do', async () => {
      const c = (await mk({ providerKey: 'go2rtc', gatewayStreamName: 'lobby1', connectionReference: 'env:CCTV_TEST_CAM' }).expect(201)).body.data;
      expect(c).toMatchObject({ gatewayStreamName: 'lobby1', connectionReference: 'env:CCTV_TEST_CAM', status: 'UNCONFIGURED', live: false });
      const asViewer = (await viewer.get('/api/admin/cctv/cameras').expect(200)).body.data.find((x: any) => x.id === c.id);
      expect(asViewer).toBeDefined();
      for (const k of ['gatewayStreamName', 'connectionReference', 'accessUserIds']) expect(asViewer[k]).toBeUndefined();
      expect(JSON.stringify(asViewer)).not.toMatch(/rtsp|password|CCTV_TEST_CAM|lobby1/i);
    });
    it('enforces permissions and tenant isolation', async () => {
      await rec.get('/api/admin/cctv/cameras').expect(403);
      await rec.post('/api/admin/cctv/cameras').send({}).expect(403);
      await viewer.post('/api/admin/cctv/cameras').send({ cameraName: 'x', cameraIdentifier: 'x1', location: 'y', providerKey: 'simulated' }).expect(403);
      await rec.get('/api/admin/cctv/logs').expect(403);
      const c = (await mk().expect(201)).body.data;
      await otherAdmin.get(`/api/admin/cctv/cameras/${c.id}`).expect(404);
      await otherAdmin.patch(`/api/admin/cctv/cameras/${c.id}`).send({ cameraName: 'hack' }).expect(404);
      await otherAdmin.post(`/api/admin/cctv/cameras/${c.id}/sessions`).expect(404);
      expect((await otherAdmin.get('/api/admin/cctv/cameras').expect(200)).body.data).toHaveLength(0);
    });
    it('updates, resets status when the connection changes, soft-deletes and frees the identifier', async () => {
      const c = (await mk({ providerKey: 'go2rtc', gatewayStreamName: 'cam-up', cameraIdentifier: 'reuse-me' }).expect(201)).body.data;
      await admin.patch(`/api/admin/cctv/cameras/${c.id}`).send({ cameraName: 'Renamed', privacyMaskNote: 'Mask <b>bed</b> area' }).expect(200);
      const g = (await admin.get(`/api/admin/cctv/cameras/${c.id}`)).body.data;
      expect(g.cameraName).toBe('Renamed'); expect(g.privacyMaskNote).toBe('Mask bed area');
      await admin.delete(`/api/admin/cctv/cameras/${c.id}`).expect(200);
      await admin.get(`/api/admin/cctv/cameras/${c.id}`).expect(404);
      await mk({ cameraIdentifier: 'reuse-me' }).expect(201);
    });
  });

  describe('simulated playback', () => {
    it('opens a session that is explicitly simulated, with no playback URL', async () => {
      const c = (await mk().expect(201)).body.data;
      const s = (await viewer.post(`/api/admin/cctv/cameras/${c.id}/sessions`).expect(201)).body.data;
      expect(s).toMatchObject({ mode: 'simulated', simulated: true }); expect(s.playbackUrl).toBeUndefined(); expect(s.notice).toMatch(/SIMULATED/);
      const t = (await admin.post(`/api/admin/cctv/cameras/${c.id}/test`).expect(200)).body.data;
      expect(t).toMatchObject({ ok: true, simulated: true }); expect(t.message).toMatch(/Simulated/i);
    });
  });

  describe('gateway adapter & secure streaming', () => {
    let cam: any; let session: any; let token: string;
    const open = async (c = cam, agent = viewer) => agent.post(`/api/admin/cctv/cameras/${c.id}/sessions`);
    const tokenOf = (s: any) => s.playbackUrl.split('/stream/')[1].split('/')[0];

    it('reports UNCONFIGURED when no gateway is configured and refuses playback (503)', async () => {
      delete process.env.CCTV_GATEWAY_URL;
      cam = (await mk({ providerKey: 'go2rtc', gatewayStreamName: 'lobby1', connectionReference: 'env:CCTV_TEST_CAM' }).expect(201)).body.data;
      const t = (await admin.post(`/api/admin/cctv/cameras/${cam.id}/test`).expect(200)).body.data;
      expect(t).toMatchObject({ ok: false, status: 'UNCONFIGURED' });
      await open().then((r) => expect(r.status).toBe(503));
    });
    it('reports a missing server-side secret as ERROR without leaking anything', async () => {
      process.env.CCTV_GATEWAY_URL = gwUrl; delete process.env.CCTV_TEST_CAM;
      const t = (await admin.post(`/api/admin/cctv/cameras/${cam.id}/test`).expect(200)).body.data;
      expect(t).toMatchObject({ ok: false, status: 'ERROR' }); expect(JSON.stringify(t)).not.toContain(gwUrl);
    });
    it('registers the secret with the gateway server-side, probes it, and never returns producer URLs', async () => {
      process.env.CCTV_TEST_CAM = SECRET; process.env.CCTV_GATEWAY_AUTH = 'gwuser:gwpass';
      const t = (await admin.post(`/api/admin/cctv/cameras/${cam.id}/test`).expect(200)).body.data;
      expect(t).toMatchObject({ ok: true, status: 'ONLINE' });
      expect(registered).toBe(SECRET);                               // the gateway received it…
      expect(gwAuth).toBe(`Basic ${Buffer.from('gwuser:gwpass').toString('base64')}`);
      expect(JSON.stringify(t)).not.toMatch(/SuperSecretPw|camuser|rtsp/);   // …the API response did not
      const c = (await admin.get(`/api/admin/cctv/cameras/${cam.id}`)).body.data;
      expect(c.status).toBe('ONLINE'); expect(c.live).toBe(true); expect(c.lastConnectedAt).toBeTruthy();
      expect(JSON.stringify(c)).not.toMatch(/SuperSecretPw|camuser/);
    });
    it('OFFLINE when the gateway has no producer / does not know the stream', async () => {
      const idle = (await mk({ providerKey: 'go2rtc', gatewayStreamName: 'idle' }).expect(201)).body.data;
      expect((await admin.post(`/api/admin/cctv/cameras/${idle.id}/test`)).body.data).toMatchObject({ ok: false, status: 'OFFLINE' });
      const ghost = (await mk({ providerKey: 'go2rtc', gatewayStreamName: 'ghost' }).expect(201)).body.data;
      expect((await admin.post(`/api/admin/cctv/cameras/${ghost.id}/test`)).body.data).toMatchObject({ ok: false, status: 'OFFLINE' });
      await open(idle).then((r) => expect(r.status).toBe(503));   // not online → no stream
    });
    it('opens a short-lived session; the URL contains our token only – no gateway, stream name or credentials', async () => {
      const r = await open().then((x) => { expect(x.status).toBe(201); return x; });
      session = r.body.data; token = tokenOf(session);
      expect(session.mode).toBe('hls'); expect(session.simulated).toBe(false);
      expect(token).toMatch(/^[a-f0-9]{64}$/);
      expect(JSON.stringify(session)).not.toMatch(/127\.0\.0\.1|lobby1|rtsp|SuperSecret|gwpass/);
      expect(new Date(session.expiresAt).getTime() - Date.now()).toBeLessThan(121_000);
      const row = await prisma.cctvStreamSession.findUnique({ where: { id: session.sessionId } });
      expect(JSON.stringify(row)).not.toContain(token);          // only the hash is stored
    });
    it('serves a rewritten manifest and segments through the proxy', async () => {
      const m = await viewer.get(session.playbackUrl).expect(200);
      expect(m.headers['content-type']).toContain('mpegurl'); expect(m.headers['cache-control']).toContain('no-store');
      const text = m.text;
      expect(text).not.toMatch(/127\.0\.0\.1|hls\/segment|lobby1|SuperSecret/);
      const segs = text.split('\n').filter((l) => l.startsWith('seg/'));
      expect(segs).toHaveLength(2); expect(text).toMatch(/URI="seg\//);
      const s = await viewer.get(`/api/admin/cctv/stream/${token}/${segs[0]}`).buffer(true).expect(200);
      expect(s.headers['content-type']).toContain('video/mp2t'); expect(Buffer.from(s.body).toString()).toBe('FAKE-VIDEO-BYTES');
    });
    it('rejects playback without a session cookie, with the wrong user, a bad token, or a tampered path', async () => {
      await request(app.getHttpServer()).get(session.playbackUrl).expect(401);
      await viewer2.get(session.playbackUrl).expect(404);                                  // another user's token
      await viewer.get(`/api/admin/cctv/stream/${'a'.repeat(64)}/manifest.m3u8`).expect(404);
      await viewer.get(`/api/admin/cctv/stream/not-a-token/manifest.m3u8`).expect(404);
      await otherAdmin.get(session.playbackUrl).expect(404);                               // another clinic's user: indistinguishable from a bad token
    });
    it('cannot be tricked into fetching other hosts through the segment path', async () => {
      for (const evil of ['//evil.example.com/x.ts', 'http://evil.example.com/x', '\\\\evil\\x', 'no-leading-slash']) {
        await viewer.get(`/api/admin/cctv/stream/${token}/seg/${Buffer.from(evil).toString('base64url')}`).expect(404);
      }
      expect(gwHits.some((h) => h.includes('evil'))).toBe(false);
    });
    it('refuses a gateway playlist that points at another host', async () => {
      const bad = (await mk({ providerKey: 'go2rtc', gatewayStreamName: 'evil' }).expect(201)).body.data;
      await prisma.cctvCamera.update({ where: { id: bad.id }, data: { status: 'ONLINE' } });
      const s = (await open(bad).then((r) => r)).body.data;
      await viewer.get(s.playbackUrl).expect(502);
    });
    it('heartbeat renews, close ends the session, and a closed/expired token is refused (410)', async () => {
      const before = new Date(session.expiresAt).getTime();
      await new Promise((r) => setTimeout(r, 20));
      const hb = (await viewer.post(`/api/admin/cctv/sessions/${session.sessionId}/heartbeat`).expect(200)).body.data;
      expect(new Date(hb.expiresAt).getTime()).toBeGreaterThan(before);
      await viewer2.post(`/api/admin/cctv/sessions/${session.sessionId}/heartbeat`).expect(404);   // not theirs
      await viewer.post(`/api/admin/cctv/sessions/${session.sessionId}/close`).expect(200);
      await viewer.get(session.playbackUrl).expect(410);
      await viewer.post(`/api/admin/cctv/sessions/${session.sessionId}/heartbeat`).expect(410);
      const r2 = (await open()).body.data; const t2 = tokenOf(r2);
      await prisma.cctvStreamSession.update({ where: { id: r2.sessionId }, data: { expiresAt: new Date(Date.now() - 1000) } });
      await viewer.get(`/api/admin/cctv/stream/${t2}/manifest.m3u8`).expect(410);
    });
    it('limits concurrent sessions per user', async () => {
      await prisma.cctvStreamSession.updateMany({ where: { userId: viewerUser.id }, data: { closedAt: new Date() } });
      for (let i = 0; i < 4; i++) await open().then((r) => expect(r.status).toBe(201));
      await open().then((r) => expect(r.status).toBe(429));
      await prisma.cctvStreamSession.updateMany({ where: { userId: viewerUser.id }, data: { closedAt: new Date() } });
    });
    it('disabling a camera kills live sessions immediately and blocks new ones', async () => {
      const s = (await open()).body.data;
      await admin.patch(`/api/admin/cctv/cameras/${cam.id}`).send({ isEnabled: false }).expect(200);
      await viewer.get(s.playbackUrl).expect(410);
      await open().then((r) => expect(r.status).toBe(409));
      await admin.patch(`/api/admin/cctv/cameras/${cam.id}`).send({ isEnabled: true }).expect(200);
    });
  });

  describe('per-camera access control', () => {
    it('restricted cameras are hidden from, and unplayable by, users not on the list; admins always can', async () => {
      const c = (await mk().expect(201)).body.data;
      const set = await admin.put(`/api/admin/cctv/cameras/${c.id}/access`).send({ userIds: [viewerUser.id] }).expect(200);
      expect(set.body.data.restricted).toBe(true); expect(set.body.data.accessUserIds).toEqual([viewerUser.id]);
      expect((await viewer.get('/api/admin/cctv/cameras')).body.data.map((x: any) => x.id)).toContain(c.id);
      expect((await viewer2.get('/api/admin/cctv/cameras')).body.data.map((x: any) => x.id)).not.toContain(c.id);
      await viewer2.get(`/api/admin/cctv/cameras/${c.id}`).expect(404);
      await viewer2.post(`/api/admin/cctv/cameras/${c.id}/sessions`).expect(403);
      await viewer.post(`/api/admin/cctv/cameras/${c.id}/sessions`).expect(201);
      await admin.post(`/api/admin/cctv/cameras/${c.id}/sessions`).expect(201);
      const denied = await prisma.cctvAccessLog.findFirst({ where: { cameraId: c.id, userId: viewer2User.id, action: 'ACCESS_DENIED' } });
      expect(denied?.success).toBe(false);
    });
    it('revoking access closes that user\'s live session; clearing the list reopens the camera', async () => {
      const c = (await mk().expect(201)).body.data;
      const s = (await viewer2.post(`/api/admin/cctv/cameras/${c.id}/sessions`).expect(201)).body.data;
      await admin.put(`/api/admin/cctv/cameras/${c.id}/access`).send({ userIds: [viewerUser.id] }).expect(200);
      await viewer2.post(`/api/admin/cctv/sessions/${s.sessionId}/heartbeat`).expect(410);
      await admin.put(`/api/admin/cctv/cameras/${c.id}/access`).send({ userIds: [] }).expect(200);
      await viewer2.post(`/api/admin/cctv/cameras/${c.id}/sessions`).expect(201);
    });
    it('rejects access lists with users from another clinic', async () => {
      const c = (await mk().expect(201)).body.data;
      const stranger = await makeUser(prisma, other.id, 'RECEPTIONIST');
      await admin.put(`/api/admin/cctv/cameras/${c.id}/access`).send({ userIds: [stranger.id] }).expect(400);
    });
  });

  describe('access log', () => {
    it('records opens/closes/denials/tests/CRUD with user, camera and IP – and no URLs or tokens', async () => {
      const r = await logsOnly.get('/api/admin/cctv/logs?limit=100').expect(200);
      const actions = new Set(r.body.data.map((l: any) => l.action));
      for (const a of ['CAMERA_LIST_VIEWED', 'LIVE_STREAM_OPENED', 'LIVE_STREAM_CLOSED', 'CAMERA_CREATED', 'CAMERA_UPDATED', 'CAMERA_DELETED', 'CONNECTION_TESTED', 'ACCESS_DENIED']) expect(actions.has(a)).toBe(true);
      const all = JSON.stringify(r.body.data);
      expect(all).not.toMatch(/SuperSecretPw|camuser|rtsp:|[a-f0-9]{64}|127\.0\.0\.1:\d+/);
      expect(r.body.data.find((l: any) => l.action === 'LIVE_STREAM_OPENED').userName).toBeTruthy();
    });
    it('filters, paginates, exports CSV, and is tenant-isolated', async () => {
      const f = await admin.get('/api/admin/cctv/logs?action=ACCESS_DENIED&success=false').expect(200);
      expect(f.body.data.length).toBeGreaterThan(0); expect(f.body.data.every((l: any) => l.action === 'ACCESS_DENIED' && l.success === false)).toBe(true);
      expect(f.body.meta.total).toBeGreaterThan(0);
      const csv = await admin.get('/api/admin/cctv/logs/export').expect(200);
      expect(csv.headers['content-type']).toContain('text/csv'); expect(csv.text).toContain('ACCESS_DENIED');
      const theirs = (await otherAdmin.get('/api/admin/cctv/logs').expect(200)).body.data;
      expect(theirs.every((l: any) => l.clinicId === other.id)).toBe(true);        // only their own entries, none of clinic A's
      expect(theirs.some((l: any) => l.action !== 'CAMERA_LIST_VIEWED')).toBe(false);
      await viewer.get('/api/admin/cctv/logs').expect(403);
    });
  });
});
