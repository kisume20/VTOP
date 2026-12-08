import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuid } from 'uuid';
import { getDb } from '../../db/index.js';
import { optionalAuth, requireAuth } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { getBlockedUserIds, mapUserSummary } from '../../utils/userMapper.js';
import { createNotification } from '../../utils/audit.js';
import { broadcastGlobal, emitToUser } from '../../realtime/hub.js';

export const storiesRouter = Router();

storiesRouter.get('/', optionalAuth, (req, res) => {
  const db = getDb();
  const viewerId = req.user?.id;
  const blocked = getBlockedUserIds(viewerId);
  const rows = db
    .prepare(
      `SELECT s.*, u.username, u.display_name, u.avatar_url, u.verified, u.role
       FROM stories s
       JOIN users u ON u.id = s.author_id
       WHERE s.expires_at > datetime('now') AND s.is_archived = 0
       ORDER BY s.created_at DESC
       LIMIT 100`,
    )
    .all() as any[];

  const stories = rows
    .filter((r) => !blocked.includes(r.author_id))
    .map((r) => {
      const viewsCount = (
        db.prepare('SELECT COUNT(*) as c FROM story_views WHERE story_id = ?').get(r.id) as { c: number }
      ).c;
      const viewedByMe = viewerId
        ? Boolean(db.prepare('SELECT 1 FROM story_views WHERE story_id = ? AND viewer_id = ?').get(r.id, viewerId))
        : false;
      return {
        id: r.id,
        author: mapUserSummary({
          id: r.author_id,
          username: r.username,
          display_name: r.display_name,
          avatar_url: r.avatar_url,
          verified: r.verified,
          role: r.role,
        }),
        mediaType: r.media_type,
        mediaUrl: r.media_url,
        caption: r.caption,
        textOverlay: r.text_overlay,
        sticker: r.sticker,
        musicTitle: r.music_title,
        privacy: r.privacy,
        viewsCount,
        viewedByMe,
        expiresAt: r.expires_at,
        createdAt: r.created_at,
      };
    });

  res.json({ stories });
});

storiesRouter.post('/', requireAuth, (req, res, next) => {
  try {
    const input = z
      .object({
        mediaType: z.enum(['image', 'video']).default('image'),
        mediaUrl: z.string().min(1, 'Vui lòng chọn ảnh hoặc video cho Story'),
        caption: z.string().max(300).nullable().optional(),
        textOverlay: z.string().max(150).nullable().optional(),
        sticker: z.string().max(40).nullable().optional(),
        musicTitle: z.string().max(120).nullable().optional(),
        privacy: z.enum(['public', 'friends', 'only_me']).default('public'),
      })
      .parse(req.body);

    const db = getDb();
    const id = uuid();
    db.prepare(`
      INSERT INTO stories (id, author_id, media_type, media_url, caption, text_overlay, sticker, music_title, privacy, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', '+24 hours'))
    `).run(
      id,
      req.user!.id,
      input.mediaType,
      input.mediaUrl,
      input.caption || null,
      input.textOverlay || null,
      input.sticker || null,
      input.musicTitle || null,
      input.privacy,
    );

    broadcastGlobal('stories:updated', { storyId: id });
    res.status(201).json({ id, ok: true });
  } catch (err) {
    next(err);
  }
});

storiesRouter.post('/:storyId/view', requireAuth, (req, res) => {
  const db = getDb();
  const reaction = typeof req.body?.reaction === 'string' ? req.body.reaction.slice(0, 12) : null;
  db.prepare(
    `INSERT INTO story_views (story_id, viewer_id, reaction)
     VALUES (?, ?, ?)
     ON CONFLICT(story_id, viewer_id) DO UPDATE SET reaction = COALESCE(excluded.reaction, story_views.reaction)`,
  ).run(String(req.params.storyId), req.user!.id, reaction);
  res.json({ ok: true });
});

storiesRouter.get('/:storyId/viewers', requireAuth, (req, res, next) => {
  try {
    const db = getDb();
    const story = db.prepare('SELECT author_id FROM stories WHERE id = ?').get(String(req.params.storyId)) as
      | { author_id: string }
      | undefined;
    if (!story) throw new AppError(404, 'Không tìm thấy Story');
    if (story.author_id !== req.user!.id) throw new AppError(403, 'Chỉ tác giả mới xem được danh sách người xem');

    const rows = db
      .prepare(
        `SELECT sv.reaction, sv.viewed_at, u.id, u.username, u.display_name, u.avatar_url, u.verified, u.role
         FROM story_views sv
         JOIN users u ON u.id = sv.viewer_id
         WHERE sv.story_id = ?
         ORDER BY sv.viewed_at DESC`,
      )
      .all(String(req.params.storyId)) as any[];
    res.json({
      viewers: rows.map((r) => ({ user: mapUserSummary(r), reaction: r.reaction, viewedAt: r.viewed_at })),
    });
  } catch (err) {
    next(err);
  }
});

storiesRouter.post('/:storyId/reply', requireAuth, (req, res, next) => {
  try {
    const text = z.string().trim().min(1).max(500).parse(req.body?.message);
    const db = getDb();
    const story = db.prepare('SELECT author_id FROM stories WHERE id = ?').get(String(req.params.storyId)) as
      | { author_id: string }
      | undefined;
    if (!story) throw new AppError(404, 'Không tìm thấy Story');
    const me = db.prepare('SELECT display_name FROM users WHERE id = ?').get(req.user!.id) as { display_name: string };
    const nid = createNotification({
      userId: story.author_id,
      actorId: req.user!.id,
      type: 'story_reply',
      title: 'Phản hồi Story',
      body: `${me.display_name} đã trả lời Story của bạn: "${text.slice(0, 80)}"`,
      linkUrl: `/profile/${req.user!.id}`,
    });
    if (nid) emitToUser(story.author_id, 'notification:new', { id: nid });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

storiesRouter.get('/archive/me', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM stories WHERE author_id = ? ORDER BY created_at DESC LIMIT 100')
    .all(req.user!.id);
  res.json({ stories: rows });
});

storiesRouter.patch('/:storyId/highlight', requireAuth, (req, res) => {
  const highlightName = z.string().trim().min(1).max(60).parse(req.body?.highlightName);
  const db = getDb();
  db.prepare('UPDATE stories SET highlight_name = ? WHERE id = ? AND author_id = ?').run(
    highlightName,
    String(req.params.storyId),
    req.user!.id,
  );
  res.json({ ok: true });
});
