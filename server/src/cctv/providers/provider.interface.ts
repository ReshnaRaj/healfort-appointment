/** What an adapter needs to know about a camera. Never includes a credential – only a reference. */
export interface CameraRef {
  id: string;
  cameraIdentifier: string;
  gatewayStreamName: string | null;
  /** "env:NAME" – the secret itself lives in the server environment / gateway, never in the DB or the browser. */
  connectionReference: string | null;
}

export type ProbeStatus = 'ONLINE' | 'OFFLINE' | 'ERROR' | 'UNCONFIGURED';
export interface TestResult { ok: boolean; status: ProbeStatus; message: string; latencyMs?: number }

/**
 * Provider/adapter contract. A provider turns a camera record into (a) a health probe and
 * (b) an upstream playlist URL that only the backend ever fetches. The browser never sees either.
 */
export interface CameraProvider {
  readonly key: string;
  /** Simulated providers produce no real video and must never be presented as live. */
  readonly simulated: boolean;
  testConnection(cam: CameraRef): Promise<TestResult>;
  /** Server-side only. null when the provider has nothing to play (simulated) or is not configured. */
  upstreamManifest(cam: CameraRef): URL | null;
  /** Reason playback is unavailable (shown to the user), or null when it can be attempted. */
  playbackBlockedReason(cam: CameraRef): string | null;
}
