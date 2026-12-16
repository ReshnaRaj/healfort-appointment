# Deployment guide

Two Node processes plus MySQL: **Next.js** (admin UI) and **NestJS** (API). Put both behind one HTTPS reverse proxy; the browser only needs to reach Next.js. The public website is deployed separately and needs network access to the API.

```
browser ──HTTPS──▶ reverse proxy ──▶ Next.js :9003 ──/api/*──▶ NestJS :4000 ──▶ MySQL
                                                                     └──▶ CCTV gateway (private network)
```

## 1. Build

```bash
# server
cd server && npm ci && npm run build        # prisma generate + nest build → dist/
# admin UI
cd ../client && npm ci && npm run build
```

## 2. Environment

### Server (`server/.env`)

| Variable | Notes |
|---|---|
| `NODE_ENV=production` | Disables Swagger and the demo seed by default |
| `DATABASE_URL` | `mysql://user:pass@host:3306/db` — a dedicated least-privilege user |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | **Required, distinct, ≥48 random bytes** (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`) |
| `COOKIE_SECURE=true` | Required behind HTTPS |
| `CORS_ORIGINS`, `APP_URL` | Origin of the admin UI, e.g. `https://admin.example.com` |
| `TRUST_PROXY=true` | Behind a reverse proxy, so rate limiting/logs see real client IPs |
| `PUBLIC_CLINIC_SLUG` | Clinic served by the public website |
| `SMTP_*` | Password-reset email (optional; without it reset links are not delivered) |
| `ACCESS_TOKEN_TTL_MIN`, `REFRESH_TOKEN_TTL_DAYS`, `RATE_LIMIT_PER_MIN` | Tuning |
| `CCTV_*` | See [CCTV.md](CCTV.md) |
| `SEED_SUPER_ADMIN_PASSWORD`, `SEED_CLINIC_ADMIN_PASSWORD`, `SEED_STAFF_PASSWORD` | Seed only. **Required in production** — the seed aborts if a password variable is unset (the dev default is used only outside production) |
| `SEED_DEMO_DATA=true` | Include fictional demo data in production (normally leave unset) |

### Client (`client/.env.local` / process env)

`BACKEND_URL` — internal URL of the API (read at **build time** for the rewrite; rebuild if it changes). The public website needs its own `BACKEND_URL` pointing at the same API.

## 3. Database

```bash
cd server
npm run db:deploy      # prisma migrate deploy — applies committed migrations only
npm run db:seed        # creates the clinic, roles and admin accounts (idempotent)
```

In production the seed creates the foundation (clinic, settings, admin users) only. Change the seeded admin passwords on first login, and remove accounts you do not need. Take backups of MySQL before every migration.

## 4. Run

```bash
cd server && npm start          # node dist/main.js, PORT=4000
cd client && npm start          # port 9003
```

Use a process manager (systemd, pm2, containers). Uploaded images are stored in `server/uploads/` — mount it on persistent storage and include it in backups.

## 5. Production checklist

- [ ] HTTPS everywhere; `COOKIE_SECURE=true`; HSTS at the proxy
- [ ] Strong, unique JWT secrets; seed passwords changed/overridden
- [ ] `NODE_ENV=production`; Swagger off (or restricted) unless you need it
- [ ] MySQL not exposed publicly; app user has only the privileges it needs
- [ ] CCTV gateway reachable by the server only (never published)
- [ ] `TRUST_PROXY` set correctly; proxy forwards `X-Forwarded-For`
- [ ] Backups for MySQL and `server/uploads/`
- [ ] Time zone: the clinic offset is `CLINIC_UTC_OFFSET_MIN` (default +05:30); MySQL runs in UTC

## 6. Security notes

- Auth cookies are HttpOnly, SameSite=Lax; refresh tokens are rotated and hashed (SHA-256) at rest, reuse revokes the family. Accounts lock for 15 minutes after 5 failed logins.
- Every `/admin` route is permission-checked and scoped to the session's clinic. Only a Super Admin can switch clinic (`X-Clinic-Id`).
- Inputs are validated (whitelist, forbid unknown fields), HTML is stripped from text fields, URLs are restricted to safe schemes, Mongo-style operator keys are removed, CSV exports neutralise formula injection.
- Public endpoints are rate limited; booking is additionally throttled.
- Secrets (camera URLs/passwords, gateway credentials) live only in server env and are never returned by any API.
- The Next.js build currently keeps the project's pre-existing `ignoreBuildErrors` / `ignoreDuringBuilds` flags; `npx tsc --noEmit` is clean and should be run in CI.
