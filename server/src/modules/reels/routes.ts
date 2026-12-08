import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuid } from 'uuid';
import { getDb } from '../../db/index.js';
import { optionalAuth, requireAuth } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { extractHashtags, normalizeVietnamese } from '../../utils/vnNormalize.js';
import { getBlockedUserIds, mapUserSummary } from '../../utils/userMapper.js';
import { broadcastGlobal } from '../../realtime/hub.js';
import type { ReelItem } from '@vtop/shared';

export const reelsRouter = Router();

function mapReel(r: any, viewerId?: string): ReelItem {
  const db = getDb();
  const likesCount = (db.prepare('SELECT COUNT(*) as c FROM reel_likes WHERE reel_id = ?').get(r.id) as { c: number }).c;
  const commentsCount = (
    db.prepare('SELECT COUNT(*) as c FROM reel_comments WHERE reel_id = ?').get(r.id) as { c: number }
  ).c;
  const isLiked = viewerId
    ? Boolean(db.prepare('SELECT 1 FROM reel_likes WHERE reel_id = ? AND user_id = ?').get(r.id, viewerId))
    : false;
  const isSaved = viewerId
    ? Boolean(db.prepare('SELECT 1 FROM reel_saves WHERE reel_id = ? AND user_id = ?').get(r.id, viewerId))
    : false;
  const isFollowingAuthor = viewerId
    ? Boolean(db.prepare('SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?').get(viewerId, r.author_id))
    : false;

  let hashtags: string[] = [];
  try {
    hashtags = JSON.parse(r.hashtags_json || '[]');
  } catch {
    // ignore
  }

  return {
    id: r.id,
    author: mapUserSummary({
      id: r.author_id,
      username: r.username,
      display_name: r.display_name,
      avatar_url: r.avatar_url,
      verified: r.verified,
      role: r.role,
      user_level: r.user_level,
      creator_level: r.creator_level,
    }),
    videoUrl: r.video_url,
    thumbnailUrl: r.thumbnail_url || null,
    description: r.description,
    hashtags,
    musicTitle: r.music_title || null,
    textOverlay: r.text_overlay || null,
    durationSec: r.duration_sec || 15,
    viewsCount: Number(r.views_count || 0),
    likesCount,
    commentsCount,
    sharesCount: Number(r.shares_count || 0),
    isLiked,
    isSaved,
    isFollowingAuthor,
    isDraft: Boolean(r.is_draft),
    processingStatus: r.processing_status || 'ready',
    createdAt: r.created_at,
  };
}

reelsRouter.get('/', optionalAuth, (req, res) => {
  const db = getDb();
  const viewerId = req.user?.id;
  const authorId = req.query.authorId as string | undefined;
  const cursor = req.query.cursor as string | undefined;
  const limit = Math.min(Math.max(Number(req.query.limit || 10), 1), 30);

  const where: string[] = ['r.is_deleted = 0', 'r.is_draft = 0'];
  const params: any[] = [];
  if (authorId) {
    where.push('r.author_id = ?');
    params.push(authorId);
  }
  if (cursor) {
    where.push('r.created_at < ?');
    params.push(cursor);
  }
  if (viewerId) {
    where.push('r.id NOT IN (SELECT reel_id FROM reel_not_interested WHERE user_id = ?)');
    params.push(viewerId);
    const blocked = getBlockedUserIds(viewerId);
    if (blocked.length > 0) {
      where.push(`r.author_id NOT IN (${blocked.map(() => '?').join(',')})`);
      params.push(...blocked);
    }
  }

  const rows = db
    .prepare(
      `SELECT r.*, u.username, u.display_name, u.avatar_url, u.verified, u.role, u.user_level, u.creator_level
       FROM reels r
       JOIN users u ON u.id = r.author_id
       WHERE ${where.join(' AND ')}
       ORDER BY r.created_at DESC
       LIMIT ?`,
    )
    .all(...params, limit) as any[];

  res.json({
    reels: rows.map((r) => mapReel(r, viewerId)),
    nextCursor: rows.length === limit ? rows[rows.length - 1].created_at : null,
  });
});

