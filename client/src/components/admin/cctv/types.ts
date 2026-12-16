export type CamStatus = 'ONLINE' | 'OFFLINE' | 'ERROR' | 'UNCONFIGURED';
export interface Camera {
  id: string; cameraName: string; cameraIdentifier: string; location: string; status: CamStatus; isEnabled: boolean; isSimulated: boolean;
  privacyMaskNote?: string | null; provider: { key: string; name: string }; lastStatusAt?: string | null; lastConnectedAt?: string | null; lastError?: string | null;
  live: boolean; canView: boolean; restricted: boolean;
  // managers only
  gatewayStreamName?: string | null; connectionReference?: string | null; accessUserIds?: string[];
}
export interface StreamSession { sessionId: string; mode: 'hls' | 'simulated'; simulated: boolean; expiresAt: string; ttlSeconds: number; playbackUrl?: string; notice?: string }
export interface AccessLogRow { id: string; action: string; success: boolean; detail?: string | null; ip?: string | null; createdAt: string; userName?: string | null; cameraName?: string | null }
