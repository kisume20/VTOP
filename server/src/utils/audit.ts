import { v4 as uuid } from 'uuid';
import { getDb } from '../db/index.js';
import { normalizeVietnamese } from './vnNormalize.js';

export function writeAuditLog(params: {
  actorId?: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
}): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO audit_logs (id, actor_id, action, target_type, target_id, metadata_json, ip_address)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    uuid(),
    params.actorId || null,
    params.action,
    params.targetType || null,
    params.targetId || null,
    JSON.stringify(params.metadata || {}),
    params.ipAddress || null,
  );
}

export function createNotification(params: {
  userId: string;
  actorId?: string | null;
  type: string;
  title: string;
  body: string;
  linkUrl?: string | null;
}): string | null {
  if (params.actorId && params.actorId === params.userId) return null;
  const db = getDb();

  // Check DND or notification preferences
  const pref = db
    .prepare('SELECT dnd_enabled FROM notification_preferences WHERE user_id = ?')
    .get(params.userId) as { dnd_enabled: number } | undefined;
  if (pref?.dnd_enabled && params.type !== 'security') {
    return null;
  }

  const id = uuid();
  db.prepare(`
    INSERT INTO notifications (id, user_id, actor_id, type, title, body, link_url)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, params.userId, params.actorId || null, params.type, params.title, params.body, params.linkUrl || null);

  return id;
}

export function containsBannedWords(text: string): string | null {
  if (!text) return null;
  const db = getDb();
  const norm = normalizeVietnamese(text);
  const words = db.prepare('SELECT word FROM banned_words').all() as Array<{ word: string }>;
  for (const row of words) {
    if (norm.includes(normalizeVietnamese(row.word))) {
      return row.word;
    }
  }
  return null;
}
