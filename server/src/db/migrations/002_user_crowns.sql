ALTER TABLE users ADD COLUMN crown_level INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN crown_enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE users ADD COLUMN crown_last_free_at TEXT;

UPDATE users SET crown_level = 12, user_level = MAX(user_level, 24) WHERE username = 'vtop_admin' AND crown_level = 0;
UPDATE users SET crown_level = 9, user_level = MAX(user_level, 18) WHERE username = 'minhanh_live' AND crown_level = 0;
UPDATE users SET crown_level = 7, user_level = MAX(user_level, 15) WHERE username = 'quocbao_vtop' AND crown_level = 0;
