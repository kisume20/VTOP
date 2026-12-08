import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuid } from 'uuid';
import { getDb } from '../../db/index.js';
import { optionalAuth, requireAuth } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { PK_MODES } from '@vtop/shared';
import {
  broadcastPkState,
  finishPkBattle,
  getPkStateSnapshot,
  schedulePkInviteExpiry,
  startPkLifecycle,
} from '../../realtime/pkEngine.js';
import { emitToUser } from '../../realtime/hub.js';
import { createNotification } from '../../utils/audit.js';

export const pkRouter = Router();

// Start an In-Room Multi-Guest PK (Host vs Co-Host inside the SAME LIVE room, TikTok Multi-Guest PK!)
pkRouter.post('/in-room', requireAuth, (req, res, next) => {
  try {
    const input = z
      .object({
        roomId: z.string().min(1),
        opponentUserId: z.string().min(1),
        mode: z.enum(PK_MODES).default('team'),
        durationSec: z.number().int().min(30).max(600).default(180),
      })
      .parse(req.body);

    const db = getDb();
    const room = db.prepare("SELECT * FROM live_rooms WHERE id = ? AND status = 'live'").get(input.roomId) as any;
    if (!room) throw new AppError(404, 'Phòng LIVE không hoạt động');
    if (room.host_id !== req.user!.id) throw new AppError(403, 'Chỉ chủ phòng LIVE mới có thể mở PK trong phòng');
    if (room.active_pk_id) throw new AppError(409, 'Phòng đang có trận PK diễn ra');

    const isCoHost = db
      .prepare("SELECT 1 FROM live_room_roles WHERE room_id = ? AND user_id = ? AND role = 'cohost'")
      .get(room.id, input.opponentUserId);
    if (!isCoHost) throw new AppError(400, 'Đối thủ phải đang ở trên ghế khách mời (Co-host) của phòng LIVE');

    const pkId = uuid();
    db.prepare(`
      INSERT INTO pk_battles (id, mode, state, room_a_id, host_a_id, room_b_id, host_b_id, duration_sec)
      VALUES (?, ?, 'ACCEPTED', ?, ?, ?, ?, ?)
    `).run(pkId, input.mode, room.id, room.host_id, room.id, input.opponentUserId, input.durationSec);

    const snap = startPkLifecycle(pkId);
    res.status(201).json({ pk: snap });
  } catch (err) {
    next(err);
  }
});

// Invite another live streamer to PK Battle (or matchmaking)
pkRouter.post('/invite', requireAuth, (req, res, next) => {
  try {
    const input = z
      .object({
        roomAId: z.string().min(1),
        roomBId: z.string().optional(),
        mode: z.enum(PK_MODES).default('1v1'),
        durationSec: z.number().int().min(30).max(600).default(180),
      })
      .parse(req.body);

    const db = getDb();
    const roomA = db
      .prepare("SELECT * FROM live_rooms WHERE id = ? AND status = 'live'")
      .get(input.roomAId) as any;
    if (!roomA) throw new AppError(404, 'Phòng LIVE của bạn không hoạt động');
    if (roomA.host_id !== req.user!.id) throw new AppError(403, 'Chỉ chủ phòng LIVE mới có thể mời PK');
    if (roomA.active_pk_id) throw new AppError(409, 'Phòng của bạn đang trong trận PK khác');

    let roomB: any;
    if (input.roomBId) {
      roomB = db
        .prepare("SELECT * FROM live_rooms WHERE id = ? AND status = 'live' AND id != ?")
        .get(input.roomBId, roomA.id);
    } else {
      // Matchmaking: find another active live room without an active PK
      roomB = db
        .prepare("SELECT * FROM live_rooms WHERE status = 'live' AND id != ? AND active_pk_id IS NULL ORDER BY viewer_count DESC LIMIT 1")
        .get(roomA.id);
    }

    if (!roomB) throw new AppError(404, 'Hiện chưa tìm thấy streamer khác đang LIVE để ghép PK');
    if (roomB.active_pk_id) throw new AppError(409, 'Đối thủ đang trong một trận PK khác');

    const pkId = uuid();
    db.prepare(`
      INSERT INTO pk_battles (id, mode, state, room_a_id, host_a_id, room_b_id, host_b_id, duration_sec)
      VALUES (?, ?, 'INVITING', ?, ?, ?, ?, ?)
    `).run(pkId, input.mode, roomA.id, roomA.host_id, roomB.id, roomB.host_id, input.durationSec);

    schedulePkInviteExpiry(pkId);
    const snap = broadcastPkState(pkId)!;

    emitToUser(roomB.host_id, 'pk:invite', snap);
    createNotification({
      userId: roomB.host_id,
      actorId: req.user!.id,
      type: 'pk_invite',
      title: 'Lời mời đấu PK LIVE!',
      body: `${snap.teamA.host.displayName} mời bạn đấu PK (${input.mode}, ${input.durationSec}s).`,
      linkUrl: `/live/${roomB.id}`,
    });

    res.status(201).json({ pk: snap });
  } catch (err) {
    next(err);
  }
});

