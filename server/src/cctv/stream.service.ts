import { BadGatewayException, Injectable, NotFoundException } from '@nestjs/common';
import { gatewayBase, gatewayFetch } from './providers/gateway.provider';
import { CameraProvider, CameraRef } from './providers/provider.interface';

const MAX_SEGMENT_BYTES = 20 * 1024 * 1024;
const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64url');
const unb64 = (s: string) => Buffer.from(s, 'base64url').toString('utf8');

export interface Proxied { body: Buffer; contentType: string }

/**
 * Backend-mediated playback: the browser only ever talks to this server, with its own session cookie PLUS a
 * short-lived token. The gateway address, stream names, and any camera credentials stay on the server.
 */
@Injectable()
export class StreamService {
  /** Rewrites every URI in a playlist so it points back at our proxy – and refuses anything that leaves the gateway. */
  private rewrite(manifest: string, base: URL, gwOrigin: string): string {
    const map = (uri: string) => {
      const abs = new URL(uri, base);
      if (abs.origin !== gwOrigin) throw new BadGatewayException('The gateway referenced an unexpected host');
      return `seg/${b64(abs.pathname + abs.search)}`;
    };
    return manifest.split(/\r?\n/).map((line) => {
      if (!line.trim()) return line;
      if (line.startsWith('#')) return line.replace(/URI="([^"]+)"/g, (_m, u: string) => `URI="${map(u)}"`);
      return map(line.trim());
    }).join('\n');
  }

  async manifest(provider: CameraProvider, cam: CameraRef): Promise<Proxied> {
    const url = provider.upstreamManifest(cam);
    const gw = gatewayBase();
    if (!url || !gw) throw new NotFoundException();
    return this.fetchAndMaybeRewrite(url, gw.origin);
  }

  async segment(encoded: string): Promise<Proxied> {
    const gw = gatewayBase();
    if (!gw) throw new NotFoundException();
    let path: string;
    try { path = unb64(encoded); } catch { throw new NotFoundException(); }
    if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\') || path.length > 2000) throw new NotFoundException();
    const url = new URL(path, gw);
    if (url.origin !== gw.origin) throw new NotFoundException();
    return this.fetchAndMaybeRewrite(url, gw.origin);
  }

  private async fetchAndMaybeRewrite(url: URL, gwOrigin: string): Promise<Proxied> {
    let res: Response;
    try { res = await gatewayFetch(url, { timeoutMs: 8000 }); } catch { throw new BadGatewayException('The streaming gateway is unavailable'); }
    if (!res.ok) throw new BadGatewayException('The stream is not available right now');
    const type = res.headers.get('content-type') ?? 'application/octet-stream';
    const isPlaylist = /mpegurl/i.test(type) || url.pathname.endsWith('.m3u8');
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_SEGMENT_BYTES) throw new BadGatewayException('Stream segment too large');
    if (isPlaylist) return { body: Buffer.from(this.rewrite(buf.toString('utf8'), url, gwOrigin), 'utf8'), contentType: 'application/vnd.apple.mpegurl' };
    return { body: buf, contentType: type };
  }
}
