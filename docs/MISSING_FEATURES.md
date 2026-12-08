# VTOP — External Infrastructure Blockers (Transparent Status)

All software features, backend APIs, database persistence, realtime Socket.IO events, WebRTC signaling, PK state machine, immutable coin ledger, HMAC payment webhook verification, and Strict Mobile UI are **implemented and verified**.

The following items require external production infrastructure/credentials outside this local machine:
1. **Live Payment Gateway Credentials:** Stripe / VNPay / MoMo live merchant secrets must be configured in `.env` (`PAYMENT_PROVIDER`, `PAYMENT_WEBHOOK_SECRET`). Local testing uses the HMAC-verified `vtop-sandbox` adapter (automatically disabled in `NODE_ENV=production`).
2. **Production TURN / SFU Media Server:** `docker-compose.yml` includes `coturn` configuration and `/api/v1/live/ice-config` serves `STUN_URLS` / `TURN_URL` from `.env`. A dedicated TURN/SFU host is required for large-scale production streaming.
3. **Real Money Creator Payouts:** Intentionally gated behind `ENABLE_REAL_PAYOUTS=false` and feature flag `real_payouts=0` until KYC and local legal compliance are completed.
4. **SMTP / Google OAuth Credentials:** Optional `.env` keys (`SMTP_*`, `GOOGLE_CLIENT_*`) ready for production activation.
