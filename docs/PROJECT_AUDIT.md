# VTOP — Project Audit Report

**Audit Date:** 2026-12-08  
**Workspace:** `d:\VTOP`  
**Environment:** Windows, Node.js v24.22.3 (built-in `node:sqlite`), npm 11.19.1, Git 2.56.0, Python 3.14.8. Local Docker and PostgreSQL CLI are not installed on this host.

## 1. Initial Scan Findings

| Area | Status | Findings |
|---|---|---|
| Existing Source Code | Empty (`0` files) | Workspace `d:\VTOP` initialized as a greenfield repository. |
| Frontend / Routes / Components | NOT_IMPLEMENTED | No existing frontend bundle or UI tree. |
| Backend / API / WebSocket | NOT_IMPLEMENTED | No existing server, routes, or realtime layer. |
| Database Schema & Migrations | NOT_IMPLEMENTED | No existing schema or migrations. |
| Auth & Authorization | NOT_IMPLEMENTED | No existing auth or RBAC. |
| Livestream / WebRTC / PK | NOT_IMPLEMENTED | No existing media signaling or PK engine. |
| Mock / Hardcoded / Dead Code | N/A | Clean greenfield workspace; zero legacy mock data or dead code. |

## 2. Chosen Production-Ready Architecture

To deliver a complete, locally verifiable, production-deployable platform without unnecessary microservice overhead:

- **Monorepo (npm workspaces):** `shared/`, `server/`, `client/`.
- **Frontend (`client/`):** React 19 + TypeScript + Vite + Tailwind CSS v4 + Lucide Icons + Socket.IO Client + WebRTC + PWA Service Worker.
  - **Strict Mobile UI Only:** Single-column mobile application shell (`max-width: 600px` centered on desktop/tablet, `100%` width on mobile), natural Facebook-Mobile-inspired design system, Vietnamese default (`Be Vietnam Pro` / system fallback), Light & Dark mode, 44x44px minimum touch targets, 16-18px readable body text, zero desktop sidebars or AI-template gradients.
- **Backend (`server/`):** Modular Monolith using Node.js 24 + Express 5 + Socket.IO + Zod validation + bcryptjs + JWT (access + refresh sessions) + Multer secure uploads + Helmet + rate limiting.
- **Database:** Native ACID SQLite (`node:sqlite` `DatabaseSync` with WAL mode, `PRAGMA foreign_keys = ON`, `BEGIN IMMEDIATE` atomic transactions) for zero-friction local/CI verification, plus PostgreSQL production schema/migrations & `docker-compose.yml` (PostgreSQL + Redis + coturn STUN/TURN) for production deployment.
- **Realtime & Media:** Socket.IO for authenticated realtime messaging, presence, live chat, floating hearts, notifications, server-authoritative PK state machine, and WebRTC signaling (calls + livestream/co-host). Media streams use WebRTC PeerConnections with configurable STUN/TURN (never proxied raw video over standard WebSocket).
- **Financial Integrity (VTOP Coin & Gifts):** Integer-only (no floating point) immutable ledger (`wallet_ledger`), atomic DB transactions, idempotency keys, HMAC-verified payment adapter webhooks, spend limits, large-transaction confirmation, audit logs, and admin RBAC.

## 3. External Infrastructure Blockers (Documented Transparently)

- **Payment Provider Live Credentials:** Real Stripe/VNPay/MoMo merchant keys are not provided in the local environment. We implement a real payment adapter architecture with HMAC-SHA256 webhook verification (`vtop-sandbox` + pluggable `stripe`/`vnpay` adapters) and never credit coins on browser redirects.
- **Dedicated TURN / SFU Server:** Local host has no Docker/coturn running. WebRTC uses configurable `STUN_URLS` / `TURN_URL` via `.env` and includes `docker-compose.yml` coturn service config for production.
- **Google OAuth / SMTP / SMS:** Supported via optional `.env` configuration; local dev provides verified email/OTP workflows with transparent server-logged delivery when SMTP is unconfigured.
- **Real Money Payouts:** Gated behind `ENABLE_REAL_PAYOUTS=false` and KYC/legal verification checks as required.
