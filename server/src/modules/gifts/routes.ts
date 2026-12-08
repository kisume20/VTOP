import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuid } from 'uuid';
import { getDb, withTransaction } from '../../db/index.js';
import { optionalAuth, requireAuth } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { config } from '../../config.js';
import { mapUserSummary } from '../../utils/userMapper.js';
import { broadcastGlobal, emitToLiveRoom, emitToUser } from '../../realtime/hub.js';
import { broadcastPkState } from '../../realtime/pkEngine.js';
import { createNotification, writeAuditLog } from '../../utils/audit.js';
import type { GiftItem } from '@vtop/shared';

export const giftsRouter = Router();

giftsRouter.get('/catalog', optionalAuth, (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM gifts WHERE is_available = 1 ORDER BY display_priority ASC, coin_price ASC')
    .all() as any[];

  const gifts: GiftItem[] = rows.map((g) => ({
    id: g.id,
    code: g.code,
    name: g.name,
    icon: g.icon,
    thumbnailUrl: g.thumbnail_url || null,
    coinPrice: Number(g.coin_price),
    pkScore: Number(g.pk_score),
    category: g.category,
    rarity: g.rarity,
    animationType: g.animation_type,
    animationDurationMs: Number(g.animation_duration_ms),
    isAvailable: Boolean(g.is_available),
    displayPriority: Number(g.display_priority),
  }));
  res.json({ gifts });
});

const sendGiftSchema = z.object({
  idempotencyKey: z.string().min(8, 'Thiếu idempotencyKey hợp lệ').max(120),
  giftId: z.string().min(1),
  recipientId: z.string().min(1),
  roomId: z.string().nullable().optional(),
  quantity: z.number().int().min(1).max(999).default(1),
  confirmLargeTx: z.boolean().optional(),
});

/**
 * Atomic, idempotent, integer-only gift transaction with server-authoritative PK score update.
 */
