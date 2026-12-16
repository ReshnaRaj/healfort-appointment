# CCTV module

## Design

- **Browser never sees camera credentials or RTSP URLs.** Cameras reference a server-side secret as `env:NAME` (e.g. `env:CCTV_CAM_ENTRANCE`); raw `rtsp://…` values are rejected by the API.
- A **gateway** (go2rtc-compatible) converts RTSP to HLS. The server registers the stream with the gateway, then proxies playlists/segments to the user.
- Viewing requires the right permission **and** access to that specific camera. Each view creates a **stream session**: a random 256-bit token (only its SHA-256 is stored), 120 s TTL renewed by heartbeat while the viewer is open, max 4 h, max 4 concurrent sessions per user. The proxy needs both the user's login cookie and the token.
- Every list/view/test/close is written to the CCTV access log (exportable as CSV).
- The viewer is muted with no controls. **Audio must be disabled at the gateway** (see below) — the UI cannot enforce it.
- Cameras whose provider is `simulated` are labelled as simulated and are never shown as live.

## Providers

| Provider | Use |
|---|---|
| `simulated` | Demo/testing; generates a placeholder, clearly labelled |
| `go2rtc` | RTSP via go2rtc |
| `onvif-nvr` | NVR/ONVIF RTSP endpoints, through the same gateway adapter |

HLS only (no WebRTC). Expect a few seconds of latency.

## Gateway setup (go2rtc example)

Run go2rtc on a private network the server can reach, e.g. `go2rtc.yaml`:

```yaml
api:
  listen: "127.0.0.1:1984"       # bind privately; never publish this port
  username: gateway
  password: change-me             # matches CCTV_GATEWAY_AUTH=gateway:change-me
streams: {}                       # the server registers streams dynamically
```

Backend env:

```
CCTV_GATEWAY_URL=http://127.0.0.1:1984
CCTV_GATEWAY_AUTH=gateway:change-me
CCTV_SESSION_TTL_SEC=120
CCTV_CAM_ENTRANCE=rtsp://user:password@192.168.1.50:554/stream1
```

Then in **Admin → CCTV → Manage**, add a camera with provider `go2rtc` and connection reference `env:CCTV_CAM_ENTRANCE`, grant access to the roles/users who may watch it, and use **Test connection**.

### Disabling audio

The viewer is muted, but the stream may still carry audio. Configure the gateway source to drop it (for go2rtc, an `ffmpeg:` source that copies video only and omits audio — check the go2rtc documentation for the exact syntax of your version) and verify with a player that no audio track is present. This has not been verified against a real gateway here. Recording audio of patients may be unlawful in your jurisdiction; confirm local rules.

## Privacy and legal

Place cameras only in permitted areas (never treatment rooms, toilets, changing areas), display notices, restrict access to the minimum set of staff, and review the access log regularly. Retention/recording is outside this module — it is live view only.

## What is verified

Automated tests cover permissions, tenant isolation, token lifecycle, playlist rewriting and the same-origin guard against a **mock gateway**. Streaming against a real camera/go2rtc has not been exercised in this repository — validate it on your hardware before relying on it.
