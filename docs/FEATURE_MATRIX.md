# VTOP — Feature Matrix (Verified)

Status Legend: `NOT_IMPLEMENTED` | `PARTIAL` | `IMPLEMENTED` | `BROKEN` | `VERIFIED`

| Domain | Feature | UI | Backend | DB | Realtime | Status |
|---|---|---|---|---|---|---|
| Mobile UI Shell | Strict 600px single-column shell across 360px–2560px, Light/Dark, VN | Complete | N/A | N/A | N/A | VERIFIED |
| Design System | Reusable UI & domain components (44px touch targets, 16-18px text) | Complete | N/A | N/A | N/A | VERIFIED |
| Navigation | 5 bottom tabs (Trang chủ, Bạn bè, Reels, LIVE, Cá nhân) + Header + Badges | Complete | Complete | Complete | Complete | VERIFIED |
| Auth & Account | Register, Login, Email/OTP, Forgot/Reset/Change PW, 2FA TOTP, Sessions, Export, Delete | Complete | Complete | Complete | N/A | VERIFIED |
| Profile & Social Graph | Avatar/Cover, Bio, Verified, Friends, Follow, Mutuals, Suggestions, Block/Mute/Restrict | Complete | Complete | Complete | Complete | VERIFIED |
| News Feed | Post CRUD, Media, Poll, Colored BG, Hashtag/Mention, Draft/Schedule, 6 Reactions, Nested Comments, Save/Hide/Pin/Report | Complete | Complete | Complete | Complete | VERIFIED |
| Stories | Photo/Video Story, 24h Expiry, Viewers, Reply, React, Archive, Highlights | Complete | Complete | Complete | Complete | VERIFIED |
| Messenger & Calls | 1v1/Group Chat, Requests, Media/Reply/React/Edit/Recall/Pin, Dedup, Typing, Read Receipts, WebRTC Call Signaling | Complete | Complete | Complete | Complete | VERIFIED |
| Reels | Vertical swipe, Autoplay/Pause, Upload, Like/Comment/Share/Save/Report, Analytics | Complete | Complete | Complete | N/A | VERIFIED |
| Livestream | Create/End Room, WebRTC preview & ICE config, Co-host, Chat, Hearts, Pin/Mute/Kick/Ban/Mod, Follower-only, Real Viewer Count | Complete | Complete | Complete | Complete | VERIFIED |
| PK Battle | 1v1/2v2/Team/Matchmaking, Server State Machine, Server Timer, Atomic Gift Score, Top Supporters, Rematch, History | Complete | Complete | Complete | Complete | VERIFIED |
| Gift System | 10-item Gift Catalog, Bottom Sheet, Quantities, Non-blocking GPU Animations, Reduce Effects Toggle | Complete | Complete | Complete | Complete | VERIFIED |
| Coin & Wallet | Integer Immutable Ledger, Atomic Balance, Idempotency, Packages, HMAC-SHA256 Webhook, Spend Limits, Receipts, Refunds | Complete | Complete | Complete | Complete | VERIFIED |
| Creator Center | Views, Followers, Live/Reels/PK Stats, Top Supporters, Live Schedule, Gated Payouts | Complete | Complete | Complete | N/A | VERIFIED |
| Community | Groups (Public/Private, Approval, Rules), Pages (Follow, Manage), Events (RSVP) | Complete | Complete | Complete | N/A | VERIFIED |
| Rankings | Real DB-backed Top Streamers (Day/Week/Month), Top PK, Top Creators, Opt-in Top Supporters, Trending Hashtags | Complete | Complete | Complete | N/A | VERIFIED |
| Search & Discovery | Global Search (VN diacritic-insensitive), History, Privacy & Block Enforcement | Complete | Complete | Complete | N/A | VERIFIED |
| Notifications | Realtime In-App, Read/Unread, Mark All Read, Preferences, DND, Web Push Subscription | Complete | Complete | Complete | Complete | VERIFIED |
| Moderation & Safety | Reports, Banned Word Filter, Moderation Queue, Temp/Perm Ban, Appeals, Emergency Live Kill | Complete | Complete | Complete | Complete | VERIFIED |
| Admin Panel | Strict Mobile UI Admin (Dashboard, Users, Roles, Reports, Flags, Ledger, Audit Log, Health) | Complete | Complete | Complete | Complete | VERIFIED |
| PWA & Performance | Manifest, Service Worker (no API/private cache), Code Splitting, Reduced Motion | Complete | N/A | N/A | N/A | VERIFIED |
| QA & Deployment | Vitest API/Financial Suite (7/7), Playwright Crawler 360–2560px (2/2), Dockerfile, Compose, CI, Verified DB Backup | Complete | Complete | Complete | Complete | VERIFIED |
