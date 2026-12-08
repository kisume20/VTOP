import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuid } from 'uuid';
import { getDb } from '../../db/index.js';
import { requireAuth, requireRole, ROLE_WEIGHT } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { createNotification, writeAuditLog } from '../../utils/audit.js';
import { emitToLiveRoom, emitToUser } from '../../realtime/hub.js';
import { finishPkBattle } from '../../realtime/pkEngine.js';
import { USER_ROLES } from '@vtop/shared';

export const adminRouter = Router();

adminRouter.use(requireAuth, requireRole('moderator'));

// Dashboard overview & server metrics
adminRouter.get('/dashboard', (_req, res) => {
  const db = getDb();
  const stats = {
    totalUsers: (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c,
    activeLiveRooms: (db.prepare("SELECT COUNT(*) as c FROM live_rooms WHERE status = 'live'").get() as { c: number }).c,
    activePkBattles: (db.prepare("SELECT COUNT(*) as c FROM pk_battles WHERE state = 'RUNNING'").get() as { c: number }).c,
    totalPosts: (db.prepare('SELECT COUNT(*) as c FROM posts WHERE is_deleted = 0').get() as { c: number }).c,
    totalReels: (db.prepare('SELECT COUNT(*) as c FROM reels WHERE is_deleted = 0').get() as { c: number }).c,
    openReports: (db.prepare("SELECT COUNT(*) as c FROM reports WHERE status = 'open'").get() as { c: number }).c,
    totalGiftVolumeCoins: (db.prepare('SELECT COALESCE(SUM(total_coins), 0) as s FROM gift_transactions').get() as { s: number }).s,
    totalTopupVnd: (
      db.prepare("SELECT COALESCE(SUM(amount_vnd), 0) as s FROM payment_orders WHERE status = 'completed'").get() as { s: number }
    ).s,
    serverMemoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
    uptimeSeconds: Math.round(process.uptime()),
  };
  res.json({ stats });
});

// Users management
adminRouter.get('/users', (req, res) => {
  const db = getDb();
  const q = String(req.query.q || '').trim().toLowerCase();
  const rows = q
    ? db
        .prepare(
          `SELECT id, username, email, display_name, role, verified, status, coin_balance, created_at
           FROM users WHERE LOWER(username) LIKE ? OR LOWER(email) LIKE ? OR display_name_norm LIKE ?
           ORDER BY created_at DESC LIMIT 100`,
        )
        .all(`%${q}%`, `%${q}%`, `%${q}%`)
    : db
        .prepare(
          `SELECT id, username, email, display_name, role, verified, status, coin_balance, created_at
           FROM users ORDER BY created_at DESC LIMIT 100`,
        )
        .all();
  res.json({ users: rows });
});

adminRouter.patch('/users/:userId', requireRole('admin'), (req, res, next) => {
  try {
    const input = z
      .object({
        role: z.enum(USER_ROLES).optional(),
        verified: z.boolean().optional(),
        status: z.enum(['active', 'suspended', 'banned']).optional(),
        suspendedHours: z.number().int().min(1).max(720).optional(),
      })
      .parse(req.body);

    const db = getDb();
    const targetId = String(req.params.userId);
    const target = db.prepare('SELECT id, role FROM users WHERE id = ?').get(targetId) as
      | { id: string; role: keyof typeof ROLE_WEIGHT }
      | undefined;
    if (!target) throw new AppError(404, 'Không tìm thấy người dùng');

    const actorWeight = ROLE_WEIGHT[req.user!.role];
    const targetWeight = ROLE_WEIGHT[target.role] ?? 1;

    // Prevent privilege escalation or tampering with equal/higher-privileged accounts
    if (targetId !== req.user!.id && targetWeight >= actorWeight && req.user!.role !== 'super_admin') {
      throw new AppError(403, 'Bạn không thể chỉnh sửa tài khoản có quyền ngang hoặc cao hơn mình');
    }
    if (input.status !== undefined && input.status !== 'active' && targetId === req.user!.id) {
      throw new AppError(400, 'Không thể tự khóa tài khoản của chính mình');
    }
    if (input.role !== undefined) {
      const requestedWeight = ROLE_WEIGHT[input.role];
      if (requestedWeight > actorWeight) {
        throw new AppError(403, 'Không thể cấp quyền cao hơn quyền hiện tại của bạn');
      }
      if ((input.role === 'admin' || input.role === 'super_admin') && req.user!.role !== 'super_admin') {
        throw new AppError(403, 'Chỉ Super Admin mới có quyền cấp vai trò Admin hoặc Super Admin');
      }
      db.prepare('UPDATE users SET role = ? WHERE id = ?').run(input.role, targetId);
    }
    if (input.verified !== undefined) {
      db.prepare('UPDATE users SET verified = ? WHERE id = ?').run(input.verified ? 1 : 0, String(req.params.userId));
    }
    if (input.status !== undefined) {
      const suspendedUntil =
        input.status === 'suspended'
          ? new Date(Date.now() + (input.suspendedHours || 24) * 3600_000).toISOString()
          : null;
      db.prepare('UPDATE users SET status = ?, suspended_until = ? WHERE id = ?').run(
        input.status,
        suspendedUntil,
        String(req.params.userId),
      );
      if (input.status !== 'active') {
        db.prepare('UPDATE user_sessions SET is_revoked = 1 WHERE user_id = ?').run(String(req.params.userId));
      }
    }

    writeAuditLog({
      actorId: req.user!.id,
      action: 'admin.user_updated',
      targetType: 'user',
      targetId: String(req.params.userId),
      metadata: input,
      ipAddress: req.ip,
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Reports & Moderation Queue
adminRouter.get('/reports', (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT r.*, u.display_name as reporter_name
       FROM reports r JOIN users u ON u.id = r.reporter_id
       ORDER BY CASE r.status WHEN 'open' THEN 0 ELSE 1 END, r.created_at DESC
       LIMIT 100`,
    )
    .all();
  res.json({ reports: rows });
});

adminRouter.patch('/reports/:reportId', (req, res, next) => {
  try {
    const input = z
      .object({
        status: z.enum(['reviewing', 'resolved', 'dismissed']),
        actionTaken: z.string().max(300).optional(),
      })
      .parse(req.body);
    const db = getDb();
    db.prepare(
      "UPDATE reports SET status = ?, action_taken = ?, reviewed_by = ?, resolved_at = datetime('now') WHERE id = ?",
    ).run(input.status, input.actionTaken || null, req.user!.id, String(req.params.reportId));

    writeAuditLog({
      actorId: req.user!.id,
      action: 'admin.report_reviewed',
      targetType: 'report',
      targetId: String(req.params.reportId),
      metadata: input,
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Emergency Livestream Termination
adminRouter.post('/live/:roomId/terminate', (req, res, next) => {
  try {
    const reason = String(req.body?.reason || 'Vi phạm tiêu chuẩn cộng đồng');
    const db = getDb();
    const room = db.prepare('SELECT * FROM live_rooms WHERE id = ?').get(String(req.params.roomId)) as any;
    if (!room) throw new AppError(404, 'Không tìm thấy phòng LIVE');

    if (room.active_pk_id) {
      finishPkBattle(room.active_pk_id, 'CANCELLED');
    }
    db.prepare("UPDATE live_rooms SET status = 'terminated', ended_at = datetime('now'), active_pk_id = NULL WHERE id = ?").run(
      room.id,
    );
    emitToLiveRoom(room.id, 'live:ended', { roomId: room.id, terminated: true, reason });
    createNotification({
      userId: room.host_id,
      type: 'security',
      title: 'Phòng LIVE đã bị dừng khẩn cấp',
      body: `Lý do: ${reason}`,
      linkUrl: '/creator',
    });
    writeAuditLog({
      actorId: req.user!.id,
      action: 'admin.live_terminated',
      targetType: 'live_room',
      targetId: room.id,
      metadata: { reason },
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Feature flags, system config, ledger & audit log
adminRouter.get('/flags', (_req, res) => {
  const db = getDb();
  res.json({ flags: db.prepare('SELECT * FROM feature_flags ORDER BY key ASC').all() });
});

adminRouter.patch('/flags/:key', requireRole('admin'), (req, res, next) => {
  try {
    const enabled = z.boolean().parse(req.body?.enabled);
    const db = getDb();
    db.prepare("UPDATE feature_flags SET enabled = ?, updated_at = datetime('now') WHERE key = ?").run(
      enabled ? 1 : 0,
      String(req.params.key),
    );
    writeAuditLog({
      actorId: req.user!.id,
      action: 'admin.feature_flag_updated',
      targetType: 'feature_flag',
      targetId: String(req.params.key),
      metadata: { enabled },
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/ledger', requireRole('admin'), (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT wl.*, u.username, u.display_name
       FROM wallet_ledger wl JOIN users u ON u.id = wl.user_id
       ORDER BY wl.created_at DESC LIMIT 100`,
    )
    .all();
  res.json({ ledger: rows });
});

adminRouter.get('/audit-logs', requireRole('admin'), (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT al.*, u.username as actor_username
       FROM audit_logs al LEFT JOIN users u ON u.id = al.actor_id
       ORDER BY al.created_at DESC LIMIT 100`,
    )
    .all();
  res.json({ logs: rows });
});

// Broadcast system notification
adminRouter.post('/system-notification', requireRole('admin'), (req, res, next) => {
  try {
    const input = z.object({ title: z.string().min(2).max(120), body: z.string().min(2).max(500) }).parse(req.body);
    const db = getDb();
    const users = db.prepare("SELECT id FROM users WHERE status = 'active' LIMIT 500").all() as Array<{ id: string }>;
    for (const u of users) {
      const nid = createNotification({ userId: u.id, type: 'system', title: input.title, body: input.body });
      if (nid) emitToUser(u.id, 'notification:new', { id: nid });
    }
    writeAuditLog({ actorId: req.user!.id, action: 'admin.system_notification', metadata: input });
    res.json({ ok: true, sentCount: users.length });
  } catch (err) {
    next(err);
  }
});

// Add banned word
adminRouter.post('/banned-words', requireRole('admin'), (req, res, next) => {
  try {
    const word = z.string().trim().min(2).max(80).parse(req.body?.word);
    const db = getDb();
    db.prepare('INSERT OR IGNORE INTO banned_words (id, word) VALUES (?, ?)').run(uuid(), word);
    res.status(201).json({ ok: true, word });
  } catch (err) {
    next(err);
  }
});
