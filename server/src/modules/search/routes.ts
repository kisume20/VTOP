import { Router } from 'express';
import { v4 as uuid } from 'uuid';
import { getDb } from '../../db/index.js';
import { optionalAuth, requireAuth } from '../../middleware/auth.js';
import { normalizeVietnamese } from '../../utils/vnNormalize.js';
import { getBlockedUserIds, mapUserSummary } from '../../utils/userMapper.js';

export const searchRouter = Router();

searchRouter.get('/', optionalAuth, (req, res) => {
  const rawQ = String(req.query.q || '').trim();
  const normQ = normalizeVietnamese(rawQ);
  const db = getDb();
  const viewerId = req.user?.id;
  const blocked = getBlockedUserIds(viewerId);

  if (!normQ) {
    res.json({ users: [], posts: [], liveRooms: [], reels: [], groups: [], pages: [], events: [] });
    return;
  }

  if (viewerId && rawQ.length >= 2) {
    db.prepare('INSERT INTO search_history (id, user_id, query, query_norm) VALUES (?, ?, ?, ?)').run(
      uuid(),
      viewerId,
      rawQ,
      normQ,
    );
  }

  const like = `%${normQ}%`;

  const users = (
    db
      .prepare(
        `SELECT * FROM users
         WHERE status = 'active' AND (display_name_norm LIKE ? OR LOWER(username) LIKE ?)
         LIMIT 20`,
      )
      .all(like, like) as any[]
  )
    .filter((u) => !blocked.includes(u.id))
    .map((u) => mapUserSummary(u));

  const posts = (
    db
      .prepare(
        `SELECT p.id, p.author_id, p.content, p.privacy, p.created_at, u.username, u.display_name, u.avatar_url, u.verified, u.role
         FROM posts p JOIN users u ON u.id = p.author_id
         WHERE p.is_deleted = 0 AND p.is_draft = 0 AND p.privacy = 'public'
           AND (p.content_norm LIKE ? OR p.hashtags_json LIKE ?)
         ORDER BY p.created_at DESC
         LIMIT 20`,
      )
      .all(like, like) as any[]
  )
    .filter((p) => !blocked.includes(p.author_id))
    .map((p) => ({
      id: p.id,
      content: p.content,
      createdAt: p.created_at,
      author: mapUserSummary({
        id: p.author_id,
        username: p.username,
        display_name: p.display_name,
        avatar_url: p.avatar_url,
        verified: p.verified,
        role: p.role,
      }),
    }));

  const liveRooms = db
    .prepare("SELECT id, title, category, viewer_count FROM live_rooms WHERE status = 'live' AND title_norm LIKE ? LIMIT 10")
    .all(like);

  const reels = db
    .prepare('SELECT id, description, views_count, video_url FROM reels WHERE is_deleted = 0 AND is_draft = 0 AND description_norm LIKE ? LIMIT 10')
    .all(like);

  const groups = db.prepare('SELECT id, name, description, privacy FROM groups WHERE name_norm LIKE ? LIMIT 10').all(like);
  const pages = db.prepare('SELECT id, name, category, description FROM pages WHERE name_norm LIKE ? LIMIT 10').all(like);
  const events = db.prepare('SELECT id, title, location, starts_at FROM events WHERE title_norm LIKE ? LIMIT 10').all(like);

  res.json({ users, posts, liveRooms, reels, groups, pages, events });
});

searchRouter.get('/history', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT DISTINCT query FROM search_history WHERE user_id = ? ORDER BY created_at DESC LIMIT 12')
    .all(req.user!.id) as Array<{ query: string }>;
  res.json({ history: rows.map((r) => r.query) });
});

searchRouter.delete('/history', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM search_history WHERE user_id = ?').run(req.user!.id);
  res.json({ ok: true });
});
