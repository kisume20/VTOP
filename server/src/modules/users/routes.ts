import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuid } from 'uuid';
import { getDb, withTransaction } from '../../db/index.js';
import { optionalAuth, requireAuth } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { normalizeVietnamese } from '../../utils/vnNormalize.js';
import {
  buildUserProfile,
  getBlockedUserIds,
  isBlockedBetween,
  mapUserSummary,
  type UserRow,
} from '../../utils/userMapper.js';
import { createNotification } from '../../utils/audit.js';
import { broadcastGlobal, emitToUser } from '../../realtime/hub.js';

export const usersRouter = Router();

// Friend suggestions & lists
usersRouter.get('/friends/suggestions', requireAuth, (req, res) => {
  const db = getDb();
  const me = req.user!.id;
  const blocked = getBlockedUserIds(me);
  const rows = db
    .prepare(
      `SELECT u.* FROM users u
       WHERE u.id != ? AND u.status = 'active'
         AND u.id NOT IN (
           SELECT CASE WHEN requester_id = ? THEN addressee_id ELSE requester_id END
           FROM friendships WHERE (requester_id = ? OR addressee_id = ?) AND status IN ('accepted', 'pending')
         )
       ORDER BY u.verified DESC, u.created_at DESC
       LIMIT 30`,
    )
    .all(me, me, me, me) as unknown as UserRow[];

  const filtered = rows.filter((r) => !blocked.includes(r.id)).map((r) => buildUserProfile(r, me));
  res.json({ users: filtered });
});

usersRouter.get('/friends/requests', requireAuth, (req, res) => {
  const db = getDb();
  const me = req.user!.id;
  const incoming = db
    .prepare(
      `SELECT f.id as request_id, f.created_at as requested_at, u.*
       FROM friendships f
       JOIN users u ON u.id = f.requester_id
       WHERE f.addressee_id = ? AND f.status = 'pending'
       ORDER BY f.created_at DESC`,
    )
    .all(me) as any[];
  const outgoing = db
    .prepare(
      `SELECT f.id as request_id, f.created_at as requested_at, u.*
       FROM friendships f
       JOIN users u ON u.id = f.addressee_id
       WHERE f.requester_id = ? AND f.status = 'pending'
       ORDER BY f.created_at DESC`,
    )
    .all(me) as any[];

  res.json({
    incoming: incoming.map((r) => ({ requestId: r.request_id, requestedAt: r.requested_at, user: buildUserProfile(r, me) })),
    outgoing: outgoing.map((r) => ({ requestId: r.request_id, requestedAt: r.requested_at, user: buildUserProfile(r, me) })),
  });
});

usersRouter.get('/friends/list', requireAuth, (req, res) => {
  const db = getDb();
  const targetId = (req.query.userId as string) || req.user!.id;
  const rows = db
    .prepare(
      `SELECT u.* FROM friendships f
       JOIN users u ON u.id = CASE WHEN f.requester_id = ? THEN f.addressee_id ELSE f.requester_id END
       WHERE f.status = 'accepted' AND (f.requester_id = ? OR f.addressee_id = ?)
       ORDER BY u.display_name ASC`,
    )
    .all(targetId, targetId, targetId) as unknown as UserRow[];
  res.json({ friends: rows.map((r) => buildUserProfile(r, req.user!.id)) });
});

