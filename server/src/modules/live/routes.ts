import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuid } from 'uuid';
import { getDb } from '../../db/index.js';
import { optionalAuth, requireAuth } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { config } from '../../config.js';
import { normalizeVietnamese } from '../../utils/vnNormalize.js';
import { mapUserSummary } from '../../utils/userMapper.js';
import { containsBannedWords, createNotification } from '../../utils/audit.js';
import { broadcastGlobal, emitToLiveRoom, emitToUser, getRealViewerCount } from '../../realtime/hub.js';
import { finishPkBattle, getPkStateSnapshot } from '../../realtime/pkEngine.js';
import type { LiveRoomItem } from '@vtop/shared';

export const liveRouter = Router();

function hydrateLiveRoom(r: any): LiveRoomItem {
  const db = getDb();
  const host = db
    .prepare('SELECT id, username, display_name, avatar_url, verified, role, user_level, creator_level FROM users WHERE id = ?')
    .get(r.host_id) as any;
  const coHosts = db
    .prepare(
      `SELECT u.id, u.username, u.display_name, u.avatar_url, u.verified, u.role
       FROM live_room_roles lr JOIN users u ON u.id = lr.user_id
       WHERE lr.room_id = ? AND lr.role = 'cohost'`,
    )
    .all(r.id) as any[];

  const realCount = r.status === 'live' ? Math.max(getRealViewerCount(r.id), Number(r.viewer_count || 0)) : Number(r.viewer_count || 0);

  return {
    id: r.id,
    host: mapUserSummary(host),
    title: r.title,
    category: r.category,
    thumbnailUrl: r.thumbnail_url || null,
    status: r.status === 'live' ? 'live' : 'ended',
    viewerCount: realCount,
    peakViewerCount: Number(r.peak_viewer_count || 0),
    totalHearts: Number(r.total_hearts || 0),
    totalGiftCoins: Number(r.total_gift_coins || 0),
    followerOnlyChat: Boolean(r.follower_only_chat),
    slowChatSeconds: Number(r.slow_chat_seconds || 0),
    pinnedCommentId: r.pinned_comment_id || null,
    coHosts: coHosts.map((c) => mapUserSummary(c)),
    activePkId: r.active_pk_id || null,
    startedAt: r.started_at,
    endedAt: r.ended_at || null,
  };
}

// WebRTC ICE server config (STUN/TURN from env)
liveRouter.get('/ice-config', requireAuth, (_req, res) => {
  const iceServers: Array<Record<string, unknown>> = config.stunUrls.map((url) => ({ urls: url }));
  if (config.turnUrl) {
    iceServers.push({
      urls: config.turnUrl,
      username: config.turnUsername,
      credential: config.turnCredential,
    });
  }
  res.json({ iceServers });
});

// List active live rooms
liveRouter.get('/', optionalAuth, (req, res) => {
  const db = getDb();
  const category = req.query.category as string | undefined;
  const status = req.query.status === 'ended' ? 'ended' : 'live';
  const hostId = req.query.hostId as string | undefined;

  const where = ['status = ?'];
  const params: any[] = [status];
  if (category && category !== 'Tất cả') {
    where.push('category = ?');
    params.push(category);
  }
  if (hostId) {
    where.push('host_id = ?');
    params.push(hostId);
  }

  const rows = db
    .prepare(`SELECT * FROM live_rooms WHERE ${where.join(' AND ')} ORDER BY viewer_count DESC, started_at DESC LIMIT 50`)
    .all(...params) as any[];
  res.json({ rooms: rows.map(hydrateLiveRoom) });
});

