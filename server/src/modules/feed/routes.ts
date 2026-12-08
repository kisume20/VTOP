import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuid } from 'uuid';
import { getDb } from '../../db/index.js';
import { optionalAuth, requireAuth } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { extractHashtags, extractMentions, normalizeVietnamese } from '../../utils/vnNormalize.js';
import { areFriends, getBlockedUserIds, isBlockedBetween, mapUserSummary } from '../../utils/userMapper.js';
import { containsBannedWords, createNotification } from '../../utils/audit.js';
import { broadcastGlobal, emitToUser } from '../../realtime/hub.js';
import { REACTION_TYPES, type CommentItem, type PostItem, type ReactionType } from '@vtop/shared';

export const feedRouter = Router();

function hydratePost(row: any, viewerId?: string, depth = 0): PostItem {
  const db = getDb();
  const author = db
    .prepare('SELECT id, username, display_name, avatar_url, verified, role, user_level, creator_level, show_online_status, last_seen_at FROM users WHERE id = ?')
    .get(row.author_id) as any;

  const reactionCounts: Record<ReactionType, number> = {
    like: 0,
    love: 0,
    haha: 0,
    wow: 0,
    sad: 0,
    angry: 0,
  };
  const rRows = db
    .prepare('SELECT reaction_type, COUNT(*) as c FROM post_reactions WHERE post_id = ? GROUP BY reaction_type')
    .all(row.id) as Array<{ reaction_type: ReactionType; c: number }>;
  let totalReactions = 0;
  for (const r of rRows) {
    if (r.reaction_type in reactionCounts) {
      reactionCounts[r.reaction_type] = Number(r.c);
      totalReactions += Number(r.c);
    }
  }

  let myReaction: ReactionType | null = null;
  let isSaved = false;
  if (viewerId) {
    const mr = db
      .prepare('SELECT reaction_type FROM post_reactions WHERE post_id = ? AND user_id = ?')
      .get(row.id, viewerId) as { reaction_type: ReactionType } | undefined;
    myReaction = mr?.reaction_type || null;
    isSaved = Boolean(db.prepare('SELECT 1 FROM saved_posts WHERE user_id = ? AND post_id = ?').get(viewerId, row.id));
  }

  const commentsCount = (
    db.prepare('SELECT COUNT(*) as c FROM comments WHERE post_id = ? AND is_deleted = 0').get(row.id) as { c: number }
  ).c;

  // Poll hydration
  const pollRow = db.prepare('SELECT question, expires_at FROM post_polls WHERE post_id = ?').get(row.id) as
    | { question: string; expires_at: string | null }
    | undefined;
  let poll: PostItem['poll'] = null;
  if (pollRow) {
    const opts = db
      .prepare('SELECT id, option_text FROM poll_options WHERE post_id = ? ORDER BY position ASC')
      .all(row.id) as Array<{ id: string; option_text: string }>;
    const myVote = viewerId
      ? (db.prepare('SELECT option_id FROM poll_votes WHERE post_id = ? AND user_id = ?').get(row.id, viewerId) as
          | { option_id: string }
          | undefined)
      : undefined;
    let totalVotes = 0;
    const mappedOpts = opts.map((o) => {
      const vc = (db.prepare('SELECT COUNT(*) as c FROM poll_votes WHERE option_id = ?').get(o.id) as { c: number }).c;
      totalVotes += vc;
      return { id: o.id, text: o.option_text, votesCount: vc, votedByMe: myVote?.option_id === o.id };
    });
    poll = { question: pollRow.question, expiresAt: pollRow.expires_at, options: mappedOpts, totalVotes };
  }

  let sharedPost: PostItem | null = null;
  if (row.shared_post_id && depth === 0) {
    const sp = db.prepare('SELECT * FROM posts WHERE id = ? AND is_deleted = 0').get(row.shared_post_id);
    if (sp) sharedPost = hydratePost(sp, viewerId, 1);
  }

  let media = [];
  let hashtags = [];
  try {
    media = JSON.parse(row.media_json || '[]');
    hashtags = JSON.parse(row.hashtags_json || '[]');
  } catch {
    // ignore
  }

  return {
    id: row.id,
    author: mapUserSummary(author),
    content: row.content,
    privacy: row.privacy,
    backgroundPreset: row.background_preset || 'none',
    feeling: row.feeling || null,
    location: row.location || null,
    linkUrl: row.link_url || null,
    linkTitle: row.link_title || null,
    linkDescription: row.link_description || null,
    media,
    poll,
    hashtags,
    mentions: [],
    sharedPost,
    groupId: row.group_id || null,
    pageId: row.page_id || null,
    isPinned: Boolean(row.is_pinned),
    isDraft: Boolean(row.is_draft),
    scheduledAt: row.scheduled_at || null,
    reactionCounts,
    totalReactions,
    myReaction,
    commentsCount,
    sharesCount: Number(row.shares_count || 0),
    isSaved,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function canViewPost(row: any, viewerId?: string): boolean {
  if (row.is_deleted) return false;
  if (row.is_draft && row.author_id !== viewerId) return false;
  if (viewerId && isBlockedBetween(viewerId, row.author_id)) return false;
  if (row.privacy === 'public') return true;
  if (!viewerId) return false;
  if (row.author_id === viewerId) return true;
  if (row.privacy === 'friends') return areFriends(viewerId, row.author_id);
  return false;
}

// Get News Feed (chronological or recommended) with cursor pagination
feedRouter.get('/', optionalAuth, (req, res) => {
  const db = getDb();
  const viewerId = req.user?.id;
  const mode = req.query.mode === 'recommended' ? 'recommended' : 'latest';
  const authorId = req.query.authorId as string | undefined;
  const groupId = req.query.groupId as string | undefined;
  const pageId = req.query.pageId as string | undefined;
  const savedOnly = req.query.saved === 'true';
  const draftsOnly = req.query.drafts === 'true';
  const cursor = req.query.cursor as string | undefined;
  const limit = Math.min(Math.max(Number(req.query.limit || 15), 1), 50);

  let sql = 'SELECT p.* FROM posts p ';
  const where: string[] = ['p.is_deleted = 0', 'p.is_approved = 1'];
  const params: any[] = [];

  if (savedOnly && viewerId) {
    sql += 'JOIN saved_posts sp ON sp.post_id = p.id ';
    where.push('sp.user_id = ?');
    params.push(viewerId);
  }

  if (draftsOnly && viewerId) {
    where.push('p.is_draft = 1 AND p.author_id = ?');
    params.push(viewerId);
  } else {
    where.push('p.is_draft = 0');
    where.push("(p.scheduled_at IS NULL OR p.scheduled_at <= datetime('now'))");
  }

  if (authorId) {
    where.push('p.author_id = ?');
    params.push(authorId);
  }
  if (groupId) {
    where.push('p.group_id = ?');
    params.push(groupId);
  }
  if (pageId) {
    where.push('p.page_id = ?');
    params.push(pageId);
  }
  if (cursor) {
    where.push('p.created_at < ?');
    params.push(cursor);
  }
  if (viewerId) {
    where.push('p.id NOT IN (SELECT post_id FROM hidden_posts WHERE user_id = ?)');
    params.push(viewerId);
    const blocked = getBlockedUserIds(viewerId);
    if (blocked.length > 0) {
      where.push(`p.author_id NOT IN (${blocked.map(() => '?').join(',')})`);
      params.push(...blocked);
    }
  }

  const orderBy =
    authorId
      ? 'ORDER BY p.is_pinned DESC, p.created_at DESC'
      : mode === 'recommended'
        ? 'ORDER BY ((SELECT COUNT(*) FROM post_reactions pr WHERE pr.post_id = p.id) * 2 + (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) * 3 + p.shares_count * 4) DESC, p.created_at DESC'
        : 'ORDER BY p.created_at DESC';

  const rows = db.prepare(`${sql} WHERE ${where.join(' AND ')} ${orderBy} LIMIT ?`).all(...params, limit + 10) as any[];
  const visible = rows.filter((r) => canViewPost(r, viewerId)).slice(0, limit);
  const nextCursor = visible.length === limit ? visible[visible.length - 1].created_at : null;

  res.json({
    posts: visible.map((r) => hydratePost(r, viewerId)),
    nextCursor,
  });
});

// Create Post
const safeHttpUrl = z
  .string()
  .url()
  .refine((u) => /^https?:\/\//i.test(u), 'Chỉ chấp nhận liên kết http:// hoặc https://');

const safeMediaUrl = z
  .string()
  .min(1)
  .refine((u) => /^(\/uploads\/|https?:\/\/)/i.test(u), 'URL media không hợp lệ');

const createPostSchema = z.object({
  content: z.string().max(5000).default(''),
  privacy: z.enum(['public', 'friends', 'only_me']).default('public'),
  backgroundPreset: z.string().max(32).default('none'),
  feeling: z.string().max(60).nullable().optional(),
  location: z.string().max(120).nullable().optional(),
  linkUrl: safeHttpUrl.nullable().optional().or(z.literal('')),
  linkTitle: z.string().max(200).nullable().optional(),
  linkDescription: z.string().max(400).nullable().optional(),
  media: z
    .array(
      z.object({
        id: z.string().optional(),
        type: z.enum(['image', 'video', 'gif']),
        url: safeMediaUrl,
        thumbnailUrl: safeMediaUrl.nullable().optional(),
      }),
    )
    .max(10)
    .default([]),
  poll: z
    .object({
      question: z.string().trim().min(2).max(200),
      options: z.array(z.string().trim().min(1).max(100)).min(2).max(6),
      expiresInHours: z.number().int().min(1).max(168).optional(),
    })
    .nullable()
    .optional(),
  sharedPostId: z.string().nullable().optional(),
  groupId: z.string().nullable().optional(),
  pageId: z.string().nullable().optional(),
  isDraft: z.boolean().default(false),
  scheduledAt: z.string().nullable().optional(),
});

feedRouter.post('/', requireAuth, (req, res, next) => {
  try {
    const input = createPostSchema.parse(req.body);
    if (!input.content.trim() && input.media.length === 0 && !input.poll && !input.sharedPostId) {
      throw new AppError(400, 'Vui lòng nhập nội dung, thêm ảnh/video hoặc tạo bình chọn');
    }
    const bannedWord = containsBannedWords(input.content);
    if (bannedWord) {
      throw new AppError(400, 'Nội dung bài viết vi phạm tiêu chuẩn cộng đồng VTOP');
    }

    const db = getDb();
    const id = uuid();
    const hashtags = extractHashtags(input.content);
    const mentionUsernames = extractMentions(input.content);
    const mediaWithIds = input.media.map((m) => ({ ...m, id: m.id || uuid() }));

    let isApproved = 1;
    if (input.groupId) {
      const grp = db.prepare('SELECT require_post_approval FROM groups WHERE id = ?').get(input.groupId) as
        | { require_post_approval: number }
        | undefined;
      if (grp?.require_post_approval) isApproved = 0;
    }

    db.prepare(`
      INSERT INTO posts (
        id, author_id, content, content_norm, privacy, background_preset, feeling, location,
        link_url, link_title, link_description, media_json, hashtags_json, mentions_json,
        shared_post_id, group_id, page_id, is_draft, scheduled_at, is_approved
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      req.user!.id,
      input.content.trim(),
      normalizeVietnamese(input.content),
      input.privacy,
      input.backgroundPreset,
      input.feeling || null,
      input.location || null,
      input.linkUrl || null,
      input.linkTitle || null,
      input.linkDescription || null,
      JSON.stringify(mediaWithIds),
      JSON.stringify(hashtags),
      JSON.stringify(mentionUsernames),
      input.sharedPostId || null,
      input.groupId || null,
      input.pageId || null,
      input.isDraft ? 1 : 0,
      input.scheduledAt || null,
      isApproved,
    );

    if (input.poll) {
      const expiresAt = input.poll.expiresInHours
        ? new Date(Date.now() + input.poll.expiresInHours * 3600_000).toISOString()
        : null;
      db.prepare('INSERT INTO post_polls (post_id, question, expires_at) VALUES (?, ?, ?)').run(
        id,
        input.poll.question,
        expiresAt,
      );
      input.poll.options.forEach((opt, idx) => {
        db.prepare('INSERT INTO poll_options (id, post_id, option_text, position) VALUES (?, ?, ?, ?)').run(
          uuid(),
          id,
          opt,
          idx,
        );
      });
    }

    if (input.sharedPostId) {
      db.prepare('UPDATE posts SET shares_count = shares_count + 1 WHERE id = ?').run(input.sharedPostId);
    }

    // Notify mentioned users
    if (mentionUsernames.length > 0 && !input.isDraft) {
      const me = db.prepare('SELECT display_name FROM users WHERE id = ?').get(req.user!.id) as { display_name: string };
      for (const uname of mentionUsernames) {
        const target = db.prepare('SELECT id FROM users WHERE LOWER(username) = ?').get(uname) as { id: string } | undefined;
        if (target && target.id !== req.user!.id) {
          const nid = createNotification({
            userId: target.id,
            actorId: req.user!.id,
            type: 'mention',
            title: 'Bạn được nhắc đến',
            body: `${me.display_name} đã nhắc đến bạn trong một bài viết.`,
            linkUrl: `/post/${id}`,
          });
          if (nid) emitToUser(target.id, 'notification:new', { id: nid });
        }
      }
    }

    const created = db.prepare('SELECT * FROM posts WHERE id = ?').get(id);
    const hydrated = hydratePost(created, req.user!.id);
    if (!input.isDraft && input.privacy === 'public') {
      broadcastGlobal('feed:post_created', { postId: hydrated.id });
    }
    res.status(201).json({ post: hydrated });
  } catch (err) {
    next(err);
  }
});

// Single post detail
feedRouter.get('/:postId', optionalAuth, (req, res, next) => {
  try {
    const db = getDb();
    const row = db.prepare('SELECT * FROM posts WHERE id = ? AND is_deleted = 0').get(String(req.params.postId));
    if (!row || !canViewPost(row, req.user?.id)) {
      throw new AppError(404, 'Không tìm thấy bài viết hoặc bạn không có quyền xem');
    }
    res.json({ post: hydratePost(row, req.user?.id) });
  } catch (err) {
    next(err);
  }
});

// Edit Post / Privacy / Pin
feedRouter.patch('/:postId', requireAuth, (req, res, next) => {
  try {
    const db = getDb();
    const existing = db.prepare('SELECT * FROM posts WHERE id = ? AND is_deleted = 0').get(String(req.params.postId)) as any;
    if (!existing) throw new AppError(404, 'Không tìm thấy bài viết');
    if (existing.author_id !== req.user!.id && !['admin', 'super_admin'].includes(req.user!.role)) {
      throw new AppError(403, 'Bạn không có quyền chỉnh sửa bài viết này');
    }
    const input = z
      .object({
        content: z.string().max(5000).optional(),
        privacy: z.enum(['public', 'friends', 'only_me']).optional(),
        isPinned: z.boolean().optional(),
        isDraft: z.boolean().optional(),
      })
      .parse(req.body);

    if (input.content !== undefined) {
      db.prepare("UPDATE posts SET content = ?, content_norm = ?, hashtags_json = ?, updated_at = datetime('now') WHERE id = ?").run(
        input.content.trim(),
        normalizeVietnamese(input.content),
        JSON.stringify(extractHashtags(input.content)),
        existing.id,
      );
    }
    if (input.privacy !== undefined) {
      db.prepare("UPDATE posts SET privacy = ?, updated_at = datetime('now') WHERE id = ?").run(input.privacy, existing.id);
    }
    if (input.isPinned !== undefined) {
      if (input.isPinned) {
        db.prepare('UPDATE posts SET is_pinned = 0 WHERE author_id = ?').run(existing.author_id);
      }
      db.prepare('UPDATE posts SET is_pinned = ? WHERE id = ?').run(input.isPinned ? 1 : 0, existing.id);
    }
    if (input.isDraft !== undefined) {
      db.prepare('UPDATE posts SET is_draft = ? WHERE id = ?').run(input.isDraft ? 1 : 0, existing.id);
    }

    const updated = db.prepare('SELECT * FROM posts WHERE id = ?').get(existing.id);
    const hydrated = hydratePost(updated, req.user!.id);
    broadcastGlobal('feed:post_updated', { postId: existing.id });
    res.json({ post: hydrated });
  } catch (err) {
    next(err);
  }
});

// Delete Post
feedRouter.delete('/:postId', requireAuth, (req, res, next) => {
  try {
    const db = getDb();
    const existing = db.prepare('SELECT author_id FROM posts WHERE id = ?').get(String(req.params.postId)) as
      | { author_id: string }
      | undefined;
    if (!existing) throw new AppError(404, 'Không tìm thấy bài viết');
    if (existing.author_id !== req.user!.id && !['moderator', 'admin', 'super_admin'].includes(req.user!.role)) {
      throw new AppError(403, 'Bạn không có quyền xóa bài viết này');
    }
    db.prepare("UPDATE posts SET is_deleted = 1, updated_at = datetime('now') WHERE id = ?").run(String(req.params.postId));
    broadcastGlobal('feed:post_deleted', { postId: String(req.params.postId) });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// React to post (toggle or switch)
feedRouter.post('/:postId/react', requireAuth, (req, res, next) => {
  try {
    const reaction = z.enum(REACTION_TYPES).nullable().parse(req.body?.reaction ?? 'like');
    const db = getDb();
    const post = db.prepare('SELECT id, author_id FROM posts WHERE id = ? AND is_deleted = 0').get(String(req.params.postId)) as
      | { id: string; author_id: string }
      | undefined;
    if (!post) throw new AppError(404, 'Không tìm thấy bài viết');

    const existing = db
      .prepare('SELECT reaction_type FROM post_reactions WHERE post_id = ? AND user_id = ?')
      .get(post.id, req.user!.id) as { reaction_type: ReactionType } | undefined;

    if (!reaction || (existing && existing.reaction_type === reaction)) {
      db.prepare('DELETE FROM post_reactions WHERE post_id = ? AND user_id = ?').run(post.id, req.user!.id);
    } else {
      db.prepare(
        `INSERT INTO post_reactions (post_id, user_id, reaction_type)
         VALUES (?, ?, ?)
         ON CONFLICT(post_id, user_id) DO UPDATE SET reaction_type = excluded.reaction_type`,
      ).run(post.id, req.user!.id, reaction);

      if (post.author_id !== req.user!.id) {
        const me = db.prepare('SELECT display_name FROM users WHERE id = ?').get(req.user!.id) as { display_name: string };
        const nid = createNotification({
          userId: post.author_id,
          actorId: req.user!.id,
          type: 'reaction',
          title: 'Cảm xúc mới',
          body: `${me.display_name} đã bày tỏ cảm xúc với bài viết của bạn.`,
          linkUrl: `/post/${post.id}`,
        });
        if (nid) emitToUser(post.author_id, 'notification:new', { id: nid });
      }
    }

    const updated = db.prepare('SELECT * FROM posts WHERE id = ?').get(post.id);
    const hydrated = hydratePost(updated, req.user!.id);
    broadcastGlobal('post:reaction_updated', {
      postId: hydrated.id,
      totalReactions: hydrated.totalReactions,
      reactionCounts: hydrated.reactionCounts,
    });
    res.json({ post: hydrated });
  } catch (err) {
    next(err);
  }
});

// List users who reacted to a post (Facebook-style Reactions viewer)
feedRouter.get('/:postId/reactions', optionalAuth, (req, res, next) => {
  try {
    const db = getDb();
    const postId = String(req.params.postId);
    const post = db.prepare('SELECT * FROM posts WHERE id = ? AND is_deleted = 0').get(postId);
    if (!post || !canViewPost(post, req.user?.id)) {
      throw new AppError(404, 'Không tìm thấy bài viết');
    }

    const blocked = getBlockedUserIds(req.user?.id);
    const rows = db
      .prepare(
        `SELECT pr.reaction_type, pr.created_at, u.id, u.username, u.display_name, u.avatar_url, u.verified, u.role, u.user_level, u.creator_level, u.show_online_status, u.last_seen_at
         FROM post_reactions pr
         JOIN users u ON u.id = pr.user_id
         WHERE pr.post_id = ?
         ORDER BY pr.created_at DESC
         LIMIT 200`,
      )
      .all(postId) as any[];

    const reactions = rows
      .filter((r) => !blocked.includes(r.id))
      .map((r) => ({
        reaction: r.reaction_type as ReactionType,
        createdAt: r.created_at,
        user: mapUserSummary(r),
      }));

    res.json({ reactions });
  } catch (err) {
    next(err);
  }
});

// Poll Vote
feedRouter.post('/:postId/poll/vote', requireAuth, (req, res, next) => {
  try {
    const optionId = z.string().min(1).parse(req.body?.optionId);
    const db = getDb();
    const opt = db
      .prepare('SELECT id FROM poll_options WHERE id = ? AND post_id = ?')
      .get(optionId, String(req.params.postId));
    if (!opt) throw new AppError(404, 'Không tìm thấy lựa chọn bình chọn');

    db.prepare(
      `INSERT INTO poll_votes (post_id, option_id, user_id)
       VALUES (?, ?, ?)
       ON CONFLICT(post_id, user_id) DO UPDATE SET option_id = excluded.option_id`,
    ).run(String(req.params.postId), optionId, req.user!.id);

    const updated = db.prepare('SELECT * FROM posts WHERE id = ?').get(String(req.params.postId));
    res.json({ post: hydratePost(updated, req.user!.id) });
  } catch (err) {
    next(err);
  }
});

// Save / Unsave / Hide
feedRouter.post('/:postId/save', requireAuth, (req, res) => {
  const db = getDb();
  const exists = db
    .prepare('SELECT 1 FROM saved_posts WHERE user_id = ? AND post_id = ?')
    .get(req.user!.id, String(req.params.postId));
  if (exists) {
    db.prepare('DELETE FROM saved_posts WHERE user_id = ? AND post_id = ?').run(req.user!.id, String(req.params.postId));
    res.json({ isSaved: false });
  } else {
    db.prepare('INSERT OR IGNORE INTO saved_posts (user_id, post_id) VALUES (?, ?)').run(req.user!.id, String(req.params.postId));
    res.json({ isSaved: true });
  }
});

feedRouter.post('/:postId/hide', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('INSERT OR IGNORE INTO hidden_posts (user_id, post_id) VALUES (?, ?)').run(req.user!.id, String(req.params.postId));
  res.json({ ok: true });
});

// Comments (nested)
feedRouter.get('/:postId/comments', optionalAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT c.*, u.username, u.display_name, u.avatar_url, u.verified, u.role, u.user_level, u.creator_level
       FROM comments c
       JOIN users u ON u.id = c.author_id
       WHERE c.post_id = ? AND c.is_deleted = 0
       ORDER BY c.created_at ASC`,
    )
    .all(String(req.params.postId)) as any[];

  const mapped: CommentItem[] = rows.map((r) => {
    const reactionsCount = (
      db.prepare('SELECT COUNT(*) as c FROM comment_reactions WHERE comment_id = ?').get(r.id) as { c: number }
    ).c;
    const myReaction = req.user
      ? ((
          db
            .prepare('SELECT reaction_type FROM comment_reactions WHERE comment_id = ? AND user_id = ?')
            .get(r.id, req.user.id) as { reaction_type: ReactionType } | undefined
        )?.reaction_type || null)
      : null;

    const editCount = (
      db.prepare('SELECT COUNT(*) as c FROM comment_edits WHERE comment_id = ?').get(r.id) as { c: number }
    ).c;

    return {
      id: r.id,
      postId: r.post_id,
      parentId: r.parent_id || null,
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
      content: r.content,
      mediaUrl: r.media_url || null,
      mediaType: r.media_type || null,
      reactionsCount,
      myReaction,
      repliesCount: 0,
      replies: [],
      isEdited: editCount > 0,
      editCount,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  });

  // Nest replies under top-level comments
  const byId = new Map(mapped.map((c) => [c.id, c]));
  const roots: CommentItem[] = [];
  for (const c of mapped) {
    if (c.parentId && byId.has(c.parentId)) {
      const parent = byId.get(c.parentId)!;
      parent.replies!.push(c);
      parent.repliesCount = parent.replies!.length;
    } else {
      roots.push(c);
    }
  }

  res.json({ comments: roots });
});

feedRouter.post('/:postId/comments', requireAuth, (req, res, next) => {
  try {
    const input = z
      .object({
        content: z.string().trim().min(1, 'Vui lòng nhập nội dung bình luận').max(2000),
        parentId: z.string().nullable().optional(),
        mediaUrl: z.string().nullable().optional(),
        mediaType: z.enum(['image', 'gif']).nullable().optional(),
      })
      .parse(req.body);

    if (containsBannedWords(input.content)) {
      throw new AppError(400, 'Bình luận chứa từ ngữ không phù hợp');
    }

    const db = getDb();
    const post = db.prepare('SELECT id, author_id FROM posts WHERE id = ? AND is_deleted = 0').get(String(req.params.postId)) as
      | { id: string; author_id: string }
      | undefined;
    if (!post) throw new AppError(404, 'Không tìm thấy bài viết');

    const id = uuid();
    db.prepare(`
      INSERT INTO comments (id, post_id, parent_id, author_id, content, media_url, media_type)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, post.id, input.parentId || null, req.user!.id, input.content, input.mediaUrl || null, input.mediaType || null);

    const me = db
      .prepare('SELECT id, username, display_name, avatar_url, verified, role, user_level, creator_level FROM users WHERE id = ?')
      .get(req.user!.id) as any;

    if (post.author_id !== req.user!.id) {
      const nid = createNotification({
        userId: post.author_id,
        actorId: req.user!.id,
        type: 'comment',
        title: 'Bình luận mới',
        body: `${me.display_name}: ${input.content.slice(0, 80)}`,
        linkUrl: `/post/${post.id}`,
      });
      if (nid) emitToUser(post.author_id, 'notification:new', { id: nid });
    }

    const row = db.prepare('SELECT * FROM comments WHERE id = ?').get(id) as any;
    broadcastGlobal('post:comment_updated', { postId: post.id });
    res.status(201).json({
      comment: {
        id: row.id,
        postId: row.post_id,
        parentId: row.parent_id,
        author: mapUserSummary(me),
        content: row.content,
        mediaUrl: row.media_url,
        mediaType: row.media_type,
        reactionsCount: 0,
        myReaction: null,
        repliesCount: 0,
        replies: [],
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      },
    });
  } catch (err) {
    next(err);
  }
});

feedRouter.patch('/comments/:commentId', requireAuth, (req, res, next) => {
  try {
    const content = z.string().trim().min(1).max(2000).parse(req.body?.content);
    const db = getDb();
    const commentId = String(req.params.commentId);
    const row = db
      .prepare('SELECT author_id, content FROM comments WHERE id = ? AND is_deleted = 0')
      .get(commentId) as { author_id: string; content: string } | undefined;
    if (!row) throw new AppError(404, 'Không tìm thấy bình luận');
    if (row.author_id !== req.user!.id) throw new AppError(403, 'Bạn không có quyền sửa bình luận này');

    if (row.content !== content) {
      db.prepare('INSERT INTO comment_edits (id, comment_id, previous_content) VALUES (?, ?, ?)').run(
        uuid(),
        commentId,
        row.content,
      );
      db.prepare("UPDATE comments SET content = ?, updated_at = datetime('now') WHERE id = ?").run(content, commentId);
    }
    const editCount = (
      db.prepare('SELECT COUNT(*) as c FROM comment_edits WHERE comment_id = ?').get(commentId) as { c: number }
    ).c;
    const postRow = db.prepare('SELECT post_id FROM comments WHERE id = ?').get(commentId) as { post_id: string } | undefined;
    if (postRow) broadcastGlobal('post:comment_updated', { postId: postRow.post_id });
    res.json({ ok: true, content, isEdited: editCount > 0, editCount });
  } catch (err) {
    next(err);
  }
});

// Comment edit history
feedRouter.get('/comments/:commentId/history', optionalAuth, (req, res, next) => {
  try {
    const db = getDb();
    const commentId = String(req.params.commentId);
    const comment = db
      .prepare('SELECT id, content, created_at, updated_at FROM comments WHERE id = ? AND is_deleted = 0')
      .get(commentId) as { id: string; content: string; created_at: string; updated_at: string } | undefined;
    if (!comment) throw new AppError(404, 'Không tìm thấy bình luận');

    const edits = db
      .prepare('SELECT id, previous_content, edited_at FROM comment_edits WHERE comment_id = ? ORDER BY edited_at DESC')
      .all(commentId) as Array<{ id: string; previous_content: string; edited_at: string }>;

    res.json({
      commentId: comment.id,
      currentContent: comment.content,
      createdAt: comment.created_at,
      updatedAt: comment.updated_at,
      edits: edits.map((e) => ({ id: e.id, content: e.previous_content, editedAt: e.edited_at })),
    });
  } catch (err) {
    next(err);
  }
});

feedRouter.delete('/comments/:commentId', requireAuth, (req, res, next) => {
  try {
    const db = getDb();
    const row = db.prepare('SELECT author_id FROM comments WHERE id = ?').get(String(req.params.commentId)) as
      | { author_id: string }
      | undefined;
    if (!row) throw new AppError(404, 'Không tìm thấy bình luận');
    if (row.author_id !== req.user!.id && !['moderator', 'admin', 'super_admin'].includes(req.user!.role)) {
      throw new AppError(403, 'Bạn không có quyền xóa bình luận này');
    }
    db.prepare('UPDATE comments SET is_deleted = 1 WHERE id = ?').run(String(req.params.commentId));
    const postRow = db.prepare('SELECT post_id FROM comments WHERE id = ?').get(String(req.params.commentId)) as { post_id: string } | undefined;
    if (postRow) broadcastGlobal('post:comment_updated', { postId: postRow.post_id });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