usersRouter.get('/blocked/list', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT u.* FROM user_relations r
       JOIN users u ON u.id = r.target_user_id
       WHERE r.user_id = ? AND r.relation_type = 'block'`,
    )
    .all(req.user!.id) as unknown as UserRow[];
  res.json({ users: rows.map((r) => mapUserSummary(r)) });
});

// Crown Enhancement (+0 -> +15: 1 free/24h or 1,000 coins, 25% base - 1%/level min 10%, never downgrades)
usersRouter.post('/me/crown/enhance', requireAuth, (req, res, next) => {
  try {
    const me = req.user!.id;
    const result = withTransaction((db) => {
      const u = db
        .prepare('SELECT id, coin_balance, crown_level, crown_enabled, crown_last_free_at FROM users WHERE id = ?')
        .get(me) as {
        id: string;
        coin_balance: number;
        crown_level: number;
        crown_enabled: number;
        crown_last_free_at: string | null;
      };
      if (!u) throw new AppError(404, 'Không tìm thấy tài khoản');
      if (u.crown_level >= 15) throw new AppError(400, 'Vương Miện đã đạt cấp tối đa +15');

      const now = Date.now();
      const lastFreeMs = u.crown_last_free_at ? new Date(u.crown_last_free_at).getTime() : 0;
      const isFree = !lastFreeMs || now - lastFreeMs >= 24 * 60 * 60 * 1000;
      const cost = isFree ? 0 : 1000;

      if (!isFree && u.coin_balance < cost) {
        throw new AppError(400, 'Cần 1.000 VTOP Coin hoặc chờ lượt cường hoá miễn phí sau 24 giờ');
      }

      const successRate = Math.max(10, 25 - u.crown_level);
      const succeeded = Math.random() * 100 < successRate;
      const nextLevel = succeeded ? u.crown_level + 1 : u.crown_level;
      const nextBalance = u.coin_balance - cost;
      const nextFreeAt = isFree ? new Date(now).toISOString() : u.crown_last_free_at;

      db.prepare('UPDATE users SET crown_level = ?, coin_balance = ?, crown_last_free_at = ? WHERE id = ?').run(
        nextLevel,
        nextBalance,
        nextFreeAt,
        me,
      );

      if (cost > 0) {
        db.prepare(
          `INSERT INTO wallet_ledger (id, user_id, entry_type, amount_coins, balance_after, reference_type, reference_id, description)
           VALUES (?, ?, 'debit', ?, ?, 'crown_enhance', ?, ?)`,
        ).run(uuid(), me, -cost, nextBalance, `crown-${nextLevel}`, `Cường hoá Vương Miện (+${u.crown_level} → +${nextLevel})`);
      }

      return {
        succeeded,
        previousLevel: u.crown_level,
        crownLevel: nextLevel,
        successRate,
        usedFreeAttempt: isFree,
        costCoins: cost,
        coinBalance: nextBalance,
        crownLastFreeAt: nextFreeAt,
      };
    });

    if (result.succeeded) broadcastGlobal('rankings:updated', { reason: 'crown', userId: me });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// Toggle Crown display on/off (applies to VTOK & LIVE chat)
usersRouter.patch('/me/crown/toggle', requireAuth, (req, res, next) => {
  try {
    const enabled = z.boolean().parse(req.body?.enabled);
    const db = getDb();
    db.prepare('UPDATE users SET crown_enabled = ? WHERE id = ?').run(enabled ? 1 : 0, req.user!.id);
    res.json({ crownEnabled: enabled });
  } catch (err) {
    next(err);
  }
});

// Update own profile
usersRouter.patch('/me/profile', requireAuth, (req, res, next) => {
  try {
    const input = z
      .object({
        displayName: z.string().trim().min(2).max(60).optional(),
        bio: z.string().max(300).nullable().optional(),
        location: z.string().max(100).nullable().optional(),
        work: z.string().max(120).nullable().optional(),
        education: z.string().max(120).nullable().optional(),
        website: z.string().max(200).nullable().optional(),
        avatarUrl: z.string().max(500).nullable().optional(),
        coverUrl: z.string().max(500).nullable().optional(),
        socialLinks: z.record(z.string()).optional(),
      })
      .parse(req.body);

    const db = getDb();
    const sets: string[] = [];
    const vals: any[] = [];
    if (input.displayName !== undefined) {
      sets.push('display_name = ?, display_name_norm = ?');
      vals.push(input.displayName, normalizeVietnamese(input.displayName));
    }
    if (input.bio !== undefined) {
      sets.push('bio = ?');
      vals.push(input.bio);
    }
    if (input.location !== undefined) {
      sets.push('location = ?');
      vals.push(input.location);
    }
    if (input.work !== undefined) {
      sets.push('work = ?');
      vals.push(input.work);
    }
    if (input.education !== undefined) {
      sets.push('education = ?');
      vals.push(input.education);
    }
    if (input.website !== undefined) {
      sets.push('website = ?');
      vals.push(input.website);
    }
    if (input.avatarUrl !== undefined) {
      sets.push('avatar_url = ?');
      vals.push(input.avatarUrl);
    }
    if (input.coverUrl !== undefined) {
      sets.push('cover_url = ?');
      vals.push(input.coverUrl);
    }
    if (input.socialLinks !== undefined) {
      sets.push('social_links_json = ?');
      vals.push(JSON.stringify(input.socialLinks));
    }

    if (sets.length > 0) {
      sets.push("updated_at = datetime('now')");
      vals.push(req.user!.id);
      db.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).run(...vals);
    }

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as unknown as UserRow;
    res.json({ user: buildUserProfile(updated, req.user!.id) });
  } catch (err) {
    next(err);
  }
});

// Get user profile by id or username
usersRouter.get('/:idOrUsername', optionalAuth, (req, res, next) => {
  try {
    const db = getDb();
    const param = String(req.params.idOrUsername);
    const user = db
      .prepare("SELECT * FROM users WHERE (id = ? OR LOWER(username) = LOWER(?)) AND status != 'deleted' LIMIT 1")
      .get(param, param) as unknown as UserRow | undefined;
    if (!user) throw new AppError(404, 'Không tìm thấy người dùng');

    if (req.user && isBlockedBetween(req.user.id, user.id)) {
      throw new AppError(403, 'Không thể xem trang cá nhân này');
    }

    res.json({ user: buildUserProfile(user, req.user?.id) });
  } catch (err) {
    next(err);
  }
});

// Send friend request
usersRouter.post('/:targetId/friend-request', requireAuth, (req, res, next) => {
  try {
    const me = req.user!.id;
    const targetId = String(req.params.targetId);
    if (me === targetId) throw new AppError(400, 'Không thể tự kết bạn với chính mình');
    if (isBlockedBetween(me, targetId)) throw new AppError(403, 'Không thể gửi lời mời kết bạn');

    const db = getDb();
    const target = db.prepare('SELECT id, display_name FROM users WHERE id = ?').get(targetId) as any;
    if (!target) throw new AppError(404, 'Không tìm thấy người dùng');

    const existing = db
      .prepare(
        `SELECT * FROM friendships
         WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)`,
      )
      .get(me, targetId, targetId, me) as any;

    if (existing) {
      if (existing.status === 'accepted') throw new AppError(409, 'Hai bạn đã là bạn bè');
      if (existing.status === 'pending') {
        // If target already sent us a request, accept it automatically
        if (existing.requester_id === targetId) {
          db.prepare("UPDATE friendships SET status = 'accepted', updated_at = datetime('now') WHERE id = ?").run(existing.id);
          db.prepare('INSERT OR IGNORE INTO follows (follower_id, following_id) VALUES (?, ?)').run(me, targetId);
          db.prepare('INSERT OR IGNORE INTO follows (follower_id, following_id) VALUES (?, ?)').run(targetId, me);
          res.json({ status: 'friends' });
          return;
        }
        throw new AppError(409, 'Đã gửi lời mời kết bạn trước đó');
      }
      db.prepare("UPDATE friendships SET requester_id = ?, addressee_id = ?, status = 'pending', updated_at = datetime('now') WHERE id = ?").run(
        me,
        targetId,
        existing.id,
      );
    } else {
      db.prepare(`INSERT INTO friendships (id, requester_id, addressee_id, status) VALUES (?, ?, ?, 'pending')`).run(
        uuid(),
        me,
        targetId,
      );
    }

    const meRow = db.prepare('SELECT display_name FROM users WHERE id = ?').get(me) as { display_name: string };
    const notifId = createNotification({
      userId: targetId,
      actorId: me,
      type: 'friend_request',
      title: 'Lời mời kết bạn mới',
      body: `${meRow.display_name} đã gửi cho bạn lời mời kết bạn.`,
      linkUrl: '/friends',
    });
    if (notifId) emitToUser(targetId, 'notification:new', { id: notifId });
    emitToUser(targetId, 'friends:updated', { fromUserId: me });
    emitToUser(me, 'friends:updated', { targetId });

    res.status(201).json({ status: 'outgoing_request' });
  } catch (err) {
    next(err);
  }
});

// Accept / Reject / Cancel / Unfriend
usersRouter.post('/:targetId/friend-accept', requireAuth, (req, res, next) => {
  try {
    const me = req.user!.id;
    const targetId = String(req.params.targetId);
    const db = getDb();
    const row = db
      .prepare("SELECT id FROM friendships WHERE requester_id = ? AND addressee_id = ? AND status = 'pending'")
      .get(targetId, me) as { id: string } | undefined;
    if (!row) throw new AppError(404, 'Không tìm thấy lời mời kết bạn');

    db.prepare("UPDATE friendships SET status = 'accepted', updated_at = datetime('now') WHERE id = ?").run(row.id);
    db.prepare('INSERT OR IGNORE INTO follows (follower_id, following_id) VALUES (?, ?)').run(me, targetId);
    db.prepare('INSERT OR IGNORE INTO follows (follower_id, following_id) VALUES (?, ?)').run(targetId, me);

    const meRow = db.prepare('SELECT display_name FROM users WHERE id = ?').get(me) as { display_name: string };
    const notifId = createNotification({
      userId: targetId,
      actorId: me,
      type: 'friend_accepted',
      title: 'Đã chấp nhận kết bạn',
      body: `${meRow.display_name} đã chấp nhận lời mời kết bạn của bạn.`,
      linkUrl: `/profile/${me}`,
    });
    if (notifId) emitToUser(targetId, 'notification:new', { id: notifId });
    emitToUser(targetId, 'friends:updated', { fromUserId: me });
    emitToUser(me, 'friends:updated', { targetId });

    res.json({ status: 'friends' });
  } catch (err) {
    next(err);
  }
});

usersRouter.delete('/:targetId/friend', requireAuth, (req, res) => {
  const me = req.user!.id;
  const targetId = String(req.params.targetId);
  const db = getDb();
  db.prepare(
    'DELETE FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)',
  ).run(me, targetId, targetId, me);
  emitToUser(targetId, 'friends:updated', { fromUserId: me });
  emitToUser(me, 'friends:updated', { targetId });
  res.json({ status: 'none' });
});

// Follow / Unfollow
usersRouter.post('/:targetId/follow', requireAuth, (req, res, next) => {
  try {
    const me = req.user!.id;
    const targetId = String(req.params.targetId);
    if (me === targetId) throw new AppError(400, 'Không thể tự theo dõi chính mình');
    if (isBlockedBetween(me, targetId)) throw new AppError(403, 'Không thể theo dõi người dùng này');

    const db = getDb();
    db.prepare('INSERT OR IGNORE INTO follows (follower_id, following_id) VALUES (?, ?)').run(me, targetId);
    const meRow = db.prepare('SELECT display_name FROM users WHERE id = ?').get(me) as { display_name: string };
    const notifId = createNotification({
      userId: targetId,
      actorId: me,
      type: 'follow',
      title: 'Người theo dõi mới',
      body: `${meRow.display_name} đã bắt đầu theo dõi bạn.`,
      linkUrl: `/profile/${me}`,
    });
    if (notifId) emitToUser(targetId, 'notification:new', { id: notifId });
    broadcastGlobal('profile:updated', { userId: targetId });
    res.json({ isFollowing: true });
  } catch (err) {
    next(err);
  }
});

usersRouter.delete('/:targetId/follow', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM follows WHERE follower_id = ? AND following_id = ?').run(req.user!.id, String(req.params.targetId));
  broadcastGlobal('profile:updated', { userId: String(req.params.targetId) });
  res.json({ isFollowing: false });
});

// Block / Mute / Restrict
usersRouter.post('/:targetId/relation/:type', requireAuth, (req, res, next) => {
  try {
    const type = z.enum(['block', 'mute', 'restrict']).parse(String(req.params.type));
    const me = req.user!.id;
    const targetId = String(req.params.targetId);
    if (me === targetId) throw new AppError(400, 'Thao tác không hợp lệ');

    const db = getDb();
    db.prepare('INSERT OR IGNORE INTO user_relations (user_id, target_user_id, relation_type) VALUES (?, ?, ?)').run(
      me,
      targetId,
      type,
    );
    if (type === 'block') {
      // Remove friendship and follows both ways
      db.prepare(
        'DELETE FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)',
      ).run(me, targetId, targetId, me);
      db.prepare(
        'DELETE FROM follows WHERE (follower_id = ? AND following_id = ?) OR (follower_id = ? AND following_id = ?)',
      ).run(me, targetId, targetId, me);
    }
    res.json({ ok: true, relation: type, active: true });
  } catch (err) {
    next(err);
  }
});

usersRouter.delete('/:targetId/relation/:type', requireAuth, (req, res, next) => {
  try {
    const type = z.enum(['block', 'mute', 'restrict']).parse(String(req.params.type));
    const db = getDb();
    db.prepare('DELETE FROM user_relations WHERE user_id = ? AND target_user_id = ? AND relation_type = ?').run(
      req.user!.id,
      String(req.params.targetId),
      type,
    );
    res.json({ ok: true, relation: type, active: false });
  } catch (err) {
    next(err);
  }
});

// Followers / Following lists
usersRouter.get('/:targetId/followers', optionalAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT u.* FROM follows f JOIN users u ON u.id = f.follower_id WHERE f.following_id = ? LIMIT 100')
    .all(String(req.params.targetId)) as unknown as UserRow[];
  res.json({ users: rows.map((r) => mapUserSummary(r)) });
});

usersRouter.get('/:targetId/following', optionalAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT u.* FROM follows f JOIN users u ON u.id = f.following_id WHERE f.follower_id = ? LIMIT 100')
    .all(String(req.params.targetId)) as unknown as UserRow[];
  res.json({ users: rows.map((r) => mapUserSummary(r)) });
});