// Create live room
liveRouter.post('/', requireAuth, (req, res, next) => {
  try {
    const db = getDb();
    const flag = db.prepare("SELECT enabled FROM feature_flags WHERE key = 'live_streaming'").get() as
      | { enabled: number }
      | undefined;
    if (flag && !flag.enabled) throw new AppError(403, 'Tính năng LIVE đang tạm bảo trì');

    const input = z
      .object({
        title: z.string().trim().min(2, 'Nhập tiêu đề phòng LIVE').max(120),
        category: z.string().trim().max(40).default('Trò chuyện'),
        thumbnailUrl: z.string().nullable().optional(),
        followerOnlyChat: z.boolean().default(false),
        slowChatSeconds: z.number().int().min(0).max(60).default(0),
      })
      .parse(req.body);

    // End any previous lingering live room for this host
    db.prepare("UPDATE live_rooms SET status = 'ended', ended_at = datetime('now') WHERE host_id = ? AND status = 'live'").run(
      req.user!.id,
    );

    const id = uuid();
    db.prepare(`
      INSERT INTO live_rooms (id, host_id, title, title_norm, category, thumbnail_url, follower_only_chat, slow_chat_seconds)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      req.user!.id,
      input.title,
      normalizeVietnamese(input.title),
      input.category,
      input.thumbnailUrl || null,
      input.followerOnlyChat ? 1 : 0,
      input.slowChatSeconds,
    );

    // Notify followers
    const me = db.prepare('SELECT display_name FROM users WHERE id = ?').get(req.user!.id) as { display_name: string };
    const followers = db
      .prepare('SELECT follower_id FROM follows WHERE following_id = ? LIMIT 200')
      .all(req.user!.id) as Array<{ follower_id: string }>;
    for (const f of followers) {
      const nid = createNotification({
        userId: f.follower_id,
        actorId: req.user!.id,
        type: 'live_started',
        title: `${me.display_name} đang phát trực tiếp!`,
        body: input.title,
        linkUrl: `/live/${id}`,
      });
      if (nid) emitToUser(f.follower_id, 'notification:new', { id: nid });
    }

    const row = db.prepare('SELECT * FROM live_rooms WHERE id = ?').get(id);
    const hydratedRoom = hydrateLiveRoom(row);
    broadcastGlobal('live:rooms_updated', { action: 'created', roomId: id });
    res.status(201).json({ room: hydratedRoom });
  } catch (err) {
    next(err);
  }
});

// Get room detail + comments + leaderboard + active PK
liveRouter.get('/:roomId', optionalAuth, (req, res, next) => {
  try {
    const db = getDb();
    const row = db.prepare('SELECT * FROM live_rooms WHERE id = ?').get(String(req.params.roomId)) as any;
    if (!row) throw new AppError(404, 'Không tìm thấy phòng LIVE');

    const comments = db
      .prepare(
        `SELECT lc.*, u.username, u.display_name, u.avatar_url, u.verified, u.role
         FROM live_comments lc JOIN users u ON u.id = lc.user_id
         WHERE lc.room_id = ? ORDER BY lc.created_at DESC LIMIT 60`,
      )
      .all(row.id) as any[];

    const giftLeaderboard = db
      .prepare(
        `SELECT u.id, u.username, u.display_name, u.avatar_url, u.verified, u.role, SUM(gt.total_coins) as total_coins
         FROM gift_transactions gt JOIN users u ON u.id = gt.sender_id
         WHERE gt.room_id = ?
         GROUP BY gt.sender_id
         ORDER BY total_coins DESC
         LIMIT 10`,
      )
      .all(row.id) as any[];

    const activePk = row.active_pk_id ? getPkStateSnapshot(row.active_pk_id) : null;

    res.json({
      room: hydrateLiveRoom(row),
      comments: comments.reverse().map((c) => ({
        id: c.id,
        roomId: c.room_id,
        content: c.content,
        isPinned: Boolean(c.is_pinned),
        createdAt: c.created_at,
        user: mapUserSummary({
          id: c.user_id,
          username: c.username,
          display_name: c.display_name,
          avatar_url: c.avatar_url,
          verified: c.verified,
          role: c.role,
        }),
      })),
      giftLeaderboard: giftLeaderboard.map((g) => ({
        user: mapUserSummary(g),
        totalCoins: Number(g.total_coins),
      })),
      activePk,
    });
  } catch (err) {
    next(err);
  }
});

// Send live comment
liveRouter.post('/:roomId/comments', requireAuth, (req, res, next) => {
  try {
    const content = z.string().trim().min(1).max(300).parse(req.body?.content);
    if (containsBannedWords(content)) throw new AppError(400, 'Bình luận chứa từ ngữ bị chặn');

    const db = getDb();
    const room = db.prepare('SELECT * FROM live_rooms WHERE id = ?').get(String(req.params.roomId)) as any;
    if (!room || room.status !== 'live') throw new AppError(400, 'Phòng LIVE đã kết thúc');

    const restricted = db
      .prepare("SELECT role FROM live_room_roles WHERE room_id = ? AND user_id = ? AND role IN ('muted', 'kicked', 'banned')")
      .get(room.id, req.user!.id) as { role: string } | undefined;
    if (restricted) throw new AppError(403, 'Bạn hiện không thể bình luận trong phòng LIVE này');

    if (room.follower_only_chat && room.host_id !== req.user!.id) {
      const follows = db
        .prepare('SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?')
        .get(req.user!.id, room.host_id);
      if (!follows) throw new AppError(403, 'Phòng LIVE đang bật chế độ chỉ người theo dõi mới được bình luận');
    }

    const id = uuid();
    db.prepare('INSERT INTO live_comments (id, room_id, user_id, content) VALUES (?, ?, ?, ?)').run(
      id,
      room.id,
      req.user!.id,
      content,
    );
    const user = db
      .prepare('SELECT id, username, display_name, avatar_url, verified, role FROM users WHERE id = ?')
      .get(req.user!.id) as any;

    const commentObj = {
      id,
      roomId: room.id,
      content,
      isPinned: false,
      createdAt: new Date().toISOString(),
      user: mapUserSummary(user),
    };
    emitToLiveRoom(room.id, 'live:comment', commentObj);
    res.status(201).json({ comment: commentObj });
  } catch (err) {
    next(err);
  }
});

// Host moderation controls (pin comment, mute/kick/ban/moderator/cohost, chat settings)
liveRouter.patch('/:roomId/settings', requireAuth, (req, res, next) => {
  try {
    const db = getDb();
    const room = db.prepare('SELECT host_id FROM live_rooms WHERE id = ?').get(String(req.params.roomId)) as
      | { host_id: string }
      | undefined;
    if (!room) throw new AppError(404, 'Không tìm thấy phòng LIVE');
    if (room.host_id !== req.user!.id) throw new AppError(403, 'Chỉ streamer mới có quyền cài đặt phòng');

    const input = z
      .object({
        followerOnlyChat: z.boolean().optional(),
        slowChatSeconds: z.number().int().min(0).max(60).optional(),
        pinnedCommentId: z.string().nullable().optional(),
      })
      .parse(req.body);

    if (input.followerOnlyChat !== undefined) {
      db.prepare('UPDATE live_rooms SET follower_only_chat = ? WHERE id = ?').run(
        input.followerOnlyChat ? 1 : 0,
        String(req.params.roomId),
      );
    }
    if (input.slowChatSeconds !== undefined) {
      db.prepare('UPDATE live_rooms SET slow_chat_seconds = ? WHERE id = ?').run(
        input.slowChatSeconds,
        String(req.params.roomId),
      );
    }
    if (input.pinnedCommentId !== undefined) {
      db.prepare('UPDATE live_comments SET is_pinned = 0 WHERE room_id = ?').run(String(req.params.roomId));
      if (input.pinnedCommentId) {
        db.prepare('UPDATE live_comments SET is_pinned = 1 WHERE id = ?').run(input.pinnedCommentId);
      }
      db.prepare('UPDATE live_rooms SET pinned_comment_id = ? WHERE id = ?').run(
        input.pinnedCommentId,
        String(req.params.roomId),
      );
      emitToLiveRoom(String(req.params.roomId), 'live:pin_comment', { commentId: input.pinnedCommentId });
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

liveRouter.post('/:roomId/moderate', requireAuth, (req, res, next) => {
  try {
    const input = z
      .object({
        targetUserId: z.string().min(1),
        role: z.enum(['moderator', 'cohost', 'muted', 'kicked', 'banned']),
        remove: z.boolean().optional(),
      })
      .parse(req.body);

    const db = getDb();
    const room = db.prepare('SELECT host_id FROM live_rooms WHERE id = ?').get(String(req.params.roomId)) as
      | { host_id: string }
      | undefined;
    if (!room) throw new AppError(404, 'Không tìm thấy phòng LIVE');
    const isMod = db
      .prepare("SELECT 1 FROM live_room_roles WHERE room_id = ? AND user_id = ? AND role = 'moderator'")
      .get(String(req.params.roomId), req.user!.id);
    if (room.host_id !== req.user!.id && !isMod && !['admin', 'super_admin'].includes(req.user!.role)) {
      throw new AppError(403, 'Bạn không có quyền quản lý người xem');
    }

    if (input.remove) {
      db.prepare('DELETE FROM live_room_roles WHERE room_id = ? AND user_id = ? AND role = ?').run(
        String(req.params.roomId),
        input.targetUserId,
        input.role,
      );
    } else {
      db.prepare('INSERT OR IGNORE INTO live_room_roles (room_id, user_id, role) VALUES (?, ?, ?)').run(
        String(req.params.roomId),
        input.targetUserId,
        input.role,
      );
    }
    emitToLiveRoom(String(req.params.roomId), 'live:moderation', input);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Viewer requests to join LIVE as Co-Host (TikTok Multi-Guest)
liveRouter.post('/:roomId/cohost/request', requireAuth, (req, res, next) => {
  try {
    const db = getDb();
    const roomId = String(req.params.roomId);
    const room = db.prepare("SELECT * FROM live_rooms WHERE id = ? AND status = 'live'").get(roomId) as any;
    if (!room) throw new AppError(404, 'Phòng LIVE không hoạt động');
    if (room.host_id === req.user!.id) throw new AppError(400, 'Bạn là chủ phòng LIVE');

    const me = db
      .prepare('SELECT id, username, display_name, avatar_url, verified, role, user_level FROM users WHERE id = ?')
      .get(req.user!.id) as any;
    const userSummary = mapUserSummary(me);

    emitToUser(room.host_id, 'live:cohost_request', { roomId, user: userSummary });
    res.json({ ok: true, message: 'Đã gửi yêu cầu lên sóng tới chủ phòng!' });
  } catch (err) {
    next(err);
  }
});

// Host invites a user/viewer up onto LIVE stage
liveRouter.post('/:roomId/cohost/invite', requireAuth, (req, res, next) => {
  try {
    const targetUserId = z.string().min(1).parse(req.body?.targetUserId);
    const db = getDb();
    const roomId = String(req.params.roomId);
    const room = db.prepare("SELECT * FROM live_rooms WHERE id = ? AND status = 'live'").get(roomId) as any;
    if (!room) throw new AppError(404, 'Phòng LIVE không hoạt động');
    if (room.host_id !== req.user!.id) throw new AppError(403, 'Chỉ chủ phòng mới có thể mời khách lên LIVE');

    const host = db
      .prepare('SELECT id, username, display_name, avatar_url, verified, role FROM users WHERE id = ?')
      .get(room.host_id) as any;

    emitToUser(targetUserId, 'live:cohost_invite', {
      roomId,
      roomTitle: room.title,
      host: mapUserSummary(host),
    });
    createNotification({
      userId: targetUserId,
      actorId: req.user!.id,
      type: 'live_cohost_invite',
      title: 'Lời mời lên sóng LIVE!',
      body: `${host.display_name} mời bạn tham gia lên sóng trực tiếp cùng trong phòng "${room.title}".`,
      linkUrl: `/live/${roomId}`,
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Host approves request OR Invited user accepts to join LIVE stage (up to 3 co-hosts = 4 total on stage)
liveRouter.post('/:roomId/cohost/accept', requireAuth, (req, res, next) => {
  try {
    const db = getDb();
    const roomId = String(req.params.roomId);
    const room = db.prepare("SELECT * FROM live_rooms WHERE id = ? AND status = 'live'").get(roomId) as any;
    if (!room) throw new AppError(404, 'Phòng LIVE không hoạt động');

    const guestUserId =
      room.host_id === req.user!.id ? z.string().min(1).parse(req.body?.targetUserId) : req.user!.id;

    const currentCount = (
      db.prepare("SELECT COUNT(*) as c FROM live_room_roles WHERE room_id = ? AND role = 'cohost'").get(roomId) as {
        c: number;
      }
    ).c;
    if (currentCount >= 3) {
      throw new AppError(409, 'Phòng LIVE đã đủ tối đa 4 người trên sân khấu (1 Host + 3 Khách mời)');
    }

    db.prepare("INSERT OR IGNORE INTO live_room_roles (room_id, user_id, role) VALUES (?, ?, 'cohost')").run(
      roomId,
      guestUserId,
    );

    const coHosts = (
      db
        .prepare(
          `SELECT u.id, u.username, u.display_name, u.avatar_url, u.verified, u.role
           FROM live_room_roles lr JOIN users u ON u.id = lr.user_id
           WHERE lr.room_id = ? AND lr.role = 'cohost'`,
        )
        .all(roomId) as any[]
    ).map((c) => mapUserSummary(c));

    emitToLiveRoom(roomId, 'live:cohosts_updated', { roomId, coHosts });
    res.json({ ok: true, coHosts });
  } catch (err) {
    next(err);
  }
});

// Leave stage or Host removes a Co-Host
liveRouter.delete('/:roomId/cohost/:userId', requireAuth, (req, res, next) => {
  try {
    const db = getDb();
    const roomId = String(req.params.roomId);
    const targetUserId = String(req.params.userId);
    const room = db.prepare('SELECT host_id FROM live_rooms WHERE id = ?').get(roomId) as { host_id: string } | undefined;
    if (!room) throw new AppError(404, 'Không tìm thấy phòng LIVE');
    if (room.host_id !== req.user!.id && req.user!.id !== targetUserId) {
      throw new AppError(403, 'Không có quyền mời khách xuống ghế');
    }

    db.prepare("DELETE FROM live_room_roles WHERE room_id = ? AND user_id = ? AND role = 'cohost'").run(
      roomId,
      targetUserId,
    );

    const coHosts = (
      db
        .prepare(
          `SELECT u.id, u.username, u.display_name, u.avatar_url, u.verified, u.role
           FROM live_room_roles lr JOIN users u ON u.id = lr.user_id
           WHERE lr.room_id = ? AND lr.role = 'cohost'`,
        )
        .all(roomId) as any[]
    ).map((c) => mapUserSummary(c));

    emitToLiveRoom(roomId, 'live:cohosts_updated', { roomId, coHosts });
    res.json({ ok: true, coHosts });
  } catch (err) {
    next(err);
  }
});

// End Live Room
liveRouter.post('/:roomId/end', requireAuth, (req, res, next) => {
  try {
    const db = getDb();
    const room = db.prepare('SELECT * FROM live_rooms WHERE id = ?').get(String(req.params.roomId)) as any;
    if (!room) throw new AppError(404, 'Không tìm thấy phòng LIVE');
    if (room.host_id !== req.user!.id && !['moderator', 'admin', 'super_admin'].includes(req.user!.role)) {
      throw new AppError(403, 'Bạn không có quyền kết thúc phòng LIVE này');
    }

    if (room.active_pk_id) {
      finishPkBattle(room.active_pk_id, 'DISCONNECTED');
    }

    db.prepare("UPDATE live_rooms SET status = 'ended', ended_at = datetime('now'), active_pk_id = NULL WHERE id = ?").run(
      room.id,
    );
    const updated = db.prepare('SELECT * FROM live_rooms WHERE id = ?').get(room.id);
    const hydrated = hydrateLiveRoom(updated);
    emitToLiveRoom(room.id, 'live:ended', { roomId: room.id, stats: hydrated });
    broadcastGlobal('live:rooms_updated', { action: 'ended', roomId: room.id });
    res.json({ room: hydrated });
  } catch (err) {
    next(err);
  }
});