// Accept PK invitation
pkRouter.post('/:pkId/accept', requireAuth, (req, res, next) => {
  try {
    const db = getDb();
    const pk = db.prepare('SELECT * FROM pk_battles WHERE id = ?').get(String(req.params.pkId)) as any;
    if (!pk) throw new AppError(404, 'Không tìm thấy trận PK');
    if (pk.host_b_id !== req.user!.id) throw new AppError(403, 'Chỉ người được mời mới có thể chấp nhận PK');
    if (pk.state !== 'INVITING') throw new AppError(409, `Trận PK đang ở trạng thái ${pk.state}`);

    db.prepare("UPDATE pk_battles SET state = 'ACCEPTED', updated_at = datetime('now') WHERE id = ?").run(pk.id);
    const snap = startPkLifecycle(pk.id);
    res.json({ pk: snap });
  } catch (err) {
    next(err);
  }
});

// Reject / Cancel PK
pkRouter.post('/:pkId/cancel', requireAuth, (req, res, next) => {
  try {
    const db = getDb();
    const pk = db.prepare('SELECT * FROM pk_battles WHERE id = ?').get(String(req.params.pkId)) as any;
    if (!pk) throw new AppError(404, 'Không tìm thấy trận PK');
    if (pk.host_a_id !== req.user!.id && pk.host_b_id !== req.user!.id && !['admin', 'super_admin'].includes(req.user!.role)) {
      throw new AppError(403, 'Không có quyền hủy trận PK');
    }
    const snap = finishPkBattle(pk.id, 'CANCELLED');
    res.json({ pk: snap });
  } catch (err) {
    next(err);
  }
});

// Force complete PK (for streamer ending early or test verification)
pkRouter.post('/:pkId/finish', requireAuth, (req, res, next) => {
  try {
    const db = getDb();
    const pk = db.prepare('SELECT * FROM pk_battles WHERE id = ?').get(String(req.params.pkId)) as any;
    if (!pk) throw new AppError(404, 'Không tìm thấy trận PK');
    if (pk.host_a_id !== req.user!.id && pk.host_b_id !== req.user!.id && !['admin', 'super_admin'].includes(req.user!.role)) {
      throw new AppError(403, 'Không có quyền kết thúc trận PK');
    }
    const snap = finishPkBattle(pk.id);
    res.json({ pk: snap });
  } catch (err) {
    next(err);
  }
});

// Rematch from a completed PK
pkRouter.post('/:pkId/rematch', requireAuth, (req, res, next) => {
  try {
    const db = getDb();
    const oldPk = db.prepare('SELECT * FROM pk_battles WHERE id = ?').get(String(req.params.pkId)) as any;
    if (!oldPk) throw new AppError(404, 'Không tìm thấy trận PK trước đó');
    if (oldPk.host_a_id !== req.user!.id && oldPk.host_b_id !== req.user!.id) {
      throw new AppError(403, 'Chỉ streamer tham gia mới có thể mời tái đấu');
    }
    const newId = uuid();
    db.prepare(`
      INSERT INTO pk_battles (id, mode, state, room_a_id, host_a_id, room_b_id, host_b_id, duration_sec)
      VALUES (?, ?, 'INVITING', ?, ?, ?, ?, ?)
    `).run(newId, oldPk.mode, oldPk.room_a_id, oldPk.host_a_id, oldPk.room_b_id, oldPk.host_b_id, oldPk.duration_sec);
    schedulePkInviteExpiry(newId);
    const snap = broadcastPkState(newId);
    const opponentId = req.user!.id === oldPk.host_a_id ? oldPk.host_b_id : oldPk.host_a_id;
    emitToUser(opponentId, 'pk:invite', snap);
    res.status(201).json({ pk: snap });
  } catch (err) {
    next(err);
  }
});

// Get PK snapshot, active list, and history
pkRouter.get('/history', optionalAuth, (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT id FROM pk_battles ORDER BY created_at DESC LIMIT 30')
    .all() as Array<{ id: string }>;
  res.json({ battles: rows.map((r) => getPkStateSnapshot(r.id)).filter(Boolean) });
});

pkRouter.get('/:pkId', optionalAuth, (req, res, next) => {
  try {
    const snap = getPkStateSnapshot(String(req.params.pkId));
    if (!snap) throw new AppError(404, 'Không tìm thấy trận PK');
    res.json({ pk: snap });
  } catch (err) {
    next(err);
  }
});
