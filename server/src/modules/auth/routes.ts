import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuid } from 'uuid';
import { getDb } from '../../db/index.js';
import {
  computeTotpCode,
  generateNumericOtp,
  generateTotpSecret,
  hashPassword,
  sha256,
  signAccessToken,
  signRefreshToken,
  verifyPassword,
  verifyRefreshToken,
  verifyTotpCode,
} from '../../utils/crypto.js';
import { normalizeVietnamese } from '../../utils/vnNormalize.js';
import { requireAuth } from '../../middleware/auth.js';
import { createRateLimiter } from '../../middleware/rateLimit.js';
import { AppError } from '../../middleware/errorHandler.js';
import { createNotification, writeAuditLog } from '../../utils/audit.js';
import { buildUserProfile, type UserRow } from '../../utils/userMapper.js';
import { config } from '../../config.js';
import { log } from '../../utils/logger.js';

export const authRouter = Router();

const authLimiter = createRateLimiter({
  windowMs: 15 * 60_000,
  max: 40,
  keyPrefix: 'auth',
  message: 'Quá nhiều yêu cầu xác thực. Vui lòng thử lại sau 15 phút.',
});

const registerSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username phải từ 3 ký tự')
    .max(32)
    .regex(/^[a-zA-Z0-9_.-]+$/, 'Username chỉ gồm chữ, số, dấu chấm và gạch dưới'),
  email: z.string().trim().email('Email không hợp lệ').toLowerCase(),
  phone: z.string().trim().min(9).max(15).optional().or(z.literal('')),
  password: z.string().min(8, 'Mật khẩu tối thiểu 8 ký tự').max(128),
  displayName: z.string().trim().min(2, 'Tên hiển thị tối thiểu 2 ký tự').max(60),
  birthYear: z.number().int().min(1920).max(new Date().getFullYear() - 13).optional(),
});

const loginSchema = z.object({
  identifier: z.string().trim().min(2, 'Nhập email, username hoặc số điện thoại'),
  password: z.string().min(1, 'Vui lòng nhập mật khẩu'),
  totpCode: z.string().optional(),
  deviceName: z.string().max(100).optional(),
});

