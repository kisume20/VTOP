import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuid } from 'uuid';
import { getDb } from '../../db/index.js';
import { optionalAuth, requireAuth } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { normalizeVietnamese } from '../../utils/vnNormalize.js';
import { broadcastGlobal } from '../../realtime/hub.js';

export const communityRouter = Router();

// --- GROUPS ---
communityRouter.get('/groups', optionalAuth, (req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM groups ORDER BY created_at DESC LIMIT 50').all() as any[];
  const groups = rows.map((g) => {
    const membersCount = (
      db.prepare("SELECT COUNT(*) as c FROM group_members WHERE group_id = ? AND status = 'approved'").get(g.id) as { c: number }
    ).c;
    const myMembership = req.user
      ? (db.prepare('SELECT role, status FROM group_members WHERE group_id = ? AND user_id = ?').get(g.id, req.user.id) as any)
      : null;
    return {
      id: g.id,
      name: g.name,
      description: g.description,
      coverUrl: g.cover_url,
      privacy: g.privacy,
      rules: JSON.parse(g.rules_json || '[]'),
      requirePostApproval: Boolean(g.require_post_approval),
      membersCount,
      myRole: myMembership?.role || null,
      myStatus: myMembership?.status || null,
      createdAt: g.created_at,
    };
  });
  res.json({ groups });
});

