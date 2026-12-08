import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '../.env') });
dotenv.config();

const DEV_ACCESS_SECRET = 'vtop-dev-access-secret-do-not-use-in-prod-32chars';
const DEV_REFRESH_SECRET = 'vtop-dev-refresh-secret-do-not-use-in-prod-32chars';
const DEV_WEBHOOK_SECRET = 'vtop-dev-webhook-hmac-secret-32chars';

const isProd = process.env.NODE_ENV === 'production';

function resolveSecret(envKey: string, devFallback: string): string {
  const val = (process.env[envKey] || '').trim();
  if (isProd) {
    if (!val || val.length < 32 || val === devFallback) {
      throw new Error(
        `[SECURITY] Missing or weak ${envKey} in production. Must be at least 32 characters and not a default dev secret.`,
      );
    }
    return val;
  }
  return val || devFallback;
}

export const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd,
  port: Number(process.env.PORT || 4000),
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  appUrl: process.env.APP_URL || 'http://localhost:5173',
  sqlitePath: process.env.SQLITE_PATH
    ? path.resolve(process.cwd(), process.env.SQLITE_PATH)
    : path.resolve(process.cwd(), 'data/vtop.sqlite'),
  uploadDir: process.env.UPLOAD_DIR
    ? path.resolve(process.cwd(), process.env.UPLOAD_DIR)
    : path.resolve(process.cwd(), 'uploads'),
  maxUploadMb: Number(process.env.MAX_UPLOAD_MB || 50),
  jwtAccessSecret: resolveSecret('JWT_ACCESS_SECRET', DEV_ACCESS_SECRET),
  jwtRefreshSecret: resolveSecret('JWT_REFRESH_SECRET', DEV_REFRESH_SECRET),
  jwtAccessTtl: process.env.JWT_ACCESS_TTL || '15m',
  jwtRefreshTtl: process.env.JWT_REFRESH_TTL || '30d',
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  stunUrls: (process.env.STUN_URLS || 'stun:stun.l.google.com:19302')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  turnUrl: process.env.TURN_URL || '',
  turnUsername: process.env.TURN_USERNAME || '',
  turnCredential: process.env.TURN_CREDENTIAL || '',
  paymentProvider: process.env.PAYMENT_PROVIDER || 'vtop-sandbox',
  paymentWebhookSecret: resolveSecret('PAYMENT_WEBHOOK_SECRET', DEV_WEBHOOK_SECRET),
  enableRealPayouts: process.env.ENABLE_REAL_PAYOUTS === 'true',
  maxDailyCoinSpend: Number(process.env.MAX_DAILY_COIN_SPEND || 1_000_000),
  largeTxConfirmThreshold: Number(process.env.LARGE_TX_CONFIRM_THRESHOLD || 10_000),
};
