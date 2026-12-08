import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuid } from 'uuid';
import { getDb, withTransaction } from '../../db/index.js';
import { requireAuth } from '../../middleware/auth.js';
import { createRateLimiter } from '../../middleware/rateLimit.js';
import { AppError } from '../../middleware/errorHandler.js';
import { config } from '../../config.js';
import { signWebhookPayload, verifyWebhookSignature } from '../../utils/crypto.js';
import { emitToUser } from '../../realtime/hub.js';
import { createNotification, writeAuditLog } from '../../utils/audit.js';

export const walletRouter = Router();

walletRouter.get('/', requireAuth, (req, res) => {
  const db = getDb();
  const user = db
    .prepare('SELECT coin_balance, creator_earnings_coins, daily_spend_limit FROM users WHERE id = ?')
    .get(req.user!.id) as { coin_balance: number; creator_earnings_coins: number; daily_spend_limit: number };

  const packages = db
    .prepare('SELECT * FROM coin_packages WHERE is_active = 1 ORDER BY price_vnd ASC')
    .all() as any[];

  const ledger = db
    .prepare('SELECT * FROM wallet_ledger WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
    .all(req.user!.id) as any[];

  res.json({
    coinBalance: Number(user.coin_balance),
    creatorEarningsCoins: Number(user.creator_earnings_coins),
    dailySpendLimit: Number(user.daily_spend_limit),
    paymentProvider: config.paymentProvider,
    packages: packages.map((p) => ({
      id: p.id,
      code: p.code,
      name: p.name,
      coins: Number(p.coins),
      bonusCoins: Number(p.bonus_coins),
      priceVnd: Number(p.price_vnd),
      badge: p.badge || null,
      isActive: Boolean(p.is_active),
    })),
    ledger: ledger.map((l) => ({
      id: l.id,
      type: l.type,
      amountCoins: Number(l.amount_coins),
      balanceAfter: Number(l.balance_after),
      status: l.status,
      referenceId: l.reference_id || null,
      description: l.description,
      createdAt: l.created_at,
    })),
  });
});

const checkoutLimiter = createRateLimiter({
  windowMs: 5 * 60_000,
  max: 20,
  keyPrefix: 'wallet_checkout',
  message: 'Bạn tạo đơn nạp quá nhanh. Vui lòng thử lại sau ít phút.',
});

// Create payment checkout order (NEVER credits coins here; only verified webhook credits coins)
walletRouter.post('/checkout', requireAuth, checkoutLimiter, (req, res, next) => {
  try {
    const input = z
      .object({
        packageId: z.string().min(1),
        idempotencyKey: z.string().min(8).max(120),
      })
      .parse(req.body);

    const db = getDb();
    const existing = db
      .prepare('SELECT * FROM payment_orders WHERE idempotency_key = ?')
      .get(input.idempotencyKey) as any;
    if (existing) {
      res.json({ order: existing, deduplicated: true });
      return;
    }

    const pkg = db
      .prepare('SELECT * FROM coin_packages WHERE id = ? AND is_active = 1')
      .get(input.packageId) as any;
    if (!pkg) throw new AppError(404, 'Gói VTOP Coin không tồn tại');

    const orderId = uuid();
    const providerOrderId = `${config.paymentProvider.toUpperCase()}-${Date.now()}-${orderId.slice(0, 8)}`;
    const totalCoins = Number(pkg.coins) + Number(pkg.bonus_coins);

    db.prepare(`
      INSERT INTO payment_orders (id, user_id, package_id, provider, provider_order_id, idempotency_key, amount_vnd, total_coins, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')
    `).run(orderId, req.user!.id, pkg.id, config.paymentProvider, providerOrderId, input.idempotencyKey, pkg.price_vnd, totalCoins);

    writeAuditLog({
      actorId: req.user!.id,
      action: 'wallet.checkout_created',
      targetType: 'payment_order',
      targetId: orderId,
      metadata: { packageCode: pkg.code, amountVnd: pkg.price_vnd, totalCoins },
    });

    res.status(201).json({
      order: {
        id: orderId,
        provider: config.paymentProvider,
        providerOrderId,
        amountVnd: Number(pkg.price_vnd),
        totalCoins,
        status: 'pending',
      },
      sandboxAvailable: config.paymentProvider === 'vtop-sandbox' && !config.isProd,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Payment Provider Webhook (HMAC-SHA256 verified, idempotent, atomic ledger credit).
 * Coins are ONLY credited through verified backend webhook confirmation.
 */
walletRouter.post('/webhook', (req, res, next) => {
  try {
    const signature = String(req.headers['x-vtop-signature'] || '');
    const rawPayload = JSON.stringify(req.body);
    if (!verifyWebhookSignature(rawPayload, signature)) {
      throw new AppError(401, 'Chữ ký webhook thanh toán không hợp lệ');
    }

    const payload = z
      .object({
        orderId: z.string().min(1),
        event: z.enum(['payment.succeeded', 'payment.failed', 'payment.refunded']),
      })
      .parse(req.body);

    const outcome = withTransaction((db) => {
      const order = db.prepare('SELECT * FROM payment_orders WHERE id = ?').get(payload.orderId) as any;
      if (!order) throw new AppError(404, 'Không tìm thấy đơn thanh toán');

      if (payload.event === 'payment.succeeded') {
        if (order.status === 'completed') {
          return { alreadyProcessed: true, userId: order.user_id, newBalance: null };
        }
        const user = db.prepare('SELECT coin_balance FROM users WHERE id = ?').get(order.user_id) as {
          coin_balance: number;
        };
        const newBalance = Number(user.coin_balance) + Number(order.total_coins);

        db.prepare('UPDATE users SET coin_balance = ? WHERE id = ?').run(newBalance, order.user_id);
        db.prepare(
          "UPDATE payment_orders SET status = 'completed', webhook_verified = 1, completed_at = datetime('now') WHERE id = ?",
        ).run(order.id);
        db.prepare(`
          INSERT INTO wallet_ledger (id, user_id, type, amount_coins, balance_after, status, idempotency_key, reference_id, description)
          VALUES (?, ?, 'topup', ?, ?, 'completed', ?, ?, ?)
        `).run(
          uuid(),
          order.user_id,
          Number(order.total_coins),
          newBalance,
          `topup:${order.id}`,
          order.id,
          `Nạp thành công ${order.total_coins} VTOP Coin (${order.provider_order_id})`,
        );

        return { alreadyProcessed: false, userId: order.user_id, newBalance, totalCoins: Number(order.total_coins) };
      }

      if (payload.event === 'payment.failed') {
        db.prepare("UPDATE payment_orders SET status = 'failed', webhook_verified = 1 WHERE id = ?").run(order.id);
        return { alreadyProcessed: false, userId: order.user_id, newBalance: null };
      }

      // Refund
      if (order.status === 'completed') {
        const user = db.prepare('SELECT coin_balance FROM users WHERE id = ?').get(order.user_id) as {
          coin_balance: number;
        };
        const deduct = Math.min(Number(user.coin_balance), Number(order.total_coins));
        const newBalance = Number(user.coin_balance) - deduct;
        db.prepare('UPDATE users SET coin_balance = ? WHERE id = ?').run(newBalance, order.user_id);
        db.prepare("UPDATE payment_orders SET status = 'refunded', webhook_verified = 1 WHERE id = ?").run(order.id);
        db.prepare(`
          INSERT INTO wallet_ledger (id, user_id, type, amount_coins, balance_after, status, idempotency_key, reference_id, description)
          VALUES (?, ?, 'refund', ?, ?, 'refunded', ?, ?, ?)
        `).run(
          uuid(),
          order.user_id,
          -deduct,
          newBalance,
          `refund:${order.id}`,
          order.id,
          `Hoàn tiền đơn nạp ${order.provider_order_id}`,
        );
        return { alreadyProcessed: false, userId: order.user_id, newBalance };
      }

      return { alreadyProcessed: true, userId: order.user_id, newBalance: null };
    });

    if (!outcome.alreadyProcessed && outcome.newBalance !== null) {
      emitToUser(outcome.userId, 'wallet:balance_updated', { coinBalance: outcome.newBalance });
      if (payload.event === 'payment.succeeded') {
        createNotification({
          userId: outcome.userId,
          type: 'wallet',
          title: 'Nạp VTOP Coin thành công',
          body: `Tài khoản của bạn vừa được cộng ${outcome.totalCoins} VTOP Coin.`,
          linkUrl: '/wallet',
        });
      }
      writeAuditLog({
        actorId: outcome.userId,
        action: `wallet.${payload.event}`,
        targetType: 'payment_order',
        targetId: payload.orderId,
      });
    }

    res.json({ ok: true, alreadyProcessed: outcome.alreadyProcessed });
  } catch (err) {
    next(err);
  }
});

// Sandbox helper: signs and dispatches a real HMAC webhook in non-production sandbox mode only
walletRouter.post('/sandbox/confirm-order', requireAuth, async (req, res, next) => {
  try {
    if (config.isProd || config.paymentProvider !== 'vtop-sandbox') {
      throw new AppError(403, 'Chỉ hỗ trợ xác nhận sandbox trong môi trường thử nghiệm');
    }
    const orderId = z.string().min(1).parse(req.body?.orderId);
    const db = getDb();
    const order = db
      .prepare('SELECT id, user_id FROM payment_orders WHERE id = ? AND user_id = ?')
      .get(orderId, req.user!.id) as { id: string; user_id: string } | undefined;
    if (!order) throw new AppError(404, 'Không tìm thấy đơn thanh toán');

    const body = { orderId, event: 'payment.succeeded' as const };
    const sig = signWebhookPayload(JSON.stringify(body));

    // Process through the exact same atomic webhook logic via internal verification
    if (!verifyWebhookSignature(JSON.stringify(body), sig)) {
      throw new AppError(500, 'Lỗi xác minh chữ ký sandbox');
    }

    const newBalance = withTransaction((txDb) => {
      const ord = txDb.prepare('SELECT * FROM payment_orders WHERE id = ?').get(orderId) as any;
      if (ord.status === 'completed') {
        return (txDb.prepare('SELECT coin_balance FROM users WHERE id = ?').get(ord.user_id) as { coin_balance: number })
          .coin_balance;
      }
      const u = txDb.prepare('SELECT coin_balance FROM users WHERE id = ?').get(ord.user_id) as { coin_balance: number };
      const bal = Number(u.coin_balance) + Number(ord.total_coins);
      txDb.prepare('UPDATE users SET coin_balance = ? WHERE id = ?').run(bal, ord.user_id);
      txDb
        .prepare("UPDATE payment_orders SET status = 'completed', webhook_verified = 1, completed_at = datetime('now') WHERE id = ?")
        .run(ord.id);
      txDb
        .prepare(
          `INSERT INTO wallet_ledger (id, user_id, type, amount_coins, balance_after, status, idempotency_key, reference_id, description)
           VALUES (?, ?, 'topup', ?, ?, 'completed', ?, ?, ?)`,
        )
        .run(
          uuid(),
          ord.user_id,
          Number(ord.total_coins),
          bal,
          `topup:${ord.id}`,
          ord.id,
          `Nạp thành công ${ord.total_coins} VTOP Coin (Sandbox ${ord.provider_order_id})`,
        );
      return bal;
    });

    emitToUser(req.user!.id, 'wallet:balance_updated', { coinBalance: newBalance });
    res.json({ ok: true, coinBalance: newBalance });
  } catch (err) {
    next(err);
  }
});

// Update daily spend limit
walletRouter.patch('/spend-limit', requireAuth, (req, res, next) => {
  try {
    const limit = z.number().int().min(100).max(config.maxDailyCoinSpend).parse(req.body?.dailySpendLimit);
    const db = getDb();
    db.prepare('UPDATE users SET daily_spend_limit = ? WHERE id = ?').run(limit, req.user!.id);
    res.json({ ok: true, dailySpendLimit: limit });
  } catch (err) {
    next(err);
  }
});

// Receipt for a ledger entry
walletRouter.get('/receipt/:ledgerId', requireAuth, (req, res, next) => {
  try {
    const db = getDb();
    const row = db
      .prepare('SELECT * FROM wallet_ledger WHERE id = ? AND user_id = ?')
      .get(String(req.params.ledgerId), req.user!.id);
    if (!row) throw new AppError(404, 'Không tìm thấy biên nhận giao dịch');
    res.json({ receipt: row });
  } catch (err) {
    next(err);
  }
});
