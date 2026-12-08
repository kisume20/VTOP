import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuid } from 'uuid';
import { getDb } from '../../db/index.js';
import { requireAuth } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { config } from '../../config.js';
import { mapUserSummary } from '../../utils/userMapper.js';
import { writeAuditLog } from '../../utils/audit.js';

export const creatorRouter = Router();

creatorRouter.get('/dashboard', requireAuth, (req, res) => {
  const db = getDb();
  const me = req.user!.id;

  const user = db
    .prepare('SELECT creator_level, user_level, creator_earnings_coins, verified FROM users WHERE id = ?')
    .get(me) as any;

  const followerCount = (db.prepare('SELECT COUNT(*) as c FROM follows WHERE following_id = ?').get(me) as { c: number }).c;
  const reelStats = db
    .prepare(
      `SELECT COUNT(*) as count, COALESCE(SUM(views_count), 0) as views, COALESCE(SUM(shares_count), 0) as shares
       FROM reels WHERE author_id = ? AND is_deleted = 0`,
    )
    .get(me) as { count: number; views: number; shares: number };

  const liveStats = db
    .prepare(
      `SELECT COUNT(*) as count, COALESCE(SUM(peak_viewer_count), 0) as peak_sum,
              COALESCE(SUM(total_hearts), 0) as hearts, COALESCE(SUM(total_gift_coins), 0) as gift_coins
       FROM live_rooms WHERE host_id = ?`,
    )
    .get(me) as { count: number; peak_sum: number; hearts: number; gift_coins: number };

  const pkStats = db
    .prepare(
      `SELECT COUNT(*) as total,
              SUM(CASE WHEN (host_a_id = ? AND winner_team = 'A') OR (host_b_id = ? AND winner_team = 'B') THEN 1 ELSE 0 END) as wins
       FROM pk_battles WHERE (host_a_id = ? OR host_b_id = ?) AND state = 'COMPLETED'`,
    )
    .get(me, me, me, me) as { total: number; wins: number | null };

  const topSupporters = db
    .prepare(
      `SELECT u.id, u.username, u.display_name, u.avatar_url, u.verified, u.role, SUM(gt.total_coins) as total_coins
       FROM gift_transactions gt JOIN users u ON u.id = gt.sender_id
       WHERE gt.recipient_id = ? AND u.show_supporter_rank = 1
       GROUP BY gt.sender_id
       ORDER BY total_coins DESC
       LIMIT 10`,
    )
    .all(me) as any[];

  const schedules = db
    .prepare("SELECT * FROM live_schedules WHERE creator_id = ? AND scheduled_at >= datetime('now') ORDER BY scheduled_at ASC")
    .all(me);

  const payouts = db
    .prepare('SELECT * FROM payout_requests WHERE creator_id = ? ORDER BY created_at DESC LIMIT 20')
    .all(me);

  const flag = db.prepare("SELECT enabled FROM feature_flags WHERE key = 'real_payouts'").get() as
    | { enabled: number }
    | undefined;
  const payoutsEnabled = Boolean(config.enableRealPayouts && flag?.enabled);

  res.json({
    overview: {
      creatorLevel: Number(user.creator_level || 1),
      userLevel: Number(user.user_level || 1),
      verified: Boolean(user.verified),
      followerCount,
      totalReelViews: Number(reelStats.views || 0),
      totalReels: Number(reelStats.count || 0),
      totalLiveSessions: Number(liveStats.count || 0),
      totalLiveHearts: Number(liveStats.hearts || 0),
      totalGiftCoinsReceived: Number(liveStats.gift_coins || 0),
      creatorEarningsCoins: Number(user.creator_earnings_coins || 0),
      pkTotal: Number(pkStats.total || 0),
      pkWins: Number(pkStats.wins || 0),
    },
    topSupporters: topSupporters.map((s) => ({ user: mapUserSummary(s), totalCoins: Number(s.total_coins) })),
    schedules,
    payouts,
    payoutsEnabled,
  });
});

creatorRouter.post('/schedules', requireAuth, (req, res, next) => {
  try {
    const input = z
      .object({
        title: z.string().trim().min(2).max(120),
        category: z.string().trim().max(40).default('Trò chuyện'),
        scheduledAt: z.string().min(4),
      })
      .parse(req.body);

    const db = getDb();
    const id = uuid();
    db.prepare('INSERT INTO live_schedules (id, creator_id, title, category, scheduled_at) VALUES (?, ?, ?, ?, ?)').run(
      id,
      req.user!.id,
      input.title,
      input.category,
      input.scheduledAt,
    );
    res.status(201).json({ id, ...input });
  } catch (err) {
    next(err);
  }
});

creatorRouter.post('/payouts', requireAuth, (req, res, next) => {
  try {
    const db = getDb();
    const flag = db.prepare("SELECT enabled FROM feature_flags WHERE key = 'real_payouts'").get() as
      | { enabled: number }
      | undefined;
    if (!config.enableRealPayouts || !flag?.enabled) {
      throw new AppError(403, 'Tính năng rút tiền thật chưa được kích hoạt khi chưa hoàn tất KYC và điều kiện pháp lý');
    }
    const amountCoins = z.number().int().min(1000).parse(req.body?.amountCoins);
    const u = db.prepare('SELECT creator_earnings_coins FROM users WHERE id = ?').get(req.user!.id) as {
      creator_earnings_coins: number;
    };
    if (u.creator_earnings_coins < amountCoins) {
      throw new AppError(400, 'Số dư thu nhập khả dụng không đủ');
    }
    const id = uuid();
    db.prepare('INSERT INTO payout_requests (id, creator_id, amount_coins, kyc_verified) VALUES (?, ?, ?, 0)').run(
      id,
      req.user!.id,
      amountCoins,
    );
    writeAuditLog({ actorId: req.user!.id, action: 'creator.payout_requested', targetType: 'payout', targetId: id });
    res.status(201).json({ id, status: 'pending_review' });
  } catch (err) {
    next(err);
  }
});
