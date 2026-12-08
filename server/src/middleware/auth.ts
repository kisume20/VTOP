import type { NextFunction, Request, Response } from 'express';
import { getDb } from '../db/index.js';
import { verifyAccessToken } from '../utils/crypto.js';
import type { UserRole } from '@vtop/shared';

export interface AuthUser {
  id: string;
  role: UserRole;
  sessionId: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

function extractToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  if (req.cookies?.vtop_access) {
    return String(req.cookies.vtop_access);
  }
  return null;
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ error: 'Vui lòng đăng nhập để tiếp tục' });
    return;
  }
  try {
    const payload = verifyAccessToken(token);
    const db = getDb();
    const session = db
      .prepare('SELECT id, is_revoked, expires_at FROM user_sessions WHERE id = ? AND user_id = ?')
      .get(payload.sid, payload.sub) as { id: string; is_revoked: number; expires_at: string } | undefined;

    if (!session || session.is_revoked || new Date(session.expires_at).getTime() < Date.now()) {
      res.status(401).json({ error: 'Phiên đăng nhập đã hết hạn hoặc bị thu hồi' });
      return;
    }

    const user = db
      .prepare('SELECT id, role, status, suspended_until FROM users WHERE id = ?')
      .get(payload.sub) as { id: string; role: UserRole; status: string; suspended_until: string | null } | undefined;

    if (!user || user.status === 'deleted' || user.status === 'banned') {
      res.status(403).json({ error: 'Tài khoản đã bị khóa hoặc không còn hoạt động' });
      return;
    }
    if (user.status === 'suspended' && user.suspended_until && new Date(user.suspended_until).getTime() > Date.now()) {
      res.status(403).json({ error: `Tài khoản đang bị tạm khóa đến ${user.suspended_until}` });
      return;
    }

    req.user = { id: user.id, role: user.role, sessionId: session.id };
    next();
  } catch {
    res.status(401).json({ error: 'Token xác thực không hợp lệ' });
  }
}

export function optionalAuth(req: Request, _res: Response, next: NextFunction): void {
  const token = extractToken(req);
  if (!token) {
    next();
    return;
  }
  try {
    const payload = verifyAccessToken(token);
    const db = getDb();
    const session = db
      .prepare('SELECT id, is_revoked, expires_at FROM user_sessions WHERE id = ? AND user_id = ?')
      .get(payload.sid, payload.sub) as { id: string; is_revoked: number; expires_at: string } | undefined;
    if (!session || session.is_revoked || new Date(session.expires_at).getTime() < Date.now()) {
      next();
      return;
    }
    const user = db
      .prepare("SELECT id, role, status FROM users WHERE id = ? AND status = 'active'")
      .get(payload.sub) as { id: string; role: UserRole; status: string } | undefined;
    if (user) {
      req.user = { id: user.id, role: user.role, sessionId: payload.sid };
    }
  } catch {
    // ignore invalid optional token
  }
  next();
}

export const ROLE_WEIGHT: Record<UserRole, number> = {
  user: 1,
  creator: 2,
  moderator: 3,
  admin: 4,
  super_admin: 5,
};

export function requireRole(minRole: UserRole) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Vui lòng đăng nhập' });
      return;
    }
    if (ROLE_WEIGHT[req.user.role] < ROLE_WEIGHT[minRole]) {
      res.status(403).json({ error: 'Bạn không có quyền thực hiện thao tác này' });
      return;
    }
    next();
  };
}