function issueSession(user: UserRow, req: { ip?: string; headers: Record<string, any> }, deviceName?: string) {
  const db = getDb();
  const sessionId = uuid();
  const payload = { sub: user.id, role: user.role, sid: sessionId };
  const accessToken = signAccessToken(payload);
  const refreshToken = signRefreshToken(payload);
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

  db.prepare(`
    INSERT INTO user_sessions (id, user_id, refresh_token_hash, device_name, ip_address, user_agent, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    sessionId,
    user.id,
    sha256(refreshToken),
    deviceName || 'VTOP Mobile Web',
    req.ip || null,
    String(req.headers['user-agent'] || '').slice(0, 250),
    expiresAt,
  );

  return { sessionId, accessToken, refreshToken };
}

authRouter.post('/register', authLimiter, async (req, res, next) => {
  try {
    const db = getDb();
    const flag = db.prepare("SELECT enabled FROM feature_flags WHERE key = 'registration'").get() as
      | { enabled: number }
      | undefined;
    if (flag && !flag.enabled) {
      throw new AppError(403, 'Tính năng đăng ký tài khoản mới đang tạm đóng');
    }

    const input = registerSchema.parse(req.body);
    const usernameLower = input.username.toLowerCase();
    const existing = db
      .prepare('SELECT id FROM users WHERE LOWER(username) = ? OR LOWER(email) = ?')
      .get(usernameLower, input.email);
    if (existing) {
      throw new AppError(409, 'Email hoặc username đã được sử dụng');
    }

    const userId = uuid();
    const passwordHash = await hashPassword(input.password);
    db.prepare(`
      INSERT INTO users (id, username, email, phone, password_hash, display_name, display_name_norm, birth_year)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      userId,
      usernameLower,
      input.email,
      input.phone || null,
      passwordHash,
      input.displayName,
      normalizeVietnamese(input.displayName),
      input.birthYear || null,
    );

    db.prepare('INSERT OR IGNORE INTO notification_preferences (user_id) VALUES (?)').run(userId);

    // Issue email verification OTP
    const otp = generateNumericOtp(6);
    db.prepare(`
      INSERT INTO auth_codes (id, user_id, target, purpose, code_hash, expires_at)
      VALUES (?, ?, ?, 'email_verify', ?, datetime('now', '+15 minutes'))
    `).run(uuid(), userId, input.email, sha256(otp));
    if (!config.isProd) {
      log('info', 'Dev email verification OTP generated', { email: input.email, otp });
    }

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as unknown as UserRow;
    const { accessToken, refreshToken } = issueSession(user, req, 'Đăng ký mới');

    writeAuditLog({ actorId: userId, action: 'auth.register', targetType: 'user', targetId: userId, ipAddress: req.ip });

    res.status(201).json({
      accessToken,
      refreshToken,
      user: buildUserProfile(user, userId),
      ...(!config.isProd ? { devVerificationOtp: otp } : {}),
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', authLimiter, async (req, res, next) => {
  try {
    const input = loginSchema.parse(req.body);
    const db = getDb();
    const ident = input.identifier.toLowerCase();
    const user = db
      .prepare('SELECT * FROM users WHERE LOWER(email) = ? OR LOWER(username) = ? OR phone = ? LIMIT 1')
      .get(ident, ident, input.identifier) as (UserRow & { password_hash: string; two_factor_enabled: number; two_factor_secret: string | null; status: string; suspended_until: string | null }) | undefined;

    if (!user) {
      throw new AppError(401, 'Thông tin đăng nhập không chính xác');
    }
    if (user.status === 'banned' || user.status === 'deleted') {
      throw new AppError(403, 'Tài khoản này đã bị khóa vĩnh viễn hoặc đã xóa');
    }
    if (user.status === 'suspended' && user.suspended_until && new Date(user.suspended_until).getTime() > Date.now()) {
      throw new AppError(403, `Tài khoản đang bị tạm khóa đến ${user.suspended_until}`);
    }

    const ok = await verifyPassword(input.password, user.password_hash);
    if (!ok) {
      writeAuditLog({ actorId: user.id, action: 'auth.login_failed', targetType: 'user', targetId: user.id, ipAddress: req.ip });
      throw new AppError(401, 'Thông tin đăng nhập không chính xác');
    }

    if (user.two_factor_enabled) {
      if (!input.totpCode) {
        res.status(200).json({ requires2fa: true, message: 'Vui lòng nhập mã xác thực 2 bước (2FA)' });
        return;
      }
      if (!user.two_factor_secret || !verifyTotpCode(user.two_factor_secret, input.totpCode)) {
        throw new AppError(401, 'Mã xác thực 2FA không chính xác');
      }
    }

    // Reactivate if user had temporarily deactivated
    if (user.status === 'deactivated') {
      db.prepare("UPDATE users SET status = 'active' WHERE id = ?").run(user.id);
    }

    // Check unusual IP login alert
    const knownIp = db
      .prepare('SELECT 1 FROM user_sessions WHERE user_id = ? AND ip_address = ? LIMIT 1')
      .get(user.id, req.ip || null);
    if (!knownIp && req.ip) {
      createNotification({
        userId: user.id,
        type: 'security',
        title: 'Cảnh báo đăng nhập mới',
        body: `Tài khoản của bạn vừa đăng nhập từ thiết bị "${input.deviceName || 'Trình duyệt web'}" (${req.ip}).`,
        linkUrl: '/settings',
      });
    }

    const { accessToken, refreshToken } = issueSession(user, req, input.deviceName);
    writeAuditLog({ actorId: user.id, action: 'auth.login', targetType: 'user', targetId: user.id, ipAddress: req.ip });

    res.json({
      accessToken,
      refreshToken,
      user: buildUserProfile(user, user.id),
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/refresh', authLimiter, async (req, res, next) => {
  try {
    const token = String(req.body?.refreshToken || '');
    if (!token) throw new AppError(401, 'Thiếu refresh token');
    const payload = verifyRefreshToken(token);
    const db = getDb();
    const session = db
      .prepare('SELECT * FROM user_sessions WHERE id = ? AND user_id = ? AND is_revoked = 0')
      .get(payload.sid, payload.sub) as any;
    if (!session || session.refresh_token_hash !== sha256(token)) {
      throw new AppError(401, 'Phiên đăng nhập không hợp lệ');
    }
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub) as unknown as UserRow | undefined;
    if (!user) throw new AppError(401, 'Không tìm thấy tài khoản');

    const newAccessToken = signAccessToken({ sub: user.id, role: user.role, sid: session.id });
    db.prepare("UPDATE user_sessions SET last_active_at = datetime('now') WHERE id = ?").run(session.id);

    res.json({ accessToken: newAccessToken, user: buildUserProfile(user, user.id) });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('UPDATE user_sessions SET is_revoked = 1 WHERE id = ? AND user_id = ?').run(
    req.user!.sessionId,
    req.user!.id,
  );
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, (req, res) => {
  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as unknown as UserRow & {
    email_verified: number;
    two_factor_enabled: number;
    coin_balance: number;
    creator_earnings_coins: number;
    daily_spend_limit: number;
    default_post_privacy: string;
  };
  res.json({
    user: {
      ...buildUserProfile(user, req.user!.id),
      emailVerified: Boolean(user.email_verified),
      twoFactorEnabled: Boolean(user.two_factor_enabled),
      coinBalance: user.coin_balance,
      creatorEarningsCoins: user.creator_earnings_coins,
      dailySpendLimit: user.daily_spend_limit,
      defaultPostPrivacy: user.default_post_privacy,
    },
  });
});

// Verify Email OTP
authRouter.post('/verify-email', requireAuth, authLimiter, (req, res, next) => {
  try {
    const code = z.string().length(6).parse(req.body?.code);
    const db = getDb();
    const record = db
      .prepare(
        `SELECT * FROM auth_codes
         WHERE user_id = ? AND purpose = 'email_verify' AND used_at IS NULL AND expires_at > datetime('now')
         ORDER BY created_at DESC LIMIT 1`,
      )
      .get(req.user!.id) as any;
    if (!record || record.code_hash !== sha256(code)) {
      throw new AppError(400, 'Mã xác minh email không đúng hoặc đã hết hạn');
    }
    db.prepare("UPDATE auth_codes SET used_at = datetime('now') WHERE id = ?").run(record.id);
    db.prepare('UPDATE users SET email_verified = 1 WHERE id = ?').run(req.user!.id);
    res.json({ ok: true, emailVerified: true });
  } catch (err) {
    next(err);
  }
});

// Forgot & Reset Password
authRouter.post('/forgot-password', authLimiter, (req, res, next) => {
  try {
    const email = z.string().email().toLowerCase().parse(req.body?.email);
    const db = getDb();
    const user = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(email) as { id: string } | undefined;
    let devOtp: string | undefined;
    if (user) {
      const otp = generateNumericOtp(6);
      db.prepare(`
        INSERT INTO auth_codes (id, user_id, target, purpose, code_hash, expires_at)
        VALUES (?, ?, ?, 'password_reset', ?, datetime('now', '+15 minutes'))
      `).run(uuid(), user.id, email, sha256(otp));
      if (!config.isProd) {
        devOtp = otp;
        log('info', 'Dev password reset OTP generated', { email, otp });
      }
    }
    res.json({
      ok: true,
      message: 'Nếu email tồn tại trong hệ thống, mã OTP đặt lại mật khẩu đã được gửi.',
      ...(devOtp ? { devOtp } : {}),
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/reset-password', authLimiter, async (req, res, next) => {
  try {
    const input = z
      .object({
        email: z.string().email().toLowerCase(),
        code: z.string().length(6),
        newPassword: z.string().min(8).max(128),
      })
      .parse(req.body);
    const db = getDb();
    const record = db
      .prepare(
        `SELECT * FROM auth_codes
         WHERE target = ? AND purpose = 'password_reset' AND used_at IS NULL AND expires_at > datetime('now')
         ORDER BY created_at DESC LIMIT 1`,
      )
      .get(input.email) as any;
    if (!record || record.code_hash !== sha256(input.code)) {
      throw new AppError(400, 'Mã OTP không đúng hoặc đã hết hạn');
    }
    const newHash = await hashPassword(input.newPassword);
    db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(
      newHash,
      record.user_id,
    );
    db.prepare("UPDATE auth_codes SET used_at = datetime('now') WHERE id = ?").run(record.id);
    db.prepare('UPDATE user_sessions SET is_revoked = 1 WHERE user_id = ?').run(record.user_id);
    writeAuditLog({ actorId: record.user_id, action: 'auth.password_reset', targetType: 'user', targetId: record.user_id });
    res.json({ ok: true, message: 'Đặt lại mật khẩu thành công. Vui lòng đăng nhập lại.' });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/change-password', requireAuth, authLimiter, async (req, res, next) => {
  try {
    const input = z
      .object({
        currentPassword: z.string().min(1),
        newPassword: z.string().min(8).max(128),
      })
      .parse(req.body);
    const db = getDb();
    const user = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as {
      password_hash: string;
    };
    const ok = await verifyPassword(input.currentPassword, user.password_hash);
    if (!ok) throw new AppError(400, 'Mật khẩu hiện tại không chính xác');
    const newHash = await hashPassword(input.newPassword);
    db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(
      newHash,
      req.user!.id,
    );
    // Revoke all other sessions on password change
    db.prepare('UPDATE user_sessions SET is_revoked = 1 WHERE user_id = ? AND id != ?').run(
      req.user!.id,
      req.user!.sessionId,
    );
    writeAuditLog({ actorId: req.user!.id, action: 'auth.password_changed', targetType: 'user', targetId: req.user!.id });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// 2FA TOTP Setup & Enable/Disable
authRouter.post('/2fa/setup', requireAuth, (req, res) => {
  const db = getDb();
  const secret = generateTotpSecret();
  db.prepare('UPDATE users SET two_factor_secret = ? WHERE id = ?').run(secret, req.user!.id);
  const currentCode = !config.isProd ? computeTotpCode(secret) : undefined;
  res.json({ secret, ...(currentCode ? { devCurrentCode: currentCode } : {}) });
});

authRouter.post('/2fa/enable', requireAuth, authLimiter, (req, res, next) => {
  try {
    const code = z.string().length(6).parse(req.body?.code);
    const db = getDb();
    const row = db.prepare('SELECT two_factor_secret FROM users WHERE id = ?').get(req.user!.id) as {
      two_factor_secret: string | null;
    };
    if (!row?.two_factor_secret || !verifyTotpCode(row.two_factor_secret, code)) {
      throw new AppError(400, 'Mã xác thực 2FA không hợp lệ');
    }
    db.prepare('UPDATE users SET two_factor_enabled = 1 WHERE id = ?').run(req.user!.id);
    writeAuditLog({ actorId: req.user!.id, action: 'auth.2fa_enabled', targetType: 'user', targetId: req.user!.id });
    res.json({ ok: true, twoFactorEnabled: true });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/2fa/disable', requireAuth, authLimiter, async (req, res, next) => {
  try {
    const password = z.string().min(1, 'Vui lòng nhập mật khẩu để tắt 2FA').parse(req.body?.password);
    const db = getDb();
    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as {
      password_hash: string;
    };
    const ok = await verifyPassword(password, row.password_hash);
    if (!ok) throw new AppError(400, 'Mật khẩu xác nhận không chính xác');
    db.prepare('UPDATE users SET two_factor_enabled = 0, two_factor_secret = NULL WHERE id = ?').run(req.user!.id);
    writeAuditLog({ actorId: req.user!.id, action: 'auth.2fa_disabled', targetType: 'user', targetId: req.user!.id });
    res.json({ ok: true, twoFactorEnabled: false });
  } catch (err) {
    next(err);
  }
});

// Sessions & Remote Logout
authRouter.get('/sessions', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, device_name, ip_address, user_agent, last_active_at, created_at
       FROM user_sessions
       WHERE user_id = ? AND is_revoked = 0 AND expires_at > datetime('now')
       ORDER BY last_active_at DESC`,
    )
    .all(req.user!.id) as any[];
  res.json({
    sessions: rows.map((r) => ({
      id: r.id,
      deviceName: r.device_name,
      ipAddress: r.ip_address,
      userAgent: r.user_agent,
      lastActiveAt: r.last_active_at,
      createdAt: r.created_at,
      isCurrent: r.id === req.user!.sessionId,
    })),
  });
});

authRouter.delete('/sessions/:sessionId', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('UPDATE user_sessions SET is_revoked = 1 WHERE id = ? AND user_id = ?').run(
    String(req.params.sessionId),
    req.user!.id,
  );
  res.json({ ok: true });
});

// Privacy settings
authRouter.patch('/privacy', requireAuth, (req, res, next) => {
  try {
    const input = z
      .object({
        showOnlineStatus: z.boolean().optional(),
        showLiveHistory: z.boolean().optional(),
        showSupporterRank: z.boolean().optional(),
        defaultPostPrivacy: z.enum(['public', 'friends', 'only_me']).optional(),
      })
      .parse(req.body);
    const db = getDb();
    if (input.showOnlineStatus !== undefined) {
      db.prepare('UPDATE users SET show_online_status = ? WHERE id = ?').run(input.showOnlineStatus ? 1 : 0, req.user!.id);
    }
    if (input.showLiveHistory !== undefined) {
      db.prepare('UPDATE users SET show_live_history = ? WHERE id = ?').run(input.showLiveHistory ? 1 : 0, req.user!.id);
    }
    if (input.showSupporterRank !== undefined) {
      db.prepare('UPDATE users SET show_supporter_rank = ? WHERE id = ?').run(input.showSupporterRank ? 1 : 0, req.user!.id);
    }
    if (input.defaultPostPrivacy !== undefined) {
      db.prepare('UPDATE users SET default_post_privacy = ? WHERE id = ?').run(input.defaultPostPrivacy, req.user!.id);
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Personal data export
authRouter.get('/export-data', requireAuth, (req, res) => {
  const db = getDb();
  const userId = req.user!.id;
  const profile = db
    .prepare('SELECT id, username, email, phone, display_name, bio, location, created_at FROM users WHERE id = ?')
    .get(userId);
  const posts = db.prepare('SELECT id, content, privacy, created_at FROM posts WHERE author_id = ?').all(userId);
  const comments = db.prepare('SELECT id, post_id, content, created_at FROM comments WHERE author_id = ?').all(userId);
  const ledger = db
    .prepare('SELECT id, type, amount_coins, balance_after, description, created_at FROM wallet_ledger WHERE user_id = ?')
    .all(userId);

  writeAuditLog({ actorId: userId, action: 'auth.export_data', targetType: 'user', targetId: userId });
  res.json({ exportedAt: new Date().toISOString(), profile, posts, comments, walletLedger: ledger });
});

// Deactivate & Delete account
authRouter.post('/deactivate', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare("UPDATE users SET status = 'deactivated', updated_at = datetime('now') WHERE id = ?").run(req.user!.id);
  db.prepare('UPDATE user_sessions SET is_revoked = 1 WHERE user_id = ?').run(req.user!.id);
  writeAuditLog({ actorId: req.user!.id, action: 'auth.deactivate', targetType: 'user', targetId: req.user!.id });
  res.json({ ok: true });
});

authRouter.delete('/account', requireAuth, async (req, res, next) => {
  try {
    const password = z.string().min(1).parse(req.body?.password);
    const db = getDb();
    const user = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as {
      password_hash: string;
    };
    const ok = await verifyPassword(password, user.password_hash);
    if (!ok) throw new AppError(400, 'Mật khẩu xác nhận không chính xác');

    db.prepare("UPDATE users SET status = 'deleted', email = id || '@deleted.vtop', updated_at = datetime('now') WHERE id = ?").run(
      req.user!.id,
    );
    db.prepare('UPDATE user_sessions SET is_revoked = 1 WHERE user_id = ?').run(req.user!.id);
    writeAuditLog({ actorId: req.user!.id, action: 'auth.delete_account', targetType: 'user', targetId: req.user!.id });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
