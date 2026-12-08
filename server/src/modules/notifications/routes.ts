import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuid } from 'uuid';
import { getDb } from '../../db/index.js';
import { requireAuth } from '../../middleware/auth.js';
import { mapUserSummary } from '../../utils/userMapper.js';

export const notificationsRouter = Router();

notificationsRouter.get('/', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT n.*, u.username, u.display_name, u.avatar_url, u.verified, u.role
       FROM notifications n
       LEFT JOIN users u ON u.id = n.actor_id
       WHERE n.user_id = ?
       ORDER BY n.created_at DESC
       LIMIT 60`,
    )
    .all(req.user!.id) as any[];

  const unreadCount = (
    db.prepare('SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND is_read = 0').get(req.user!.id) as {
      c: number;
    }
  ).c;

  res.json({
    unreadCount,
    notifications: rows.map((r) => ({
      id: r.id,
      type: r.type,
      title: r.title,
      body: r.body,
      linkUrl: r.link_url,
      isRead: Boolean(r.is_read),
      createdAt: r.created_at,
      actor: r.actor_id
        ? mapUserSummary({
            id: r.actor_id,
            username: r.username,
            display_name: r.display_name,
            avatar_url: r.avatar_url,
            verified: r.verified,
            role: r.role,
          })
        : null,
    })),
  });
});

notificationsRouter.post('/:id/read', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(String(req.params.id), req.user!.id);
  res.json({ ok: true });
});

notificationsRouter.post('/read-all', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.id);
  res.json({ ok: true });
});

notificationsRouter.get('/preferences', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('INSERT OR IGNORE INTO notification_preferences (user_id) VALUES (?)').run(req.user!.id);
  const prefs = db.prepare('SELECT * FROM notification_preferences WHERE user_id = ?').get(req.user!.id);
  res.json({ preferences: prefs });
});

notificationsRouter.patch('/preferences', requireAuth, (req, res, next) => {
  try {
    const input = z
      .object({
        friend_requests: z.boolean().optional(),
        comments: z.boolean().optional(),
        reactions: z.boolean().optional(),
        messages: z.boolean().optional(),
        live_alerts: z.boolean().optional(),
        pk_invites: z.boolean().optional(),
        gifts: z.boolean().optional(),
        dnd_enabled: z.boolean().optional(),
      })
      .parse(req.body);
    const db = getDb();
    db.prepare('INSERT OR IGNORE INTO notification_preferences (user_id) VALUES (?)').run(req.user!.id);
    for (const [key, val] of Object.entries(input)) {
      if (val !== undefined) {
        db.prepare(`UPDATE notification_preferences SET ${key} = ? WHERE user_id = ?`).run(val ? 1 : 0, req.user!.id);
      }
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.post('/push-subscribe', requireAuth, (req, res, next) => {
  try {
    const input = z
      .object({
        endpoint: z.string().url(),
        keys: z.record(z.string()),
      })
      .parse(req.body);
    const db = getDb();
    db.prepare(
      `INSERT INTO push_subscriptions (id, user_id, endpoint, keys_json)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, keys_json = excluded.keys_json`,
    ).run(uuid(), req.user!.id, input.endpoint, JSON.stringify(input.keys));
    res.status(201).json({ ok: true });
  } catch (err) {
    next(err);
  }
});
