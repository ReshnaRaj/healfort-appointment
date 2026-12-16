import { CameraProvider, CameraRef, TestResult } from './provider.interface';

const NAME_RE = /^[A-Za-z0-9_.-]{1,120}$/;

/** Gateway configuration is read at call time (env), so it can be changed without code and is trivially testable. */
export function gatewayBase(): URL | null {
  const raw = process.env.CCTV_GATEWAY_URL?.trim();
  if (!raw) return null;
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u : null;
  } catch { return null; }
}
export function gatewayHeaders(): Record<string, string> {
  const auth = process.env.CCTV_GATEWAY_AUTH; // "user:password" – server only
  return auth ? { Authorization: `Basic ${Buffer.from(auth).toString('base64')}` } : {};
}
export async function gatewayFetch(url: URL | string, init: RequestInit & { timeoutMs?: number } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), init.timeoutMs ?? 6000);
  try { return await fetch(url, { ...init, headers: { ...gatewayHeaders(), ...(init.headers as Record<string, string>) }, signal: ctrl.signal, redirect: 'manual' }); }
  finally { clearTimeout(t); }
}

/**
 * RTSP → HLS through a streaming gateway (go2rtc compatible). The gateway holds the camera connection;
 * this app only knows a stream NAME. If a connection reference ("env:NAME") is set, the secret is resolved
 * from the server environment and pushed to the gateway – it is never logged, returned, or stored.
 * Used for both "go2rtc" and "onvif-nvr" (ONVIF/NVR sources are configured inside the gateway).
 */
export class GatewayProvider implements CameraProvider {
  readonly simulated = false;
  constructor(readonly key: string) {}

  playbackBlockedReason(cam: CameraRef): string | null {
    if (!gatewayBase()) return 'The streaming gateway is not configured on the server.';
    if (!cam.gatewayStreamName || !NAME_RE.test(cam.gatewayStreamName)) return 'This camera has no stream configured.';
    return null;
  }

  upstreamManifest(cam: CameraRef): URL | null {
    const base = gatewayBase();
    if (!base || !cam.gatewayStreamName || !NAME_RE.test(cam.gatewayStreamName)) return null;
    const u = new URL('/api/stream.m3u8', base);
    u.searchParams.set('src', cam.gatewayStreamName);
    return u;
  }

  async testConnection(cam: CameraRef): Promise<TestResult> {
    const base = gatewayBase();
    if (!base) return { ok: false, status: 'UNCONFIGURED', message: 'The streaming gateway is not configured on the server.' };
    if (!cam.gatewayStreamName || !NAME_RE.test(cam.gatewayStreamName)) return { ok: false, status: 'UNCONFIGURED', message: 'No gateway stream name is set for this camera.' };
    const started = Date.now();
    try {
      if (cam.connectionReference) {
        const secret = process.env[cam.connectionReference.replace(/^env:/, '')];
        if (!secret) return { ok: false, status: 'ERROR', message: 'The connection reference is not set in the server environment.' };
        const reg = new URL('/api/streams', base);
        reg.searchParams.set('name', cam.gatewayStreamName); reg.searchParams.set('src', secret);
        const r = await gatewayFetch(reg, { method: 'PUT' });
        if (!r.ok) return { ok: false, status: 'ERROR', message: `The gateway rejected the stream registration (HTTP ${r.status}).` };
      }
      const q = new URL('/api/streams', base); q.searchParams.set('src', cam.gatewayStreamName);
      const res = await gatewayFetch(q);
      const latencyMs = Date.now() - started;
      if (res.status === 404) return { ok: false, status: 'OFFLINE', message: 'The gateway does not know this stream.', latencyMs };
      if (!res.ok) return { ok: false, status: 'ERROR', message: `The gateway answered HTTP ${res.status}.`, latencyMs };
      const body = (await res.json().catch(() => null)) as { producers?: unknown[] } | null;
      // Only the COUNT is used – producer URLs can contain camera credentials and are discarded.
      const producers = Array.isArray(body?.producers) ? body!.producers!.length : 0;
      return producers > 0
        ? { ok: true, status: 'ONLINE', message: 'Stream source is reachable through the gateway.', latencyMs }
        : { ok: false, status: 'OFFLINE', message: 'The gateway has no active source for this stream.', latencyMs };
    } catch (e) {
      const aborted = (e as Error).name === 'AbortError';
      return { ok: false, status: 'ERROR', message: aborted ? 'The gateway did not respond in time.' : 'The gateway could not be reached.' };
    }
  }
}