giftsRouter.post('/send', requireAuth, (req, res, next) => {
  try {
    const input = sendGiftSchema.parse(req.body);
    const senderId = req.user!.id;
    if (senderId === input.recipientId) {
      throw new AppError(400, 'Không thể tự tặng quà cho chính mình');
    }

    const result = withTransaction((db) => {
      // 1. Idempotency check (anti-duplicate gift / anti-replay)
      const existingTx = db
        .prepare('SELECT * FROM gift_transactions WHERE idempotency_key = ?')
        .get(input.idempotencyKey) as any;
      if (existingTx) {
        const bal = (db.prepare('SELECT coin_balance FROM users WHERE id = ?').get(senderId) as { coin_balance: number })
          .coin_balance;
        return { duplicated: true, txId: existingTx.id, newBalance: bal, totalCoins: existingTx.total_coins, pkId: existingTx.pk_id };
      }

      // 2. Load gift, sender, recipient
      const gift = db
        .prepare('SELECT * FROM gifts WHERE id = ? AND is_available = 1')
        .get(input.giftId) as any;
      if (!gift) throw new AppError(404, 'Quà tặng không tồn tại hoặc đã ngừng cung cấp');

      const sender = db
        .prepare('SELECT id, username, display_name, avatar_url, verified, role, coin_balance, daily_spend_limit FROM users WHERE id = ?')
        .get(senderId) as any;
      const recipient = db
        .prepare('SELECT id, username, display_name, creator_earnings_coins FROM users WHERE id = ?')
        .get(input.recipientId) as any;
      if (!recipient) throw new AppError(404, 'Không tìm thấy người nhận quà');

      const totalCoins = Number(gift.coin_price) * input.quantity;
      const totalPkScore = Number(gift.pk_score) * input.quantity;
      if (!Number.isSafeInteger(totalCoins) || totalCoins <= 0) {
        throw new AppError(400, 'Giá trị giao dịch không hợp lệ');
      }

      // Large transaction confirmation guard
      if (totalCoins >= config.largeTxConfirmThreshold && !input.confirmLargeTx) {
        throw new AppError(428, `Giao dịch giá trị lớn (${totalCoins} Coin) cần xác nhận trước khi gửi`, 'CONFIRM_LARGE_TX');
      }

      // Daily spend limit check
      const spentToday = (
        db
          .prepare(
            `SELECT COALESCE(SUM(ABS(amount_coins)), 0) as s
             FROM wallet_ledger
             WHERE user_id = ? AND type = 'gift_sent' AND date(created_at) = date('now')`,
          )
          .get(senderId) as { s: number }
      ).s;
      const limit = Math.min(Number(sender.daily_spend_limit || config.maxDailyCoinSpend), config.maxDailyCoinSpend);
      if (spentToday + totalCoins > limit) {
        throw new AppError(400, `Bạn đã vượt quá giới hạn chi tiêu ngày (${limit} VTOP Coin)`);
      }

      // Atomic balance check & deduction
      if (Number(sender.coin_balance) < totalCoins) {
        throw new AppError(402, 'Số dư VTOP Coin không đủ. Vui lòng nạp thêm Coin.', 'INSUFFICIENT_COINS');
      }

      const newSenderBalance = Number(sender.coin_balance) - totalCoins;
      db.prepare('UPDATE users SET coin_balance = ? WHERE id = ? AND coin_balance >= ?').run(
        newSenderBalance,
        senderId,
        totalCoins,
      );

      // Credit recipient creator earnings (integer coins)
      const newRecipientEarnings = Number(recipient.creator_earnings_coins) + totalCoins;
      db.prepare('UPDATE users SET creator_earnings_coins = ? WHERE id = ?').run(newRecipientEarnings, recipient.id);

      const txId = uuid();
      let activePkId: string | null = null;
      let pkTeam: 'A' | 'B' | null = null;

      // Check if room has an active RUNNING PK battle
      if (input.roomId) {
        const room = db.prepare('SELECT id, active_pk_id FROM live_rooms WHERE id = ?').get(input.roomId) as
          | { id: string; active_pk_id: string | null }
          | undefined;
        if (room) {
          db.prepare('UPDATE live_rooms SET total_gift_coins = total_gift_coins + ? WHERE id = ?').run(
            totalCoins,
            room.id,
          );
          if (room.active_pk_id) {
            const pk = db
              .prepare("SELECT id, host_a_id, host_b_id, state FROM pk_battles WHERE id = ? AND state = 'RUNNING'")
              .get(room.active_pk_id) as { id: string; host_a_id: string; host_b_id: string; state: string } | undefined;
            if (pk) {
              activePkId = pk.id;
              if (pk.host_a_id === recipient.id) pkTeam = 'A';
              else if (pk.host_b_id === recipient.id) pkTeam = 'B';
            }
          }
        }
      }

      db.prepare(`
        INSERT INTO gift_transactions (id, idempotency_key, sender_id, recipient_id, room_id, pk_id, gift_id, quantity, total_coins, total_pk_score)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(txId, input.idempotencyKey, senderId, recipient.id, input.roomId || null, activePkId, gift.id, input.quantity, totalCoins, totalPkScore);

      // Immutable wallet ledger entries
      db.prepare(`
        INSERT INTO wallet_ledger (id, user_id, type, amount_coins, balance_after, status, idempotency_key, reference_id, description)
        VALUES (?, ?, 'gift_sent', ?, ?, 'completed', ?, ?, ?)
      `).run(
        uuid(),
        senderId,
        -totalCoins,
        newSenderBalance,
        `gift:${input.idempotencyKey}`,
        txId,
        `Tặng ${input.quantity}x ${gift.name} cho ${recipient.display_name}`,
      );

      // Server-authoritative PK score update
      if (activePkId && pkTeam) {
        if (pkTeam === 'A') {
          db.prepare("UPDATE pk_battles SET score_a = score_a + ?, updated_at = datetime('now') WHERE id = ?").run(
            totalPkScore,
            activePkId,
          );
        } else {
          db.prepare("UPDATE pk_battles SET score_b = score_b + ?, updated_at = datetime('now') WHERE id = ?").run(
            totalPkScore,
            activePkId,
          );
        }
        db.prepare(`
          INSERT INTO pk_contributions (id, pk_id, team, user_id, score, gift_tx_id)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(uuid(), activePkId, pkTeam, senderId, totalPkScore, txId);
      }

      return {
        duplicated: false,
        txId,
        newBalance: newSenderBalance,
        totalCoins,
        totalPkScore,
        pkId: activePkId,
        gift,
        sender,
        recipient,
      };
    });

    if (!result.duplicated && result.gift && result.sender) {
      const eventPayload = {
        txId: result.txId,
        roomId: input.roomId || null,
        sender: mapUserSummary(result.sender),
        recipientId: input.recipientId,
        gift: {
          id: result.gift.id,
          code: result.gift.code,
          name: result.gift.name,
          icon: result.gift.icon,
          coinPrice: Number(result.gift.coin_price),
          pkScore: Number(result.gift.pk_score),
          rarity: result.gift.rarity,
          animationType: result.gift.animation_type,
          animationDurationMs: Number(result.gift.animation_duration_ms),
        },
        quantity: input.quantity,
        totalCoins: result.totalCoins,
        createdAt: new Date().toISOString(),
      };

      if (input.roomId) {
        emitToLiveRoom(input.roomId, 'gift:received', eventPayload);
      }
      emitToUser(senderId, 'wallet:balance_updated', { coinBalance: result.newBalance });

      if (result.pkId) {
        broadcastPkState(result.pkId);
      }

      const nid = createNotification({
        userId: input.recipientId,
        actorId: senderId,
        type: 'gift',
        title: 'Bạn nhận được quà tặng!',
        body: `${result.sender.display_name} đã tặng ${input.quantity}x ${result.gift.name} (${result.totalCoins} Coin).`,
        linkUrl: input.roomId ? `/live/${input.roomId}` : '/creator',
      });
      if (nid) emitToUser(input.recipientId, 'notification:new', { id: nid });

      writeAuditLog({
        actorId: senderId,
        action: 'gift.sent',
        targetType: 'gift_transaction',
        targetId: result.txId,
        metadata: { recipientId: input.recipientId, giftId: input.giftId, quantity: input.quantity, totalCoins: result.totalCoins },
      });

      broadcastGlobal('rankings:updated', { reason: 'gift', recipientId: input.recipientId });
      if (input.roomId) broadcastGlobal('live:rooms_updated', { roomId: input.roomId });
    }

    res.status(result.duplicated ? 200 : 201).json({
      ok: true,
      transactionId: result.txId,
      duplicated: result.duplicated,
      coinBalance: result.newBalance,
      totalCoins: result.totalCoins,
    });
  } catch (err) {
    next(err);
  }
});

giftsRouter.get('/history', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT gt.*, g.name as gift_name, g.icon as gift_icon, u.display_name as recipient_name
       FROM gift_transactions gt
       JOIN gifts g ON g.id = gt.gift_id
       JOIN users u ON u.id = gt.recipient_id
       WHERE gt.sender_id = ? OR gt.recipient_id = ?
       ORDER BY gt.created_at DESC
       LIMIT 50`,
    )
    .all(req.user!.id, req.user!.id);
  res.json({ history: rows });
});
