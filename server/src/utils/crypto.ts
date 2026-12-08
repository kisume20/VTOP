import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import type { UserRole } from '@vtop/shared';

export interface AccessTokenPayload {
  sub: string;
  role: UserRole;
  sid: string;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function signAccessToken(payload: AccessTokenPayload): string {
  return jwt.sign(payload, config.jwtAccessSecret, {
    expiresIn: config.jwtAccessTtl as jwt.SignOptions['expiresIn'],
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  return jwt.verify(token, config.jwtAccessSecret) as AccessTokenPayload;
}

export function signRefreshToken(payload: AccessTokenPayload): string {
  return jwt.sign(payload, config.jwtRefreshSecret, {
    expiresIn: config.jwtRefreshTtl as jwt.SignOptions['expiresIn'],
  });
}

export function verifyRefreshToken(token: string): AccessTokenPayload {
  return jwt.verify(token, config.jwtRefreshSecret) as AccessTokenPayload;
}

export function generateNumericOtp(digits = 6): string {
  const max = 10 ** digits;
  const num = crypto.randomInt(0, max);
  return String(num).padStart(digits, '0');
}

export function generateTotpSecret(): string {
  return crypto.randomBytes(20).toString('hex');
}

export function computeTotpCode(secret: string, windowOffset = 0): string {
  const step = Math.floor(Date.now() / 30_000) + windowOffset;
  const hmac = crypto.createHmac('sha256', secret).update(String(step)).digest();
  const code = (hmac.readUInt32BE(0) & 0x7fffffff) % 1_000_000;
  return String(code).padStart(6, '0');
}

export function verifyTotpCode(secret: string, code: string): boolean {
  const clean = code.trim();
  for (const offset of [-1, 0, 1]) {
    const expected = computeTotpCode(secret, offset);
    if (
      clean.length === expected.length &&
      crypto.timingSafeEqual(Buffer.from(clean), Buffer.from(expected))
    ) {
      return true;
    }
  }
  return false;
}

export function signWebhookPayload(rawPayload: string): string {
  return crypto
    .createHmac('sha256', config.paymentWebhookSecret)
    .update(rawPayload)
    .digest('hex');
}

export function verifyWebhookSignature(rawPayload: string, signature: string): boolean {
  if (!signature) return false;
  const expected = signWebhookPayload(rawPayload);
  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}