reelsRouter.post('/', requireAuth, (req, res, next) => {
  try {
    const input = z
      .object({
        videoUrl: z.string().min(1, 'Vui lòng tải lên video'),
        thumbnailUrl: z.string().nullable().optional(),
        description: z.string().max(1000).default(''),
        musicTitle: z.string().max(120).nullable().optional(),
        textOverlay: z.string().max(150).nullable().optional(),
        durationSec: z.number().int().min(1).max(300).default(15),
        isDraft: z.boolean().default(false),
      })
      .parse(req.body);

    const db = getDb();
    const id = uuid();
    const hashtags = extractHashtags(input.description);
    db.prepare(`
      INSERT INTO reels (id, author_id, video_url, thumbnail_url, description, description_norm, hashtags_json, music_title, text_overlay, duration_sec, is_draft)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      req.user!.id,
      input.videoUrl,
      input.thumbnailUrl || null,
      input.description.trim(),
      normalizeVietnamese(input.description),
      JSON.stringify(hashtags),
      input.musicTitle || null,
      input.textOverlay || null,
      input.durationSec,
      input.isDraft ? 1 : 0,
    );

    const row = db
      .prepare(
        `SELECT r.*, u.username, u.display_name, u.avatar_url, u.verified, u.role, u.user_level, u.creator_level
         FROM reels r JOIN users u ON u.id = r.author_id WHERE r.id = ?`,
      )
      .get(id);
    broadcastGlobal('reels:updated', { action: 'created', reelId: id });
    res.status(201).json({ reel: mapReel(row, req.user!.id) });
  } catch (err) {
    next(err);
  }
});

reelsRouter.post('/:reelId/view', (req, res) => {
  const db = getDb();
  db.prepare('UPDATE reels SET views_count = views_count + 1 WHERE id = ?').run(String(req.params.reelId));
  res.json({ ok: true });
});

reelsRouter.post('/:reelId/like', requireAuth, (req, res) => {
  const db = getDb();
  const exists = db
    .prepare('SELECT 1 FROM reel_likes WHERE reel_id = ? AND user_id = ?')
    .get(String(req.params.reelId), req.user!.id);
  if (exists) {
    db.prepare('DELETE FROM reel_likes WHERE reel_id = ? AND user_id = ?').run(String(req.params.reelId), req.user!.id);
  } else {
    db.prepare('INSERT OR IGNORE INTO reel_likes (reel_id, user_id) VALUES (?, ?)').run(String(req.params.reelId), req.user!.id);
  }
  const likesCount = (
    db.prepare('SELECT COUNT(*) as c FROM reel_likes WHERE reel_id = ?').get(String(req.params.reelId)) as { c: number }
  ).c;
  broadcastGlobal('reels:updated', { action: 'like', reelId: String(req.params.reelId), likesCount });
  res.json({ isLiked: !exists, likesCount });
});

reelsRouter.post('/:reelId/save', requireAuth, (req, res) => {
  const db = getDb();
  const exists = db
    .prepare('SELECT 1 FROM reel_saves WHERE reel_id = ? AND user_id = ?')
    .get(String(req.params.reelId), req.user!.id);
  if (exists) {
    db.prepare('DELETE FROM reel_saves WHERE reel_id = ? AND user_id = ?').run(String(req.params.reelId), req.user!.id);
  } else {
    db.prepare('INSERT OR IGNORE INTO reel_saves (reel_id, user_id) VALUES (?, ?)').run(String(req.params.reelId), req.user!.id);
  }
  res.json({ isSaved: !exists });
});

reelsRouter.post('/:reelId/not-interested', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('INSERT OR IGNORE INTO reel_not_interested (reel_id, user_id) VALUES (?, ?)').run(
    String(req.params.reelId),
    req.user!.id,
  );
  res.json({ ok: true });
});

reelsRouter.get('/:reelId/comments', (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT c.*, u.username, u.display_name, u.avatar_url, u.verified, u.role
       FROM reel_comments c JOIN users u ON u.id = c.author_id
       WHERE c.reel_id = ? ORDER BY c.created_at DESC LIMIT 100`,
    )
    .all(String(req.params.reelId)) as any[];
  res.json({
    comments: rows.map((r) => ({
      id: r.id,
      content: r.content,
      createdAt: r.created_at,
      author: mapUserSummary({
        id: r.author_id,
        username: r.username,
        display_name: r.display_name,
        avatar_url: r.avatar_url,
        verified: r.verified,
        role: r.role,
      }),
    })),
  });
});

reelsRouter.post('/:reelId/comments', requireAuth, (req, res, next) => {
  try {
    const content = z.string().trim().min(1).max(1000).parse(req.body?.content);
    const db = getDb();
    const reel = db.prepare('SELECT id FROM reels WHERE id = ? AND is_deleted = 0').get(String(req.params.reelId));
    if (!reel) throw new AppError(404, 'Không tìm thấy Reel');
    const id = uuid();
    db.prepare('INSERT INTO reel_comments (id, reel_id, author_id, content) VALUES (?, ?, ?, ?)').run(
      id,
      String(req.params.reelId),
      req.user!.id,
      content,
    );
    broadcastGlobal('reels:updated', { action: 'comment', reelId: String(req.params.reelId) });
    res.status(201).json({ id, content });
  } catch (err) {
    next(err);
  }
});
