import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuid } from 'uuid';
import { getDb } from '../../db/index.js';
import { requireAuth } from '../../middleware/auth.js';
import { writeAuditLog } from '../../utils/audit.js';

export const moderationRouter = Router();

moderationRouter.post('/reports', requireAuth, (req, res, next) => {
  try {
    const input = z
      .object({
        targetType: z.enum(['post', 'comment', 'user', 'message', 'live', 'reel', 'group']),
        targetId: z.string().min(1),
        reason: z.string().trim().min(2).max(120),
        details: z.string().max(1000).optional(),
      })
      .parse(req.body);

    const db = getDb();
    const id = uuid();
    db.prepare(
      `INSERT INTO reports (id, reporter_id, target_type, target_id, reason, details)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(id, req.user!.id, input.targetType, input.targetId, input.reason, input.details || null);

    writeAuditLog({
      actorId: req.user!.id,
      action: 'moderation.report_created',
      targetType: input.targetType,
      targetId: input.targetId,
      metadata: { reason: input.reason },
    });

    res.status(201).json({ id, status: 'open', message: 'Cảm ơn bạn đã báo cáo. Đội ngũ VTOP sẽ xem xét sớm nhất.' });
  } catch (err) {
    next(err);
  }
});

moderationRouter.post('/appeals', requireAuth, (req, res, next) => {
  try {
    const reason = z.string().trim().min(10, 'Vui lòng mô tả lý do khiếu nại chi tiết hơn').max(1500).parse(req.body?.reason);
    const db = getDb();
    const id = uuid();
    db.prepare('INSERT INTO moderation_appeals (id, user_id, reason) VALUES (?, ?, ?)').run(id, req.user!.id, reason);
    res.status(201).json({ id, status: 'pending' });
  } catch (err) {
    next(err);
  }
});
