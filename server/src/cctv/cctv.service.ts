import { BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { CctvAction, CameraStatus } from '../generated/prisma/enums';
import { PrismaService } from '../database/prisma.service';
import { AuthUser } from '../common/interfaces';
import { randomToken, sha256 } from '../common/utils/crypto';
import { pageMeta, skip } from '../common/utils/pagination';
import { CameraProvider, CameraRef } from './providers/provider.interface';
import { SimulatedProvider } from './providers/simulated.provider';
import { GatewayProvider } from './providers/gateway.provider';
import { CreateCameraDto, LogsQueryDto, UpdateCameraDto } from './dto/cctv.dto';

const SESSION_TTL_SEC = () => Math.min(Math.max(Number(process.env.CCTV_SESSION_TTL_SEC ?? 120), 30), 900);
const SESSION_MAX_AGE_MS = 4 * 3_600_000; // a viewing session can be renewed, but never beyond 4 hours
const MAX_ACTIVE_PER_USER = 4;
const ADMIN_ROLES = ['SUPER_ADMIN', 'CLINIC_ADMIN'];

const camInclude = { provider: { select: { key: true, name: true } }, access: { select: { userId: true } } } satisfies Prisma.CctvCameraInclude;
type CameraRow = Prisma.CctvCameraGetPayload<{ include: typeof camInclude }>;

@Injectable()
export class CctvService {
  private readonly log = new Logger(CctvService.name);
  private readonly providers: Record<string, CameraProvider> = {
    simulated: new SimulatedProvider(), go2rtc: new GatewayProvider('go2rtc'), 'onvif-nvr': new GatewayProvider('onvif-nvr'),
  };
  constructor(private prisma: PrismaService) {}

  providerFor(key: string) { const p = this.providers[key]; if (!p) throw new BadRequestException(`Unknown CCTV provider "${key}"`); return p; }
  private ref = (c: CameraRow): CameraRef => ({ id: c.id, cameraIdentifier: c.cameraIdentifier, gatewayStreamName: c.gatewayStreamName, connectionReference: c.connectionReference });

  /** Audit trail. Never throws – and never receives URLs, tokens or credentials. */
  async audit(clinicId: string, userId: string | undefined, cameraId: string | undefined, action: CctvAction, o: { success?: boolean; ip?: string; detail?: string } = {}) {
    try {
      await this.prisma.cctvAccessLog.create({ data: { clinicId, userId, cameraId, action, success: o.success ?? true, ip: o.ip?.slice(0, 64), detail: o.detail?.slice(0, 255) } });
    } catch (e) { this.log.warn(`CCTV audit write failed: ${(e as Error).message}`); }
  }

  /** Admins see every camera; others only unrestricted cameras or those they are explicitly allowed on. */
  canView(u: AuthUser, c: Pick<CameraRow, 'access'>) {
    if (ADMIN_ROLES.includes(u.role)) return true;
    return c.access.length === 0 || c.access.some((a) => a.userId === u.userId);
  }

  /** Never exposes the gateway stream/reference (or anything credential-like) to viewers. */
  private view(c: CameraRow, u: AuthUser) {
    const manager = u.permissions.includes('cctv:manage');
    const sim = c.isSimulated;
    return {
      id: c.id, cameraName: c.cameraName, cameraIdentifier: c.cameraIdentifier, location: c.location, status: c.status,
      isEnabled: c.isEnabled, isSimulated: sim, privacyMaskNote: c.privacyMaskNote, provider: c.provider,
      lastStatusAt: c.lastStatusAt, lastConnectedAt: c.lastConnectedAt, lastError: c.lastError,
      /** "live" is only ever true for a real, enabled, reachable camera. Simulated cameras are never live. */
      live: !sim && c.isEnabled && c.status === 'ONLINE',
      canView: this.canView(u, c) && c.isEnabled,
      restricted: c.access.length > 0,
      ...(manager ? { gatewayStreamName: c.gatewayStreamName, connectionReference: c.connectionReference, accessUserIds: c.access.map((a) => a.userId) } : {}),
    };
  }

  async list(u: AuthUser, clinicId: string, ip?: string) {
    const rows = await this.prisma.cctvCamera.findMany({ where: { clinicId, deletedAt: null }, include: camInclude, orderBy: [{ location: 'asc' }, { cameraName: 'asc' }] });
    const manager = u.permissions.includes('cctv:manage');
    const visible = manager ? rows : rows.filter((r) => this.canView(u, r));
    await this.audit(clinicId, u.userId, undefined, 'CAMERA_LIST_VIEWED', { ip, detail: `${visible.length} camera(s)` });
    return visible.map((r) => this.view(r, u));
  }

  private async find(clinicId: string, id: string) {
    const c = await this.prisma.cctvCamera.findFirst({ where: { id, clinicId, deletedAt: null }, include: camInclude });
    if (!c) throw new NotFoundException('Camera not found');
    return c;
  }
  async get(u: AuthUser, clinicId: string, id: string) {
    const c = await this.find(clinicId, id);
    if (!u.permissions.includes('cctv:manage') && !this.canView(u, c)) throw new NotFoundException('Camera not found');
    return this.view(c, u);
  }

  async create(u: AuthUser, clinicId: string, dto: CreateCameraDto, ip?: string) {
    const provider = this.providerFor(dto.providerKey);
    const row = await this.prisma.cctvProvider.findUnique({ where: { key: dto.providerKey } });
    if (!row?.isActive) throw new BadRequestException('Provider is not available');
    if (provider.simulated && (dto.gatewayStreamName || dto.connectionReference)) throw new BadRequestException('A simulated camera cannot have a stream or connection reference');
    if (await this.prisma.cctvCamera.findFirst({ where: { clinicId, cameraIdentifier: dto.cameraIdentifier }, select: { id: true } })) throw new ConflictException('That camera identifier is already in use');
    const { providerKey: _p, ...data } = dto;
    const cam = await this.prisma.cctvCamera.create({
      data: { ...data, clinicId, providerId: row.id, isSimulated: provider.simulated, status: provider.simulated ? 'ONLINE' : 'UNCONFIGURED', lastStatusAt: new Date() },
      include: camInclude,
    });
    await this.audit(clinicId, u.userId, cam.id, 'CAMERA_CREATED', { ip, detail: cam.cameraName });
    return this.view(cam, u);
  }

  async update(u: AuthUser, clinicId: string, id: string, dto: UpdateCameraDto, ip?: string) {
    const cur = await this.find(clinicId, id);
    if (cur.isSimulated && (dto.gatewayStreamName || dto.connectionReference)) throw new BadRequestException('A simulated camera cannot have a stream or connection reference');
    const connectionChanged = dto.gatewayStreamName !== undefined || dto.connectionReference !== undefined;
    const cam = await this.prisma.cctvCamera.update({
      where: { id },
      // A changed connection must be re-tested before the camera is trusted again.
      data: { ...dto, ...(connectionChanged && !cur.isSimulated ? { status: 'UNCONFIGURED' as CameraStatus, lastError: null, lastStatusAt: new Date() } : {}) },
      include: camInclude,
    });
    if (dto.isEnabled === false) await this.closeSessionsFor(id, 'camera disabled');
    await this.audit(clinicId, u.userId, id, 'CAMERA_UPDATED', { ip, detail: `fields: ${Object.keys(dto).join(', ')}` });
    return this.view(cam, u);
  }

  async remove(u: AuthUser, clinicId: string, id: string, ip?: string) {
    const c = await this.find(clinicId, id);
    await this.closeSessionsFor(id, 'camera deleted');
    await this.prisma.cctvCamera.update({ where: { id }, data: { deletedAt: new Date(), isEnabled: false, cameraIdentifier: `${c.cameraIdentifier}~${Date.now()}`.slice(0, 60) } });
    await this.audit(clinicId, u.userId, id, 'CAMERA_DELETED', { ip, detail: c.cameraName });
  }

  async setAccess(u: AuthUser, clinicId: string, id: string, userIds: string[], ip?: string) {
    await this.find(clinicId, id);
    const unique = [...new Set(userIds)];
    const valid = await this.prisma.user.findMany({ where: { id: { in: unique }, clinicId, isActive: true, deletedAt: null }, select: { id: true } });
    if (valid.length !== unique.length) throw new BadRequestException('One or more users do not belong to this clinic');
    await this.prisma.$transaction([
      this.prisma.cctvCameraAccess.deleteMany({ where: { cameraId: id } }),
      ...(unique.length ? [this.prisma.cctvCameraAccess.createMany({ data: unique.map((userId) => ({ cameraId: id, userId })) })] : []),
    ]);
    // Anyone no longer allowed loses their live sessions immediately.
    if (unique.length) await this.prisma.cctvStreamSession.updateMany({ where: { cameraId: id, closedAt: null, userId: { notIn: unique } }, data: { closedAt: new Date() } });
    await this.audit(clinicId, u.userId, id, 'CAMERA_UPDATED', { ip, detail: unique.length ? `access restricted to ${unique.length} user(s)` : 'access restriction removed' });
    return this.get(u, clinicId, id);
  }

  async test(u: AuthUser, clinicId: string, id: string, ip?: string) {
    const c = await this.find(clinicId, id);
    const provider = this.providerFor(c.provider.key);
    const r = await provider.testConnection(this.ref(c));
    await this.prisma.cctvCamera.update({ where: { id }, data: { status: r.status, lastStatusAt: new Date(), lastError: r.ok ? null : r.message.slice(0, 255), ...(r.ok && !c.isSimulated ? { lastConnectedAt: new Date() } : {}) } });
    await this.audit(clinicId, u.userId, id, 'CONNECTION_TESTED', { ip, success: r.ok, detail: r.message });
    return { ok: r.ok, status: r.status, message: r.message, latencyMs: r.latencyMs ?? null, simulated: c.isSimulated };
  }

  // ───── short-lived stream sessions ─────
  private closeSessionsFor(cameraId: string, _why: string) { return this.prisma.cctvStreamSession.updateMany({ where: { cameraId, closedAt: null }, data: { closedAt: new Date() } }); }

  async openSession(u: AuthUser, clinicId: string, id: string, ip?: string) {
    const c = await this.find(clinicId, id);
    if (!this.canView(u, c)) {
      await this.audit(clinicId, u.userId, id, 'ACCESS_DENIED', { ip, success: false, detail: 'camera restricted' });
      throw new ForbiddenException('You do not have access to this camera');
    }
    if (!c.isEnabled) { await this.audit(clinicId, u.userId, id, 'ACCESS_DENIED', { ip, success: false, detail: 'camera disabled' }); throw new ConflictException('This camera is disabled'); }
    const provider = this.providerFor(c.provider.key);
    const blocked = provider.playbackBlockedReason(this.ref(c));
    if (blocked) { await this.audit(clinicId, u.userId, id, 'LIVE_STREAM_OPENED', { ip, success: false, detail: blocked }); throw new HttpException(blocked, HttpStatus.SERVICE_UNAVAILABLE); }
    if (!c.isSimulated && c.status !== 'ONLINE') {
      await this.audit(clinicId, u.userId, id, 'LIVE_STREAM_OPENED', { ip, success: false, detail: `camera status ${c.status}` });
      throw new HttpException(`Camera is ${c.status.toLowerCase()}${c.lastError ? `: ${c.lastError}` : ''}`, HttpStatus.SERVICE_UNAVAILABLE);
    }
    const now = new Date();
    const active = await this.prisma.cctvStreamSession.count({ where: { userId: u.userId, closedAt: null, expiresAt: { gt: now } } });
    if (active >= MAX_ACTIVE_PER_USER) throw new HttpException(`You can watch at most ${MAX_ACTIVE_PER_USER} cameras at once. Close one first.`, HttpStatus.TOO_MANY_REQUESTS);

    const token = randomToken(32);
    const session = await this.prisma.cctvStreamSession.create({ data: { clinicId, cameraId: id, userId: u.userId, tokenHash: sha256(token), expiresAt: new Date(now.getTime() + SESSION_TTL_SEC() * 1000) } });
    await this.audit(clinicId, u.userId, id, 'LIVE_STREAM_OPENED', { ip, detail: c.isSimulated ? 'simulated placeholder' : 'hls' });
    if (c.isSimulated) {
      return { sessionId: session.id, mode: 'simulated' as const, simulated: true, expiresAt: session.expiresAt, ttlSeconds: SESSION_TTL_SEC(), notice: 'SIMULATED – demo placeholder. This is not a real camera feed.' };
    }
    return { sessionId: session.id, mode: 'hls' as const, simulated: false, expiresAt: session.expiresAt, ttlSeconds: SESSION_TTL_SEC(), playbackUrl: `/api/admin/cctv/stream/${token}/manifest.m3u8` };
  }

  private async ownSession(u: AuthUser, clinicId: string, sessionId: string) {
    const s = await this.prisma.cctvStreamSession.findFirst({ where: { id: sessionId, clinicId, userId: u.userId } });
    if (!s) throw new NotFoundException('Session not found');
    return s;
  }
  async heartbeat(u: AuthUser, clinicId: string, sessionId: string) {
    const s = await this.ownSession(u, clinicId, sessionId);
    const now = Date.now();
    if (s.closedAt || s.expiresAt.getTime() <= now) throw new HttpException('Session has expired', HttpStatus.GONE);
    if (now - s.createdAt.getTime() > SESSION_MAX_AGE_MS) { await this.prisma.cctvStreamSession.update({ where: { id: s.id }, data: { closedAt: new Date() } }); throw new HttpException('Session reached its maximum length – reopen the camera', HttpStatus.GONE); }
    const cam = await this.find(clinicId, s.cameraId).catch(() => null);
    if (!cam || !cam.isEnabled || !this.canView(u, cam)) { await this.prisma.cctvStreamSession.update({ where: { id: s.id }, data: { closedAt: new Date() } }); throw new HttpException('Access to this camera was removed', HttpStatus.GONE); }
    const expiresAt = new Date(now + SESSION_TTL_SEC() * 1000);
    await this.prisma.cctvStreamSession.update({ where: { id: s.id }, data: { expiresAt } });
    return { expiresAt };
  }
  async closeSession(u: AuthUser, clinicId: string, sessionId: string, ip?: string) {
    const s = await this.ownSession(u, clinicId, sessionId);
    if (!s.closedAt) {
      await this.prisma.cctvStreamSession.update({ where: { id: s.id }, data: { closedAt: new Date() } });
      await this.audit(clinicId, u.userId, s.cameraId, 'LIVE_STREAM_CLOSED', { ip });
    }
    return { closed: true };
  }

  /** Resolves a playback token to its camera. The token alone is not enough – it must belong to the signed-in user. */
  async authorizeToken(u: AuthUser, clinicId: string, token: string) {
    if (!/^[a-f0-9]{64}$/.test(token)) throw new NotFoundException();
    const s = await this.prisma.cctvStreamSession.findUnique({ where: { tokenHash: sha256(token) } });
    if (!s || s.userId !== u.userId || s.clinicId !== clinicId) throw new NotFoundException();
    if (s.closedAt || s.expiresAt.getTime() <= Date.now()) throw new HttpException('Stream session expired', HttpStatus.GONE);
    const cam = await this.find(clinicId, s.cameraId).catch(() => null);
    if (!cam || !cam.isEnabled || !this.canView(u, cam)) throw new ForbiddenException('Access to this camera was removed');
    return { session: s, camera: cam, provider: this.providerFor(cam.provider.key), ref: this.ref(cam) };
  }

  // ───── access log ─────
  private logWhere(clinicId: string, q: LogsQueryDto): Prisma.CctvAccessLogWhereInput {
    return {
      clinicId, ...(q.cameraId ? { cameraId: q.cameraId } : {}), ...(q.userId ? { userId: q.userId } : {}), ...(q.action ? { action: q.action } : {}),
      ...(q.success ? { success: q.success === 'true' } : {}),
      ...(q.from || q.to ? { createdAt: { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lte: new Date(q.to) } : {}) } } : {}),
    };
  }
  async logs(clinicId: string, q: LogsQueryDto) {
    const where = this.logWhere(clinicId, q);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.cctvAccessLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip: skip(q.page, q.limit), take: q.limit, include: { user: { select: { name: true } }, camera: { select: { cameraName: true } } } }),
      this.prisma.cctvAccessLog.count({ where }),
    ]);
    return { items: items.map(({ user, camera, ...l }) => ({ ...l, userName: user?.name ?? null, cameraName: camera?.cameraName ?? null })), meta: pageMeta(total, q.page, q.limit) };
  }
  async exportLogs(clinicId: string, q: LogsQueryDto) {
    const rows = await this.prisma.cctvAccessLog.findMany({ where: this.logWhere(clinicId, q), orderBy: { createdAt: 'desc' }, take: 5000, include: { user: { select: { name: true } }, camera: { select: { cameraName: true } } } });
    return rows;
  }
  providersList() { return this.prisma.cctvProvider.findMany({ where: { isActive: true }, select: { key: true, name: true }, orderBy: { name: 'asc' } }); }
}
