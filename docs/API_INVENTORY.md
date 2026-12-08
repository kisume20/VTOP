# VTOP — API & Realtime Event Inventory

*(Updated as modules are implemented and verified.)*

## REST API Domains (`/api/v1/...`)
- `/api/v1/health` — Liveness & readiness probes
- `/api/v1/auth/*` — Register, login, refresh, logout, verify-email, otp, forgot/reset/change-password, 2fa, sessions, privacy, export-data, delete-account
- `/api/v1/users/*` — Profiles, avatar/cover upload, friends, requests, suggestions, follow, block, mute, restrict
- `/api/v1/posts/*` & `/api/v1/feed` — Feed (chronological/recommended), post CRUD, reactions, comments, shares, saves, polls, hide, pin
- `/api/v1/stories/*` — Create, feed, view, viewers, react, reply, archive, highlights
- `/api/v1/messenger/*` — Conversations, requests, messages, reactions, edit, recall, pin, search, call history
- `/api/v1/reels/*` — Vertical feed, create, view, like, comment, share, save, not-interested, analytics
- `/api/v1/live/*` — Create, list, join/leave, end, comments, moderation (mute/kick/ban/mod/slow/follower-only), co-host, ICE config, stats
- `/api/v1/pk/*` — Invite, accept, reject, cancel, matchmaking, rematch, active state, history, rankings
- `/api/v1/gifts/*` — Catalog, send gift (idempotent atomic tx), history
- `/api/v1/wallet/*` — Balance, packages, create checkout, webhook (HMAC), ledger, receipt, spend-limit, refund
- `/api/v1/creator/*` — Dashboard, analytics, schedule, badges, payout requests
- `/api/v1/community/*` — Groups, Pages, Events
- `/api/v1/rankings/*` — Streamers, PK, creators, supporters, trending
- `/api/v1/search/*` — Global search, autocomplete, history, trending
- `/api/v1/notifications/*` — List, read, mark-all-read, preferences, push subscribe
- `/api/v1/moderation/*` — Reports, appeals, word-filter check
- `/api/v1/admin/*` — RBAC admin dashboard, users, roles, reports, live/PK/content/gift/wallet/flags/config/audit/health

## Socket.IO Events
- Connection & Presence: `presence:online`, `presence:offline`
- Messenger: `chat:join`, `chat:leave`, `chat:message`, `chat:typing`, `chat:read`, `chat:reaction`, `chat:updated`, `chat:recalled`
- Calls (WebRTC Signaling): `call:invite`, `call:accept`, `call:reject`, `call:end`, `webrtc:offer`, `webrtc:answer`, `webrtc:ice-candidate`
- Livestream: `live:join`, `live:leave`, `live:viewer_count`, `live:comment`, `live:heart`, `live:pin_comment`, `live:moderation`, `live:cohost_request`, `live:cohost_approved`, `live:ended`, `live:webrtc_offer`, `live:webrtc_answer`, `live:webrtc_ice`
- PK Battle: `pk:invite`, `pk:state`, `pk:score_update`, `pk:countdown`, `pk:completed`
- Gifts & Wallet: `gift:received`, `wallet:balance_updated`
- Notifications: `notification:new`
