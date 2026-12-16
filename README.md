# HealFort Hospital — Clinic Management Admin Panel

A multi-clinic clinic-management system. The public hospital website lives in the separate [HealthforH repository](https://github.com/Arjun-venugopal/Healforthospital) and reads from this API.

| Part | Stack | Location |
|---|---|---|
| Admin UI | Next.js 15 (App Router), Tailwind, shadcn/ui, Recharts, hls.js | `client/` |
| API | NestJS 12, Prisma 7, MySQL 8 | `server/` |
| Streaming gateway (optional) | go2rtc-compatible (RTSP → HLS) | see [docs/CCTV.md](docs/CCTV.md) |

The browser only talks to Next.js. `/api/*` is proxied to the server (`BACKEND_URL`), so auth cookies are same-origin (HttpOnly, SameSite=Lax) and no CORS is needed in the browser.

## Features

- **Auth & access:** JWT in HttpOnly cookies, refresh-token rotation with reuse detection, 5-failure/15-minute lockout, password reset, role-based permissions (Super Admin, Clinic Admin, Receptionist, Doctor) with per-user overrides, strict clinic-level tenant isolation.
- **Appointments:** calendar + list, slot generation from doctor schedules/leave/holidays, conflict-proof booking (row lock + unique slot reservation), public booking form.
- **Multi-clinic management (Super Admin):** create, view, edit and deactivate clinics from **Clinics**, and switch the whole panel into any clinic from the header. See [Multi-clinic](#multi-clinic-management).
- **Doctors, patients, departments, services** with search, pagination and soft state.
- **Dashboard & reports:** KPIs, charts, revenue (PAID only), CSV export with formula-injection protection.
- **Website content (CMS):** draft/publish pages, testimonials, gallery, blog; the public website reads only published content through `/api/public/*`.
- **Settings & branding:** working hours, holidays, contact, social links, colours.
- **CCTV:** provider adapters, short-lived stream sessions, per-user/per-camera access, access logs. Camera credentials never reach the browser. See [docs/CCTV.md](docs/CCTV.md).
- **Activity logs:** audit trail of sensitive actions, filterable and exportable.
- **API docs:** Swagger UI at `/api/docs` (enabled outside production, or with `ENABLE_SWAGGER=true`).

## Repository layout

```
client/    Admin UI — Next.js 15, Tailwind, shadcn/ui        (own package.json, port 9003)
server/    API — NestJS 12, Prisma 7, MySQL 8                (own package.json, port 4000)
docs/      deployment + CCTV guides
docker-compose.yml   development MySQL
```

`client/` and `server/` are independent projects: each has its own `package.json`, lockfile, `.env` and `node_modules`. There is no root package.json, so run every npm command inside the folder it belongs to.

## Quick start (development)

Requirements: Node 20+ (tested on 24), npm, Docker (for MySQL only).

### 1. Database (repo root)

```bash
docker compose up -d            # MySQL 8.4 on host port 3317 — dev credentials only
```

### 2. Server — install and run on its own

```bash
cd server
cp .env.example .env            # then set JWT_ACCESS_SECRET / JWT_REFRESH_SECRET
npm install
npx prisma generate
npm run db:deploy               # apply migrations
npm run db:seed                 # clinic, users, demo data
npm run start:dev               # http://localhost:4000  (Swagger: /api/docs)
```

The server needs only MySQL. It does not need the client; you can exercise it with Swagger or curl.

### 3. Client — install and run on its own

```bash
cd client
cp .env.example .env.local      # BACKEND_URL=http://localhost:4000
npm install
npm run dev                     # http://localhost:9003  → /admin/login
```

The client needs the server running to log in or load data (the login page itself renders without it). It talks to the server only through `BACKEND_URL`.

### Demo accounts (development seed)

All use the dev default password `Demo@12345` unless `SEED_*_PASSWORD` is set:

| Role | Email |
|---|---|
| Super Admin | `superadmin@demo.clinic` |
| Clinic Admin | `admin@demo.clinic` |
| Receptionist | `reception1@demo.clinic`, `reception2@demo.clinic` |
| Doctor | `doctor@demo.clinic` |

The seed is idempotent (safe to re-run). Demo data (25 fictional patients, 40 appointments, 10 services, doctors, leave, CMS, testimonials, 4 **simulated** cameras) is created only outside production unless `SEED_DEMO_DATA=true`. **Never run the dev defaults in production** — see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Tests

```bash
# Server e2e (needs the MySQL container; uses database healforthospital_test)
cd server && npm run test:e2e         # 9 suites, real HTTP + real DB

# Client unit/component tests (no database needed)
cd client && npm test

# Type checks
cd client && npx tsc --noEmit
cd server && npx tsc --noEmit
```

## Project layout

```
client/src/app/admin/(panel)/…   admin pages
client/src/components/admin/…    admin components
client/src/lib/api/client.ts     API client (silent refresh)
server/src/<module>/             one folder per module (auth, appointments, cctv, reports, …)
server/prisma/                   schema, migrations, seed.ts, seed-demo.ts
server/test/                     e2e suites
```

## Other documentation

- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — environment variables, production checklist, security notes
- [docs/CCTV.md](docs/CCTV.md) — gateway setup, camera configuration, privacy

## Multi-clinic management

Every record belongs to one clinic and every API query is filtered by the caller's clinic. Only a **Super Admin** (permission `clinics:manage`) sees the **Clinics** page and the clinic switcher.

- **Clinics page** (`/admin/clinics`): search, paginate, view, edit (name, active/inactive), switch. **Add new clinic** creates the clinic, its default settings and its first Clinic Admin in one transaction (`POST /api/admin/clinics`). Slugs and admin emails must be unique; a clinic's slug cannot be changed. You cannot deactivate your own clinic.
- **Switcher** (header): picks the clinic the panel acts in. The client then sends `X-Clinic-Id` on every clinic-scoped request, so all pages, lists and writes use that clinic. A banner reminds you while you are in another clinic, and **Return to my own clinic** drops the header again.
- **Persistence:** the choice is kept in `sessionStorage` (survives refresh and navigation in that tab, gone when the tab closes, not shared between tabs). After a refresh it is only restored once the server confirms the clinic still exists and is active.
- **Security:** the browser only *asks* for a clinic. The server honours `X-Clinic-Id` for Super Admins only, rejects malformed (400) or unknown (404) ids, ignores it for everyone else, and still applies the normal permission checks. Clinic Admins and other roles cannot see the Clinics page or switcher, and get 403 from the clinic endpoints.
- **Not clinic-scoped:** `/auth/*` and `/admin/clinics*` never carry the header.

## Connecting the public website

Run the website (port 9002) alongside this repo and set `BACKEND_URL` in its `.env.local` to this API's URL. It uses only `/api/public/*` and `/api/uploads/*`.
