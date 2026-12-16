'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Loader2, ShieldAlert } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { api, ApiError, clinicHeaders, getActiveClinicId } from '@/lib/api/client';
import { fmtDateTime } from '@/lib/utils/datetime';
import type { Camera, StreamSession } from './types';

type Phase = { kind: 'connecting' } | { kind: 'playing'; session: StreamSession } | { kind: 'simulated'; session: StreamSession } | { kind: 'error'; message: string };

/** Animated test card. It deliberately cannot be mistaken for a real feed. */
function SimulatedFeed({ camera }: { camera: Camera }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current; const ctx = cv?.getContext('2d'); if (!cv || !ctx) return;
    let raf = 0; let t = 0;
    const bars = ['#c0c0c0', '#c0c000', '#00c0c0', '#00c000', '#c000c0', '#c00000', '#0000c0'];
    const draw = () => {
      const { width: w, height: h } = cv; t += 1;
      bars.forEach((c, i) => { ctx.globalAlpha = 0.35; ctx.fillStyle = c; ctx.fillRect((i * w) / bars.length, 0, w / bars.length + 1, h); });
      ctx.globalAlpha = 1; ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(0, (t * 2) % h, w, 3);
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className="relative aspect-video overflow-hidden rounded-lg bg-black" role="img" aria-label={`Simulated placeholder for ${camera.cameraName}. Not a real camera feed.`}>
      <canvas ref={ref} width={640} height={360} className="h-full w-full" />
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center text-white">
        <ShieldAlert className="h-10 w-10" aria-hidden />
        <p className="text-2xl font-bold tracking-wide">SIMULATED</p>
        <p className="max-w-sm text-sm opacity-90">Demo placeholder — this is <b>not</b> a real camera feed. Nothing is being monitored or recorded.</p>
      </div>
      <Badge className="absolute left-3 top-3 bg-amber-500 text-black hover:bg-amber-500">SIMULATED</Badge>
    </div>
  );
}

export function ViewerDialog({ camera, onClose }: { camera: Camera | null; onClose: () => void }) {
  const [phase, setPhase] = useState<Phase>({ kind: 'connecting' });
  const video = useRef<HTMLVideoElement>(null);
  const sessionId = useRef<string | null>(null);
  const [now, setNow] = useState(() => new Date());

  const closeSession = useCallback(() => {
    const id = sessionId.current; sessionId.current = null;
    if (id) void api.post(`/admin/cctv/sessions/${id}/close`).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!camera) return;
    let cancelled = false; let hls: { destroy: () => void } | null = null; let beat: ReturnType<typeof setInterval> | null = null;
    setPhase({ kind: 'connecting' });

    (async () => {
      try {
        const { data: s } = await api.post<StreamSession>(`/admin/cctv/cameras/${camera.id}/sessions`);
        if (cancelled) { void api.post(`/admin/cctv/sessions/${s.sessionId}/close`).catch(() => undefined); return; }
        sessionId.current = s.sessionId;
        // Renew well before the short-lived token expires; stop (and say so) if the server ended the session.
        beat = setInterval(() => {
          api.post(`/admin/cctv/sessions/${s.sessionId}/heartbeat`).catch((e) => {
            if (e instanceof ApiError && (e.status === 410 || e.status === 404)) {
              setPhase({ kind: 'error', message: e.message || 'The viewing session ended. Reopen the camera.' });
              if (beat) clearInterval(beat);
            }
          });
        }, Math.max(15, Math.floor(s.ttlSeconds / 2.5)) * 1000);

        if (s.mode === 'simulated') { setPhase({ kind: 'simulated', session: s }); return; }
        const el = video.current;
        if (!el || !s.playbackUrl) throw new Error('No playback URL');
        // Native HLS cannot add request headers, so while a Super Admin is viewing another clinic the stream must go through hls.js.
        if (!getActiveClinicId() && el.canPlayType('application/vnd.apple.mpegurl')) {
          el.src = s.playbackUrl; await el.play().catch(() => undefined); setPhase({ kind: 'playing', session: s }); return;
        }
        const Hls = (await import('hls.js')).default;
        if (!Hls.isSupported()) throw new Error('This browser cannot play the stream.');
        const h = new Hls({ lowLatencyMode: true, xhrSetup: (x) => { x.withCredentials = true; for (const [k, val] of Object.entries(clinicHeaders())) x.setRequestHeader(k, val); } });
        hls = h;
        h.on(Hls.Events.ERROR, (_e, d) => { if (d.fatal) setPhase({ kind: 'error', message: 'The stream was interrupted. Close and reopen the camera.' }); });
        h.on(Hls.Events.MANIFEST_PARSED, () => { void el.play().catch(() => undefined); setPhase({ kind: 'playing', session: s }); });
        h.loadSource(s.playbackUrl); h.attachMedia(el);
      } catch (e) {
        if (!cancelled) setPhase({ kind: 'error', message: e instanceof ApiError ? e.message : (e as Error).message || 'Could not open the camera' });
      }
    })();

    return () => { cancelled = true; if (beat) clearInterval(beat); hls?.destroy(); closeSession(); };
  }, [camera, closeSession]);

  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);

  return (
    <Dialog open={!!camera} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            {camera?.cameraName}
            {phase.kind === 'playing' && <Badge className="bg-red-600 hover:bg-red-600">● LIVE</Badge>}
            {camera?.isSimulated && <Badge className="bg-amber-500 text-black hover:bg-amber-500">SIMULATED</Badge>}
          </DialogTitle>
          <DialogDescription>{camera?.location}{camera?.privacyMaskNote ? ` · ${camera.privacyMaskNote}` : ''}</DialogDescription>
        </DialogHeader>
        <div className={phase.kind === 'simulated' || !camera ? 'hidden' : 'relative aspect-video overflow-hidden rounded-lg bg-black'}>
          {/* Muted with no controls: no audio, no download. The app never records. */}
          <video ref={video} muted playsInline autoPlay controls={false} disablePictureInPicture className="h-full w-full object-contain" />
          {phase.kind === 'connecting' && <div className="absolute inset-0 flex items-center justify-center text-white"><Loader2 className="mr-2 h-5 w-5 animate-spin" />Connecting…</div>}
          {phase.kind === 'error' && (
            <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/80 p-6 text-center text-white">
              <AlertTriangle className="h-8 w-8 text-amber-400" /><p className="font-medium">Camera unavailable</p><p className="max-w-md text-sm opacity-90">{phase.message}</p>
            </div>
          )}
          {phase.kind === 'playing' && <span className="absolute bottom-2 left-3 text-xs tabular-nums text-white/90">{fmtDateTime(now)}</span>}
        </div>
        {phase.kind === 'simulated' && camera && <SimulatedFeed camera={camera} />}
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Viewing is logged. No audio, no recording, no facial recognition.</span>
          <Button size="sm" variant="outline" onClick={onClose}>Close camera</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
