# VTOP — Production Deployment & Operations Guide

## 1. Environments
- **Development:** `npm run dev` (Vite dev server on `:5173` proxying to Express + Socket.IO on `:4000`, SQLite WAL database at `server/data/vtop.sqlite`).
- **Staging / Production:** `docker compose up -d --build` (runs VTOP Node 24 container + PostgreSQL 16 + Redis 7 + coturn STUN/TURN).

## 2. Environment Variables (`.env`)
Copy `.env.example` to `.env` and set strong random secrets before production deployment:
- `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` (minimum 32 random bytes each).
- `PAYMENT_PROVIDER` (`stripe` / `vnpay` / `momo`) and `PAYMENT_WEBHOOK_SECRET` (HMAC-SHA256 verification).
- `STUN_URLS`, `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL` for low-latency WebRTC calls and livestreaming across NATs.
- `ENABLE_REAL_PAYOUTS=false` until KYC and local legal compliance are complete.

## 3. Health & Readiness Checks
- Endpoint: `GET /api/v1/health`
- Returns `200 OK` with `{ status: "ok", uptimeSec }` when the database responds to `SELECT 1`, or `503 Service Unavailable` if degraded.
- Configured automatically in `Dockerfile` `HEALTHCHECK`.

## 4. Database Migrations & Backup / Restore
- Apply migrations: `npm run db:migrate`
- Seed system catalog (gifts, coin packages, feature flags): `npm run db:seed`
- Create verified hot backup (SQLite `VACUUM INTO` + `PRAGMA integrity_check`):
  ```bash
  node scripts/backup-db.mjs
  ```
- **Disaster Recovery:** Restore the latest verified `.sqlite` snapshot (or `pg_restore` dump in PostgreSQL production), run `npm run db:migrate`, verify `GET /api/v1/health`, and reconcile `wallet_ledger` against `users.coin_balance`.

## 5. Security Checklist
- Terminate HTTPS / WSS (`wss://`) at reverse proxy (Nginx / Cloudflare / Caddy) with HSTS enabled.
- Never expose `vtop-sandbox` payment mode in production (`NODE_ENV=production` disables `/wallet/sandbox/confirm-order`).
- Review `audit_logs` regularly via `/admin` (RBAC-protected for `admin` / `super_admin`).
