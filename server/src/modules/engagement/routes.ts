import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuid } from 'uuid';
import { getDb, withTransaction } from '../../db/index.js';
import { optionalAuth, requireAuth } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { mapUserSummary } from '../../utils/userMapper.js';
import { broadcastGlobal, emitToLiveRoom, emitToUser, getSocketServer } from '../../realtime/hub.js';
import { createNotification } from '../../utils/audit.js';

export const engagementRouter = Router();

function todayDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function yesterdayDateKey(): string {
  return new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
}

const STREAK_REWARDS = [
  { day: 1, coins: 20, beans: 15, label: 'Ngày 1' },
  { day: 2, coins: 30, beans: 20, label: 'Ngày 2' },
  { day: 3, coins: 50, beans: 30, label: 'Ngày 3' },
  { day: 4, coins: 60, beans: 40, label: 'Ngày 4' },
  { day: 5, coins: 80, beans: 50, label: 'Ngày 5' },
  { day: 6, coins: 100, beans: 60, label: 'Ngày 6' },
  { day: 7, coins: 200, beans: 120, label: 'Ngày 7 👑' },
];

// =========================================================
// 1. GHI CHÚ 24H (NOTES — Instagram / Messenger style)
// =========================================================
engagementRouter.get('/notes', optionalAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT n.*, u.username, u.display_name, u.avatar_url, u.verified, u.role, u.user_level, u.creator_level, u.crown_level, u.crown_enabled
       FROM user_notes n
       JOIN users u ON u.id = n.user_id
       WHERE n.expires_at > datetime('now')
       ORDER BY n.updated_at DESC
       LIMIT 30`,
    )
    .all() as any[];

  const notes = rows.map((r) => ({
    userId: r.user_id,
    content: r.content,
    emoji: r.emoji,
    music: r.music || null,
    expiresAt: r.expires_at,
    updatedAt: r.updated_at,
    user: mapUserSummary({
      id: r.user_id,
      username: r.username,
      display_name: r.display_name,
      avatar_url: r.avatar_url,
      verified: r.verified,
      role: r.role,
      user_level: r.user_level,
      creator_level: r.creator_level,
      crown_level: r.crown_level,
      crown_enabled: r.crown_enabled,
    }),
  }));

  res.json({ notes });
});

engagementRouter.put('/notes', requireAuth, (req, res, next) => {
  try {
    const input = z
      .object({
        content: z.string().trim().min(1, 'Ghi chú không được để trống').max(60, 'Tối đa 60 ký tự'),
        emoji: z.string().trim().min(1).max(8).default('💬'),
        music: z.string().trim().max(60).nullable().optional(),
      })
      .parse(req.body);

    const db = getDb();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    db.prepare(
      `INSERT INTO user_notes (user_id, content, emoji, music, expires_at, updated_at)
       VALUES (?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET
         content = excluded.content,
         emoji = excluded.emoji,
         music = excluded.music,
         expires_at = excluded.expires_at,
         updated_at = datetime('now')`,
    ).run(req.user!.id, input.content, input.emoji, input.music || null, expiresAt);

    broadcastGlobal('notes:updated', { userId: req.user!.id });
    res.json({ ok: true, content: input.content, emoji: input.emoji, music: input.music || null, expiresAt });
  } catch (err) {
    next(err);
  }
});

engagementRouter.delete('/notes', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM user_notes WHERE user_id = ?').run(req.user!.id);
  broadcastGlobal('notes:updated', { userId: req.user!.id });
  res.json({ ok: true });
});

// =========================================================
// 2. ĐIỂM DANH 7 NGÀY & NHIỆM VỤ NGÀY (STREAK & QUESTS)
// =========================================================
function getDailyQuestDefinitions(db: ReturnType<typeof getDb>, userId: string, today: string) {
  const startOfDay = `${today} 00:00:00`;

  const postsToday = (
    db
      .prepare('SELECT COUNT(*) as c FROM posts WHERE author_id = ? AND is_deleted = 0 AND created_at >= ?')
      .get(userId, startOfDay) as { c: number }
  ).c;
  const reactionsToday = (
    db
      .prepare('SELECT COUNT(*) as c FROM post_reactions WHERE user_id = ? AND created_at >= ?')
      .get(userId, startOfDay) as { c: number }
  ).c;
  const commentsToday = (
    db
      .prepare('SELECT COUNT(*) as c FROM comments WHERE author_id = ? AND is_deleted = 0 AND created_at >= ?')
      .get(userId, startOfDay) as { c: number }
  ).c;
  const noteToday = (
    db
      .prepare("SELECT COUNT(*) as c FROM user_notes WHERE user_id = ? AND expires_at > datetime('now')")
      .get(userId) as { c: number }
  ).c;

  const claimedRows = db
    .prepare('SELECT quest_key FROM daily_quest_claims WHERE user_id = ? AND claim_date = ?')
    .all(userId, today) as Array<{ quest_key: string }>;
  const claimedSet = new Set(claimedRows.map((r) => r.quest_key));

  return [
    {
      key: 'post_1',
      title: 'Đăng 1 bài viết lên Bảng tin',
      emoji: '✍️',
      progress: Math.min(1, postsToday),
      target: 1,
      rewardCoins: 30,
      claimed: claimedSet.has('post_1'),
    },
    {
      key: 'react_3',
      title: 'Thả cảm xúc 3 bài viết bất kỳ',
      emoji: '❤️',
      progress: Math.min(3, reactionsToday),
      target: 3,
      rewardCoins: 25,
      claimed: claimedSet.has('react_3'),
    },
    {
      key: 'comment_2',
      title: 'Bình luận tương tác 2 lần',
      emoji: '💬',
      progress: Math.min(2, commentsToday),
      target: 2,
      rewardCoins: 25,
      claimed: claimedSet.has('comment_2'),
    },
    {
      key: 'note_1',
      title: 'Cập nhật Ghi chú 24h của bạn',
      emoji: '📝',
      progress: Math.min(1, noteToday),
      target: 1,
      rewardCoins: 20,
      claimed: claimedSet.has('note_1'),
    },
  ];
}

engagementRouter.get('/daily', requireAuth, (req, res) => {
  const db = getDb();
  const me = req.user!.id;
  const today = todayDateKey();
  const yesterday = yesterdayDateKey();

  const row = db.prepare('SELECT * FROM daily_checkins WHERE user_id = ?').get(me) as
    | { streak: number; last_checkin_date: string | null; total_beans: number; total_checkins: number }
    | undefined;

  const checkedInToday = row?.last_checkin_date === today;
  const effectiveStreak =
    row && (row.last_checkin_date === today || row.last_checkin_date === yesterday) ? row.streak : 0;

  const quests = getDailyQuestDefinitions(db, me, today);

  res.json({
    checkedInToday,
    streak: effectiveStreak,
    totalBeans: row?.total_beans ?? 120,
    totalCheckins: row?.total_checkins ?? 0,
    schedule: STREAK_REWARDS,
    quests,
  });
});

engagementRouter.post('/checkin', requireAuth, (req, res, next) => {
  try {
    const me = req.user!.id;
    const today = todayDateKey();
    const yesterday = yesterdayDateKey();

    const result = withTransaction((db) => {
      const row = db.prepare('SELECT * FROM daily_checkins WHERE user_id = ?').get(me) as
        | { streak: number; last_checkin_date: string | null; total_beans: number; total_checkins: number }
        | undefined;

      if (row?.last_checkin_date === today) {
        throw new AppError(400, 'Bạn đã điểm danh hôm nay rồi!');
      }

      const nextStreak =
        row && row.last_checkin_date === yesterday ? (row.streak >= 7 ? 1 : row.streak + 1) : 1;
      const reward = STREAK_REWARDS[nextStreak - 1] || STREAK_REWARDS[0];
      const nextBeans = (row?.total_beans ?? 120) + reward.beans;
      const nextTotal = (row?.total_checkins ?? 0) + 1;

      db.prepare(
        `INSERT INTO daily_checkins (user_id, streak, last_checkin_date, total_beans, total_checkins, updated_at)
         VALUES (?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(user_id) DO UPDATE SET
           streak = excluded.streak,
           last_checkin_date = excluded.last_checkin_date,
           total_beans = excluded.total_beans,
           total_checkins = excluded.total_checkins,
           updated_at = datetime('now')`,
      ).run(me, nextStreak, today, nextBeans, nextTotal);

      const u = db.prepare('SELECT coin_balance FROM users WHERE id = ?').get(me) as { coin_balance: number };
      const nextBalance = u.coin_balance + reward.coins;
      db.prepare('UPDATE users SET coin_balance = ? WHERE id = ?').run(nextBalance, me);

      db.prepare(
        `INSERT INTO wallet_ledger (id, user_id, entry_type, amount_coins, balance_after, reference_type, reference_id, description)
         VALUES (?, ?, 'credit', ?, ?, 'daily_checkin', ?, ?)`,
      ).run(uuid(), me, reward.coins, nextBalance, `${today}-d${nextStreak}`, `Điểm danh chuỗi Ngày ${nextStreak}`);

      return {
        streak: nextStreak,
        rewardCoins: reward.coins,
        rewardBeans: reward.beans,
        totalBeans: nextBeans,
        coinBalance: nextBalance,
      };
    });

    emitToUser(me, 'wallet:balance_updated', { coinBalance: result.coinBalance });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

engagementRouter.post('/quests/:questKey/claim', requireAuth, (req, res, next) => {
  try {
    const me = req.user!.id;
    const questKey = String(req.params.questKey);
    const today = todayDateKey();

    const result = withTransaction((db) => {
      const quests = getDailyQuestDefinitions(db, me, today);
      const quest = quests.find((q) => q.key === questKey);
      if (!quest) throw new AppError(404, 'Không tìm thấy nhiệm vụ');
      if (quest.claimed) throw new AppError(400, 'Bạn đã nhận thưởng nhiệm vụ này hôm nay');
      if (quest.progress < quest.target) throw new AppError(400, 'Bạn chưa hoàn thành nhiệm vụ này');

      db.prepare(
        'INSERT INTO daily_quest_claims (id, user_id, quest_key, claim_date, reward_coins) VALUES (?, ?, ?, ?, ?)',
      ).run(uuid(), me, questKey, today, quest.rewardCoins);

      const u = db.prepare('SELECT coin_balance FROM users WHERE id = ?').get(me) as { coin_balance: number };
      const nextBalance = u.coin_balance + quest.rewardCoins;
      db.prepare('UPDATE users SET coin_balance = ? WHERE id = ?').run(nextBalance, me);

      db.prepare(
        `INSERT INTO wallet_ledger (id, user_id, entry_type, amount_coins, balance_after, reference_type, reference_id, description)
         VALUES (?, ?, 'credit', ?, ?, 'daily_quest', ?, ?)`,
      ).run(uuid(), me, quest.rewardCoins, nextBalance, `${today}-${questKey}`, `Thưởng nhiệm vụ: ${quest.title}`);

      return { ok: true, questKey, rewardCoins: quest.rewardCoins, coinBalance: nextBalance };
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});

// =========================================================
// 3. LÌ XÌ MƯA COIN (LUCKY RED ENVELOPE 🧧)
// =========================================================
engagementRouter.get('/envelopes', optionalAuth, (req, res) => {
  const db = getDb();
  const scopeType = req.query.scopeType === 'live' ? 'live' : 'feed';
  const scopeId = req.query.scopeId ? String(req.query.scopeId) : null;

  const rows = scopeId
    ? (db
        .prepare(
          `SELECT e.*, u.username, u.display_name, u.avatar_url, u.verified, u.role, u.crown_level, u.crown_enabled
           FROM red_envelopes e JOIN users u ON u.id = e.sender_id
           WHERE e.scope_type = ? AND e.scope_id = ? AND e.expires_at > datetime('now') AND e.remaining_slots > 0
           ORDER BY e.created_at DESC LIMIT 10`,
        )
        .all(scopeType, scopeId) as any[])
    : (db
        .prepare(
          `SELECT e.*, u.username, u.display_name, u.avatar_url, u.verified, u.role, u.crown_level, u.crown_enabled
           FROM red_envelopes e JOIN users u ON u.id = e.sender_id
           WHERE e.scope_type = ? AND e.expires_at > datetime('now') AND e.remaining_slots > 0
           ORDER BY e.created_at DESC LIMIT 10`,
        )
        .all(scopeType) as any[]);

  const envelopes = rows.map((r) => {
    const myClaim = req.user
      ? (db
          .prepare('SELECT amount_coins FROM red_envelope_claims WHERE envelope_id = ? AND user_id = ?')
          .get(r.id, req.user.id) as { amount_coins: number } | undefined)
      : undefined;

    return {
      id: r.id,
      scopeType: r.scope_type,
      scopeId: r.scope_id,
      totalCoins: r.total_coins,
      remainingCoins: r.remaining_coins,
      totalSlots: r.total_slots,
      remainingSlots: r.remaining_slots,
      message: r.message,
      expiresAt: r.expires_at,
      createdAt: r.created_at,
      claimedByMe: Boolean(myClaim),
      myClaimAmount: myClaim?.amount_coins ?? null,
      sender: mapUserSummary({
        id: r.sender_id,
        username: r.username,
        display_name: r.display_name,
        avatar_url: r.avatar_url,
        verified: r.verified,
        role: r.role,
        crown_level: r.crown_level,
        crown_enabled: r.crown_enabled,
      }),
    };
  });

  res.json({ envelopes });
});

engagementRouter.post('/envelopes', requireAuth, (req, res, next) => {
  try {
    const input = z
      .object({
        scopeType: z.enum(['feed', 'live']).default('feed'),
        scopeId: z.string().nullable().optional(),
        totalCoins: z.number().int().min(50, 'Tối thiểu 50 Coin').max(100000),
        totalSlots: z.number().int().min(2, 'Tối thiểu 2 phần').max(50),
        message: z.string().trim().max(80).default('Chúc mọi người may mắn phát tài! 🧧'),
      })
      .parse(req.body);

    if (input.totalCoins < input.totalSlots) {
      throw new AppError(400, 'Tổng số Coin phải lớn hơn hoặc bằng số lượng bao lì xì');
    }

    const me = req.user!.id;
    const id = uuid();
    const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

    const created = withTransaction((db) => {
      const u = db.prepare('SELECT coin_balance, username, display_name, avatar_url, verified, role, crown_level, crown_enabled FROM users WHERE id = ?').get(me) as any;
      if (!u || u.coin_balance < input.totalCoins) {
        throw new AppError(400, 'Số dư VTOP Coin không đủ để thả lì xì');
      }
      const nextBalance = u.coin_balance - input.totalCoins;
      db.prepare('UPDATE users SET coin_balance = ? WHERE id = ?').run(nextBalance, me);

      db.prepare(
        `INSERT INTO red_envelopes (id, sender_id, scope_type, scope_id, total_coins, remaining_coins, total_slots, remaining_slots, message, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        me,
        input.scopeType,
        input.scopeId || null,
        input.totalCoins,
        input.totalCoins,
        input.totalSlots,
        input.totalSlots,
        input.message,
        expiresAt,
      );

      db.prepare(
        `INSERT INTO wallet_ledger (id, user_id, entry_type, amount_coins, balance_after, reference_type, reference_id, description)
         VALUES (?, ?, 'debit', ?, ?, 'red_envelope_send', ?, ?)`,
      ).run(uuid(), me, -input.totalCoins, nextBalance, id, `Thả Lì Xì ${input.totalCoins} Coin (${input.totalSlots} phần)`);

      return {
        envelope: {
          id,
          scopeType: input.scopeType,
          scopeId: input.scopeId || null,
          totalCoins: input.totalCoins,
          remainingCoins: input.totalCoins,
          totalSlots: input.totalSlots,
          remainingSlots: input.totalSlots,
          message: input.message,
          expiresAt,
          createdAt: new Date().toISOString(),
          claimedByMe: false,
          myClaimAmount: null,
          sender: mapUserSummary({ id: me, ...u }),
        },
        coinBalance: nextBalance,
      };
    });

    if (input.scopeType === 'live' && input.scopeId) {
      emitToLiveRoom(input.scopeId, 'envelope:new', created.envelope);
    } else {
      getSocketServer()?.emit('envelope:new', created.envelope);
    }

    emitToUser(me, 'wallet:balance_updated', { coinBalance: created.coinBalance });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

engagementRouter.post('/envelopes/:id/claim', requireAuth, (req, res, next) => {
  try {
    const me = req.user!.id;
    const envelopeId = String(req.params.id);

    const result = withTransaction((db) => {
      const env = db.prepare('SELECT * FROM red_envelopes WHERE id = ?').get(envelopeId) as any;
      if (!env) throw new AppError(404, 'Không tìm thấy bao lì xì');
      if (env.remaining_slots <= 0 || env.remaining_coins <= 0) {
        throw new AppError(400, 'Bao lì xì đã hết mất rồi!');
      }

      const existing = db
        .prepare('SELECT amount_coins FROM red_envelope_claims WHERE envelope_id = ? AND user_id = ?')
        .get(envelopeId, me) as { amount_coins: number } | undefined;
      if (existing) {
        throw new AppError(400, `Bạn đã mở bao lì xì này và nhận ${existing.amount_coins} Coin rồi!`);
      }

      // Fair random lucky split (WeChat/TikTok double-mean algorithm)
      let amount: number;
      if (env.remaining_slots === 1) {
        amount = env.remaining_coins;
      } else {
        const maxPossible = Math.max(1, Math.floor((env.remaining_coins / env.remaining_slots) * 2));
        const maxSafe = Math.min(maxPossible, env.remaining_coins - (env.remaining_slots - 1));
        amount = Math.max(1, Math.floor(Math.random() * maxSafe) + 1);
      }

      const nextRemainingCoins = env.remaining_coins - amount;
      const nextRemainingSlots = env.remaining_slots - 1;

      db.prepare('UPDATE red_envelopes SET remaining_coins = ?, remaining_slots = ? WHERE id = ?').run(
        nextRemainingCoins,
        nextRemainingSlots,
        envelopeId,
      );
      db.prepare('INSERT INTO red_envelope_claims (id, envelope_id, user_id, amount_coins) VALUES (?, ?, ?, ?)').run(
        uuid(),
        envelopeId,
        me,
        amount,
      );

      const u = db.prepare('SELECT coin_balance FROM users WHERE id = ?').get(me) as { coin_balance: number };
      const nextBalance = u.coin_balance + amount;
      db.prepare('UPDATE users SET coin_balance = ? WHERE id = ?').run(nextBalance, me);

      db.prepare(
        `INSERT INTO wallet_ledger (id, user_id, entry_type, amount_coins, balance_after, reference_type, reference_id, description)
         VALUES (?, ?, 'credit', ?, ?, 'red_envelope_claim', ?, ?)`,
      ).run(uuid(), me, amount, nextBalance, envelopeId, `Mở Lì Xì may mắn nhận +${amount} Coin 🧧`);

      return {
        envelopeId,
        amountCoins: amount,
        coinBalance: nextBalance,
        remainingSlots: nextRemainingSlots,
        remainingCoins: nextRemainingCoins,
      };
    });

    broadcastGlobal('envelope:updated', {
      envelopeId: result.envelopeId,
      remainingSlots: result.remainingSlots,
      remainingCoins: result.remainingCoins,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// =========================================================
// 4. HỘP MÙ QUÀ TẶNG (MYSTERY BOX 🎁 — x1, x2, x5, x10, x50)
// =========================================================
engagementRouter.post('/mystery-box', requireAuth, (req, res, next) => {
  try {
    const input = z
      .object({
        roomId: z.string().min(1),
        recipientId: z.string().min(1),
      })
      .parse(req.body);

    const me = req.user!.id;
    const cost = 50;

    const result = withTransaction((db) => {
      const sender = db.prepare('SELECT id, display_name, coin_balance FROM users WHERE id = ?').get(me) as any;
      if (!sender || sender.coin_balance < cost) {
        throw new AppError(400, 'Cần 50 VTOP Coin để mở Hộp Mù quà tặng');
      }

      // Weighted lucky multiplier roll
      const roll = Math.random() * 100;
      const multiplier = roll < 2 ? 50 : roll < 10 ? 10 : roll < 28 ? 5 : roll < 60 ? 2 : 1;
      const pkPoints = cost * multiplier;
      const nextBalance = sender.coin_balance - cost;

      db.prepare('UPDATE users SET coin_balance = ? WHERE id = ?').run(nextBalance, me);
      db.prepare('UPDATE users SET creator_earnings_coins = creator_earnings_coins + ? WHERE id = ?').run(
        cost,
        input.recipientId,
      );
      db.prepare('UPDATE live_rooms SET total_gift_coins = total_gift_coins + ? WHERE id = ?').run(
        pkPoints,
        input.roomId,
      );

      db.prepare(
        `INSERT INTO wallet_ledger (id, user_id, entry_type, amount_coins, balance_after, reference_type, reference_id, description)
         VALUES (?, ?, 'debit', ?, ?, 'mystery_box', ?, ?)`,
      ).run(uuid(), me, -cost, nextBalance, input.roomId, `Mở Hộp Mù 🎁 nổ ×${multiplier} (+${pkPoints} điểm)`);

      return {
        senderName: sender.display_name,
        costCoins: cost,
        multiplier,
        pkPoints,
        coinBalance: nextBalance,
        isJackpot: multiplier >= 10,
      };
    });

    emitToLiveRoom(input.roomId, 'live:mystery_box', result);
    broadcastGlobal('rankings:updated', { reason: 'mystery_box', roomId: input.roomId });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// =========================================================
// 5. VẪY TAY / CHỌC BẠN BÈ (WAVE / POKE 👋)
// =========================================================
engagementRouter.post('/wave/:targetUserId', requireAuth, (req, res, next) => {
  try {
    const me = req.user!.id;
    const targetId = String(req.params.targetUserId);
    if (me === targetId) throw new AppError(400, 'Không thể tự vẫy tay với chính mình');

    const db = getDb();
    const sender = db.prepare('SELECT display_name, username FROM users WHERE id = ?').get(me) as any;
    const target = db.prepare('SELECT id, display_name FROM users WHERE id = ?').get(targetId) as any;
    if (!target) throw new AppError(404, 'Không tìm thấy người dùng');

    const nid = createNotification({
      userId: targetId,
      actorId: me,
      type: 'wave',
      title: `${sender.display_name} vừa vẫy tay chào bạn! 👋`,
      body: 'Nhấn để mở trang cá nhân hoặc nhắn tin làm quen ngay.',
      linkUrl: `/profile/${sender.username}`,
    });
    if (nid) emitToUser(targetId, 'notification:new', { id: nid });
    emitToUser(targetId, 'wave:received', {
      fromUserId: me,
      fromName: sender.display_name,
      fromUsername: sender.username,
    });

    res.json({ ok: true, targetName: target.display_name });
  } catch (err) {
    next(err);
  }
});

// =========================================================
// 6. CỬA HÀNG KHUNG AVATAR (AVATAR FRAME SHOP ✨)
// =========================================================
const AVATAR_FRAMES = [
  { id: 'none', name: 'Mặc định', price: 0 },
  { id: 'emerald', name: 'Ngọc Lục Bảo', price: 0 },
  { id: 'gold', name: 'Vàng Hoàng Gia', price: 100 },
  { id: 'pink', name: 'Hồng Lấp Lánh', price: 150 },
  { id: 'diamond', name: 'Kim Cương VTOP', price: 300 },
];

engagementRouter.get('/frames', requireAuth, (req, res) => {
  const db = getDb();
  const row = db.prepare('SELECT avatar_frame FROM users WHERE id = ?').get(req.user!.id) as
    | { avatar_frame?: string }
    | undefined;
  res.json({ currentFrame: row?.avatar_frame || 'none', frames: AVATAR_FRAMES });
});

engagementRouter.post('/frames/equip', requireAuth, (req, res, next) => {
  try {
    const frameId = z.enum(['none', 'emerald', 'gold', 'pink', 'diamond']).parse(req.body?.frameId);
    const frame = AVATAR_FRAMES.find((f) => f.id === frameId)!;
    const me = req.user!.id;

    const result = withTransaction((db) => {
      const u = db.prepare('SELECT coin_balance, avatar_frame FROM users WHERE id = ?').get(me) as any;
      if (u.avatar_frame === frameId) {
        return { frameId, coinBalance: u.coin_balance, charged: 0 };
      }
      if (frame.price > 0 && u.coin_balance < frame.price) {
        throw new AppError(400, `Cần ${frame.price} VTOP Coin để trang bị khung ${frame.name}`);
      }
      const nextBalance = u.coin_balance - frame.price;
      db.prepare('UPDATE users SET avatar_frame = ?, coin_balance = ? WHERE id = ?').run(frameId, nextBalance, me);
      if (frame.price > 0) {
        db.prepare(
          `INSERT INTO wallet_ledger (id, user_id, entry_type, amount_coins, balance_after, reference_type, reference_id, description)
           VALUES (?, ?, 'debit', ?, ?, 'avatar_frame', ?, ?)`,
        ).run(uuid(), me, -frame.price, nextBalance, frameId, `Trang bị khung Avatar: ${frame.name}`);
      }
      return { frameId, coinBalance: nextBalance, charged: frame.price };
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});


// =========================================================
// 7. BẠN THÂN (CLOSE FRIENDS 💚 — Instagram style)
// =========================================================
engagementRouter.get('/close-friends', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT friend_id FROM close_friends WHERE user_id = ?')
    .all(req.user!.id) as Array<{ friend_id: string }>;
  res.json({ friendIds: rows.map((r) => r.friend_id) });
});

engagementRouter.post('/close-friends/:targetUserId', requireAuth, (req, res) => {
  const db = getDb();
  const me = req.user!.id;
  const targetId = String(req.params.targetUserId);
  const exists = db.prepare('SELECT 1 FROM close_friends WHERE user_id = ? AND friend_id = ?').get(me, targetId);
  if (exists) {
    db.prepare('DELETE FROM close_friends WHERE user_id = ? AND friend_id = ?').run(me, targetId);
    res.json({ isCloseFriend: false });
  } else {
    db.prepare('INSERT OR IGNORE INTO close_friends (user_id, friend_id) VALUES (?, ?)').run(me, targetId);
    res.json({ isCloseFriend: true });
  }
});

// =========================================================
// 8. LỊCH HẸN LIVE ĐẾM NGƯỢC (LIVE SCHEDULES 📅 — TikTok style)
// =========================================================
engagementRouter.get('/live-schedules', optionalAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT ls.*, u.username, u.display_name, u.avatar_url, u.verified, u.role, u.crown_level, u.crown_enabled
       FROM live_event_schedules ls
       JOIN users u ON u.id = ls.host_id
       WHERE ls.scheduled_at > datetime('now', '-2 hours')
       ORDER BY ls.scheduled_at ASC
       LIMIT 20`,
    )
    .all() as any[];

  const schedules = rows.map((r) => {
    const remindersCount = (
      db.prepare('SELECT COUNT(*) as c FROM live_schedule_reminders WHERE schedule_id = ?').get(r.id) as { c: number }
    ).c;
    const remindedByMe = req.user
      ? Boolean(
          db
            .prepare('SELECT 1 FROM live_schedule_reminders WHERE schedule_id = ? AND user_id = ?')
            .get(r.id, req.user.id),
        )
      : false;
    return {
      id: r.id,
      title: r.title,
      category: r.category,
      scheduledAt: r.scheduled_at,
      remindersCount,
      remindedByMe,
      host: mapUserSummary({
        id: r.host_id,
        username: r.username,
        display_name: r.display_name,
        avatar_url: r.avatar_url,
        verified: r.verified,
        role: r.role,
        crown_level: r.crown_level,
        crown_enabled: r.crown_enabled,
      }),
    };
  });

  res.json({ schedules });
});

engagementRouter.post('/live-schedules', requireAuth, (req, res, next) => {
  try {
    const input = z
      .object({
        title: z.string().trim().min(2).max(120),
        category: z.string().trim().max(40).default('Trò chuyện'),
        scheduledAt: z.string().min(10),
      })
      .parse(req.body);

    const db = getDb();
    const id = uuid();
    db.prepare('INSERT INTO live_event_schedules (id, host_id, title, category, scheduled_at) VALUES (?, ?, ?, ?, ?)').run(
      id,
      req.user!.id,
      input.title,
      input.category,
      input.scheduledAt,
    );
    broadcastGlobal('live:schedules_updated', { id });
    res.status(201).json({ ok: true, id });
  } catch (err) {
    next(err);
  }
});

engagementRouter.post('/live-schedules/:id/remind', requireAuth, (req, res) => {
  const db = getDb();
  const scheduleId = String(req.params.id);
  const me = req.user!.id;
  const exists = db
    .prepare('SELECT 1 FROM live_schedule_reminders WHERE schedule_id = ? AND user_id = ?')
    .get(scheduleId, me);
  if (exists) {
    db.prepare('DELETE FROM live_schedule_reminders WHERE schedule_id = ? AND user_id = ?').run(scheduleId, me);
  } else {
    db.prepare('INSERT OR IGNORE INTO live_schedule_reminders (schedule_id, user_id) VALUES (?, ?)').run(scheduleId, me);
  }
  const remindersCount = (
    db.prepare('SELECT COUNT(*) as c FROM live_schedule_reminders WHERE schedule_id = ?').get(scheduleId) as { c: number }
  ).c;
  broadcastGlobal('live:schedules_updated', { id: scheduleId });
  res.json({ reminded: !exists, remindersCount });
});

// =========================================================
// 9. PHÒNG THOẠI CỘNG ĐỒNG 24/7 (VOICE LOUNGES 🎧 — Discord style)
// =========================================================
function ensureDefaultLounges() {
  const db = getDb();
  const count = (db.prepare('SELECT COUNT(*) as c FROM voice_lounges').get() as { c: number }).c;
  if (count === 0) {
    const defaults = [
      ['lounge-chill', 'Phòng Tâm Sự & Cafe', 'Giao lưu nhẹ nhàng, kết bạn mới quanh đây', '☕'],
      ['lounge-music', 'Acoustic Live Chill', 'Nghe nhạc, hát giao lưu cùng cộng đồng VTOP', '🎸'],
      ['lounge-game', 'Hội Game & PK VTOP', 'Lập team leo rank và bàn kèo PK tối nay', '🎮'],
    ];
    for (const [id, name, topic, emoji] of defaults) {
      db.prepare('INSERT OR IGNORE INTO voice_lounges (id, name, topic, emoji) VALUES (?, ?, ?, ?)').run(
        id,
        name,
        topic,
        emoji,
      );
    }
  }
}

engagementRouter.get('/voice-lounges', optionalAuth, (req, res) => {
  ensureDefaultLounges();
  const db = getDb();
  const lounges = db.prepare('SELECT * FROM voice_lounges ORDER BY created_at DESC LIMIT 20').all() as any[];

  const result = lounges.map((l) => {
    const members = db
      .prepare(
        `SELECT m.is_muted, u.id, u.username, u.display_name, u.avatar_url, u.verified, u.role, u.crown_level, u.crown_enabled
         FROM voice_lounge_members m
         JOIN users u ON u.id = m.user_id
         WHERE m.lounge_id = ?
         ORDER BY m.joined_at ASC`,
      )
      .all(l.id) as any[];
    return {
      id: l.id,
      name: l.name,
      topic: l.topic,
      emoji: l.emoji,
      joinedByMe: req.user ? members.some((m) => m.id === req.user!.id) : false,
      members: members.map((m) => ({
        ...mapUserSummary(m),
        isMuted: Boolean(m.is_muted),
      })),
    };
  });

  res.json({ lounges: result });
});

engagementRouter.post('/voice-lounges', requireAuth, (req, res, next) => {
  try {
    const input = z
      .object({
        name: z.string().trim().min(2).max(60),
        topic: z.string().trim().max(120).default('Trò chuyện tự do'),
        emoji: z.string().trim().max(8).default('🎧'),
      })
      .parse(req.body);
    const db = getDb();
    const id = uuid();
    db.prepare('INSERT INTO voice_lounges (id, creator_id, name, topic, emoji) VALUES (?, ?, ?, ?, ?)').run(
      id,
      req.user!.id,
      input.name,
      input.topic,
      input.emoji,
    );
    db.prepare('DELETE FROM voice_lounge_members WHERE user_id = ?').run(req.user!.id);
    db.prepare('INSERT OR IGNORE INTO voice_lounge_members (lounge_id, user_id) VALUES (?, ?)').run(id, req.user!.id);
    broadcastGlobal('voice:lounges_updated', { id });
    res.status(201).json({ ok: true, id });
  } catch (err) {
    next(err);
  }
});

engagementRouter.post('/voice-lounges/:id/join', requireAuth, (req, res) => {
  const db = getDb();
  const loungeId = String(req.params.id);
  const me = req.user!.id;
  db.prepare('DELETE FROM voice_lounge_members WHERE user_id = ?').run(me);
  db.prepare('INSERT OR IGNORE INTO voice_lounge_members (lounge_id, user_id) VALUES (?, ?)').run(loungeId, me);
  broadcastGlobal('voice:lounges_updated', { id: loungeId });
  res.json({ ok: true });
});

engagementRouter.post('/voice-lounges/:id/leave', requireAuth, (req, res) => {
  const db = getDb();
  const loungeId = String(req.params.id);
  db.prepare('DELETE FROM voice_lounge_members WHERE lounge_id = ? AND user_id = ?').run(loungeId, req.user!.id);
  broadcastGlobal('voice:lounges_updated', { id: loungeId });
  res.json({ ok: true });
});