communityRouter.post('/groups', requireAuth, (req, res, next) => {
  try {
    const input = z
      .object({
        name: z.string().trim().min(2).max(100),
        description: z.string().max(500).default(''),
        privacy: z.enum(['public', 'private']).default('public'),
        rules: z.array(z.string().max(200)).max(10).default([]),
        requirePostApproval: z.boolean().default(false),
      })
      .parse(req.body);
    const db = getDb();
    const id = uuid();
    db.prepare(
      `INSERT INTO groups (id, name, name_norm, description, privacy, rules_json, require_post_approval, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, input.name, normalizeVietnamese(input.name), input.description, input.privacy, JSON.stringify(input.rules), input.requirePostApproval ? 1 : 0, req.user!.id);
    db.prepare(`INSERT INTO group_members (group_id, user_id, role, status) VALUES (?, ?, 'admin', 'approved')`).run(
      id,
      req.user!.id,
    );
    broadcastGlobal('community:updated', { type: 'group', id });
    res.status(201).json({ id, ...input });
  } catch (err) {
    next(err);
  }
});

communityRouter.post('/groups/:groupId/join', requireAuth, (req, res, next) => {
  try {
    const db = getDb();
    const grp = db.prepare('SELECT id, privacy FROM groups WHERE id = ?').get(String(req.params.groupId)) as
      | { id: string; privacy: string }
      | undefined;
    if (!grp) throw new AppError(404, 'Không tìm thấy nhóm');
    const status = grp.privacy === 'private' ? 'pending' : 'approved';
    db.prepare(`INSERT OR IGNORE INTO group_members (group_id, user_id, role, status) VALUES (?, ?, 'member', ?)`).run(
      grp.id,
      req.user!.id,
      status,
    );
    broadcastGlobal('community:updated', { type: 'group', id: grp.id });
    res.json({ ok: true, status });
  } catch (err) {
    next(err);
  }
});

communityRouter.delete('/groups/:groupId/leave', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM group_members WHERE group_id = ? AND user_id = ?').run(String(req.params.groupId), req.user!.id);
  broadcastGlobal('community:updated', { type: 'group', id: String(req.params.groupId) });
  res.json({ ok: true });
});

// --- PAGES ---
communityRouter.get('/pages', optionalAuth, (req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM pages ORDER BY created_at DESC LIMIT 50').all() as any[];
  const pages = rows.map((p) => {
    const followersCount = (
      db.prepare('SELECT COUNT(*) as c FROM page_followers WHERE page_id = ?').get(p.id) as { c: number }
    ).c;
    const isFollowing = req.user
      ? Boolean(db.prepare('SELECT 1 FROM page_followers WHERE page_id = ? AND user_id = ?').get(p.id, req.user.id))
      : false;
    return {
      id: p.id,
      name: p.name,
      category: p.category,
      description: p.description,
      avatarUrl: p.avatar_url,
      coverUrl: p.cover_url,
      ownerId: p.owner_id,
      followersCount,
      isFollowing,
      createdAt: p.created_at,
    };
  });
  res.json({ pages });
});

communityRouter.post('/pages', requireAuth, (req, res, next) => {
  try {
    const input = z
      .object({
        name: z.string().trim().min(2).max(100),
        category: z.string().trim().max(50).default('Cộng đồng'),
        description: z.string().max(500).default(''),
      })
      .parse(req.body);
    const db = getDb();
    const id = uuid();
    db.prepare('INSERT INTO pages (id, name, name_norm, category, description, owner_id) VALUES (?, ?, ?, ?, ?, ?)').run(
      id,
      input.name,
      normalizeVietnamese(input.name),
      input.category,
      input.description,
      req.user!.id,
    );
    broadcastGlobal('community:updated', { type: 'page', id });
    res.status(201).json({ id, ...input });
  } catch (err) {
    next(err);
  }
});

communityRouter.post('/pages/:pageId/follow', requireAuth, (req, res) => {
  const db = getDb();
  const exists = db
    .prepare('SELECT 1 FROM page_followers WHERE page_id = ? AND user_id = ?')
    .get(String(req.params.pageId), req.user!.id);
  if (exists) {
    db.prepare('DELETE FROM page_followers WHERE page_id = ? AND user_id = ?').run(String(req.params.pageId), req.user!.id);
    broadcastGlobal('community:updated', { type: 'page', id: String(req.params.pageId) });
    res.json({ isFollowing: false });
  } else {
    db.prepare('INSERT OR IGNORE INTO page_followers (page_id, user_id) VALUES (?, ?)').run(String(req.params.pageId), req.user!.id);
    broadcastGlobal('community:updated', { type: 'page', id: String(req.params.pageId) });
    res.json({ isFollowing: true });
  }
});

// --- EVENTS ---
communityRouter.get('/events', optionalAuth, (req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM events ORDER BY starts_at ASC LIMIT 50').all() as any[];
  const events = rows.map((e) => {
    const goingCount = (
      db.prepare("SELECT COUNT(*) as c FROM event_rsvps WHERE event_id = ? AND status = 'going'").get(e.id) as { c: number }
    ).c;
    const myRsvp = req.user
      ? ((
          db.prepare('SELECT status FROM event_rsvps WHERE event_id = ? AND user_id = ?').get(e.id, req.user.id) as
            | { status: string }
            | undefined
        )?.status || null)
      : null;
    return {
      id: e.id,
      title: e.title,
      description: e.description,
      location: e.location,
      isLiveEvent: Boolean(e.is_live_event),
      startsAt: e.starts_at,
      hostId: e.host_id,
      goingCount,
      myRsvp,
      createdAt: e.created_at,
    };
  });
  res.json({ events });
});

communityRouter.post('/events', requireAuth, (req, res, next) => {
  try {
    const input = z
      .object({
        title: z.string().trim().min(2).max(120),
        description: z.string().max(600).default(''),
        location: z.string().max(120).optional(),
        isLiveEvent: z.boolean().default(false),
        startsAt: z.string().min(4),
      })
      .parse(req.body);
    const db = getDb();
    const id = uuid();
    db.prepare(
      `INSERT INTO events (id, title, title_norm, description, location, is_live_event, starts_at, host_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, input.title, normalizeVietnamese(input.title), input.description, input.location || null, input.isLiveEvent ? 1 : 0, input.startsAt, req.user!.id);
    db.prepare(`INSERT INTO event_rsvps (event_id, user_id, status) VALUES (?, ?, 'going')`).run(id, req.user!.id);
    broadcastGlobal('community:updated', { type: 'event', id });
    res.status(201).json({ id, ...input });
  } catch (err) {
    next(err);
  }
});

communityRouter.post('/events/:eventId/rsvp', requireAuth, (req, res, next) => {
  try {
    const status = z.enum(['going', 'interested', 'not_going']).parse(req.body?.status || 'going');
    const db = getDb();
    db.prepare(
      `INSERT INTO event_rsvps (event_id, user_id, status) VALUES (?, ?, ?)
       ON CONFLICT(event_id, user_id) DO UPDATE SET status = excluded.status`,
    ).run(String(req.params.eventId), req.user!.id, status);
    broadcastGlobal('community:updated', { type: 'event', id: String(req.params.eventId) });
    res.json({ ok: true, status });
  } catch (err) {
    next(err);
  }
});
