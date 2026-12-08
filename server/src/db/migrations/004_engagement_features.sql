CREATE TABLE IF NOT EXISTS user_notes (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  emoji TEXT NOT NULL DEFAULT '💬',
  music TEXT,
  expires_at TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS daily_checkins (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  streak INTEGER NOT NULL DEFAULT 0,
  last_checkin_date TEXT,
  total_beans INTEGER NOT NULL DEFAULT 120,
  total_checkins INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS daily_quest_claims (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  quest_key TEXT NOT NULL,
  claim_date TEXT NOT NULL,
  reward_coins INTEGER NOT NULL DEFAULT 0,
  claimed_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, quest_key, claim_date)
);

CREATE TABLE IF NOT EXISTS red_envelopes (
  id TEXT PRIMARY KEY,
  sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scope_type TEXT NOT NULL DEFAULT 'feed',
  scope_id TEXT,
  total_coins INTEGER NOT NULL,
  remaining_coins INTEGER NOT NULL,
  total_slots INTEGER NOT NULL,
  remaining_slots INTEGER NOT NULL,
  message TEXT NOT NULL DEFAULT 'Chúc mừng phát tài! 🧧',
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS red_envelope_claims (
  id TEXT PRIMARY KEY,
  envelope_id TEXT NOT NULL REFERENCES red_envelopes(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount_coins INTEGER NOT NULL,
  claimed_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(envelope_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_red_envelopes_scope ON red_envelopes(scope_type, scope_id, created_at DESC);
