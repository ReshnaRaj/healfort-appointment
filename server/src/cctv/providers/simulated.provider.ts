import { CameraProvider, CameraRef, TestResult } from './provider.interface';

/** Demo adapter: no network, no video. The UI renders an explicit "SIMULATED" placeholder. */
export class SimulatedProvider implements CameraProvider {
  readonly key = 'simulated';
  readonly simulated = true;
  async testConnection(_cam: CameraRef): Promise<TestResult> {
    return { ok: true, status: 'ONLINE', message: 'Simulated camera – there is no real video feed.', latencyMs: 0 };
  }
  upstreamManifest() { return null; }
  playbackBlockedReason() { return null; }
}
