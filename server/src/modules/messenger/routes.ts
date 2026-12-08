import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuid } from 'uuid';
import { getDb } from '../../db/index.js';
import { requireAuth } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { areFriends, isBlockedBetween, mapUserSummary } from '../../utils/userMapper.js';
import { emitToConversation, emitToUser } from '../../realtime/hub.js';
import { createNotification } from '../../utils/audit.js';
import type { ConversationItem, MessageItem } from '@vtop/shared';

export const messengerRouter = Router();

function hydrateMessage(r: any): MessageItem {
  const db = getDb();
  const sender = db
    .prepare('SELECT id, username, display_name, avatar_url, verified, role, show_online_status, last_seen_at FROM users WHERE id = ?')
    .get(r.sender_id) as any;

  let replyPreview: MessageItem['replyPreview'] = null;
  if (r.reply_to_id) {
    const rep = db
      .prepare('SELECT m.id, m.content, u.display_name FROM messages m JOIN users u ON u.id = m.sender_id WHERE m.id = ?')
      .get(r.reply_to_id) as any;
    if (rep) {
      replyPreview = { id: rep.id, senderName: rep.display_name, content: rep.content.slice(0, 80) };
    }
  }

  let reactions: Array<{ userId: string; emoji: string }> = [];
  let readBy: string[] = [];
  try {
    reactions = JSON.parse(r.reactions_json || '[]');
    readBy = JSON.parse(r.read_by_json || '[]');
  } catch {
    // ignore
  }

  return {
    id: r.id,
    clientMessageId: r.client_message_id || null,
    conversationId: r.conversation_id,
    sender: mapUserSummary(sender),
    type: r.type,
    content: r.is_recalled ? 'Tin nhắn đã được thu hồi' : r.content,
    mediaUrl: r.is_recalled ? null : r.media_url || null,
    mediaName: r.is_recalled ? null : r.media_name || null,
    replyToId: r.reply_to_id || null,
    replyPreview,
    reactions,
    isEdited: Boolean(r.is_edited),
    isRecalled: Boolean(r.is_recalled),
    isPinned: Boolean(r.is_pinned),
    deliveredAt: r.delivered_at || null,
    readBy,
    createdAt: r.created_at,
  };
}

// List conversations + total unread count
messengerRouter.get('/conversations', requireAuth, (req, res) => {
  const db = getDb();
  const me = req.user!.id;
  const includeArchived = req.query.archived === 'true';
  const requestsOnly = req.query.requests === 'true';

  const memberships = db
    .prepare(
      `SELECT cm.*, c.type, c.name, c.avatar_url, c.updated_at
       FROM conversation_members cm
       JOIN conversations c ON c.id = cm.conversation_id
       WHERE cm.user_id = ? AND cm.is_archived = ? AND cm.is_request = ?
       ORDER BY cm.is_pinned DESC, c.updated_at DESC`,
    )
    .all(me, includeArchived ? 1 : 0, requestsOnly ? 1 : 0) as any[];

  const conversations: ConversationItem[] = memberships.map((m) => {
    const participants = db
      .prepare(
        `SELECT u.id, u.username, u.display_name, u.avatar_url, u.verified, u.role, u.show_online_status, u.last_seen_at
         FROM conversation_members cm
         JOIN users u ON u.id = cm.user_id
         WHERE cm.conversation_id = ?`,
      )
      .all(m.conversation_id) as any[];

    const lastMsgRow = db
      .prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(m.conversation_id);

    const unreadCount = (
      db
        .prepare(
          `SELECT COUNT(*) as c FROM messages
           WHERE conversation_id = ? AND sender_id != ?
             AND (? IS NULL OR created_at > ?)`,
        )
        .get(m.conversation_id, me, m.last_read_at, m.last_read_at) as { c: number }
    ).c;

    return {
      id: m.conversation_id,
      type: m.type,
      name: m.name,
      avatarUrl: m.avatar_url,
      participants: participants.map((p) => mapUserSummary(p)),
      lastMessage: lastMsgRow ? hydrateMessage(lastMsgRow) : null,
      unreadCount: m.marked_unread ? Math.max(unreadCount, 1) : unreadCount,
      isPinned: Boolean(m.is_pinned),
      isArchived: Boolean(m.is_archived),
      isMuted: Boolean(m.is_muted),
      isRequest: Boolean(m.is_request),
      updatedAt: m.updated_at,
    };
  });

  const totalUnread = conversations.reduce((sum, c) => sum + c.unreadCount, 0);
  res.json({ conversations, totalUnread });
});

// Create or get 1v1 / group conversation
messengerRouter.post('/conversations', requireAuth, (req, res, next) => {
  try {
    const input = z
      .object({
        type: z.enum(['direct', 'group']).default('direct'),
        participantIds: z.array(z.string().min(1)).min(1).max(50),
        name: z.string().trim().max(80).nullable().optional(),
      })
      .parse(req.body);

    const db = getDb();
    const me = req.user!.id;
    const uniqueOthers = Array.from(new Set(input.participantIds.filter((id) => id !== me)));
    if (uniqueOthers.length === 0) throw new AppError(400, 'Cần chọn ít nhất 1 người tham gia');

    if (input.type === 'direct') {
      const targetId = uniqueOthers[0];
      if (isBlockedBetween(me, targetId)) throw new AppError(403, 'Không thể nhắn tin với người dùng này');

      // Reuse existing direct conversation
      const existing = db
        .prepare(
          `SELECT c.id FROM conversations c
           JOIN conversation_members m1 ON m1.conversation_id = c.id AND m1.user_id = ?
           JOIN conversation_members m2 ON m2.conversation_id = c.id AND m2.user_id = ?
           WHERE c.type = 'direct'
           LIMIT 1`,
        )
        .get(me, targetId) as { id: string } | undefined;

      if (existing) {
        res.json({ conversationId: existing.id });
        return;
      }

      const convId = uuid();
      const isFriend = areFriends(me, targetId);
      db.prepare(`INSERT INTO conversations (id, type, created_by) VALUES (?, 'direct', ?)`).run(convId, me);
      db.prepare(`INSERT INTO conversation_members (conversation_id, user_id, role, is_request) VALUES (?, ?, 'admin', 0)`).run(
        convId,
        me,
      );
      db.prepare(`INSERT INTO conversation_members (conversation_id, user_id, role, is_request) VALUES (?, ?, 'member', ?)`).run(
        convId,
        targetId,
        isFriend ? 0 : 1,
      );
      res.status(201).json({ conversationId: convId });
      return;
    }

    // Group chat
    const convId = uuid();
    db.prepare(`INSERT INTO conversations (id, type, name, created_by) VALUES (?, 'group', ?, ?)`).run(
      convId,
      input.name || 'Nhóm trò chuyện mới',
      me,
    );
    db.prepare(`INSERT INTO conversation_members (conversation_id, user_id, role) VALUES (?, ?, 'admin')`).run(convId, me);
    for (const uid of uniqueOthers) {
      db.prepare(`INSERT OR IGNORE INTO conversation_members (conversation_id, user_id, role) VALUES (?, ?, 'member')`).run(
        convId,
        uid,
      );
    }
    res.status(201).json({ conversationId: convId });
  } catch (err) {
    next(err);
  }
});

// Get messages in conversation
messengerRouter.get('/conversations/:convId/messages', requireAuth, (req, res, next) => {
  try {
    const db = getDb();
    const me = req.user!.id;
    const member = db
      .prepare('SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?')
      .get(String(req.params.convId), me);
    if (!member) throw new AppError(403, 'Bạn không thuộc cuộc trò chuyện này');

    const q = (req.query.q as string | undefined)?.trim();
    const limit = Math.min(Math.max(Number(req.query.limit || 50), 1), 100);
    const rows = q
      ? (db
          .prepare('SELECT * FROM messages WHERE conversation_id = ? AND content LIKE ? ORDER BY created_at ASC LIMIT ?')
          .all(String(req.params.convId), `%${q}%`, limit) as any[])
      : (db
          .prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC LIMIT ?')
          .all(String(req.params.convId), limit) as any[]);

    // Mark read
    db.prepare(
      "UPDATE conversation_members SET last_read_at = datetime('now'), marked_unread = 0, is_request = 0 WHERE conversation_id = ? AND user_id = ?",
    ).run(String(req.params.convId), me);
    emitToConversation(String(req.params.convId), 'chat:read', {
      conversationId: String(req.params.convId),
      userId: me,
      readAt: new Date().toISOString(),
    });

    res.json({ messages: rows.map(hydrateMessage) });
  } catch (err) {
    next(err);
  }
});

// Send message (with clientMessageId deduplication)
messengerRouter.post('/conversations/:convId/messages', requireAuth, (req, res, next) => {
  try {
    const input = z
      .object({
        clientMessageId: z.string().max(100).optional(),
        type: z.enum(['text', 'image', 'video', 'file', 'voice', 'sticker', 'gif']).default('text'),
        content: z.string().max(4000).default(''),
        mediaUrl: z.string().nullable().optional(),
        mediaName: z.string().nullable().optional(),
        replyToId: z.string().nullable().optional(),
      })
      .parse(req.body);

    const db = getDb();
    const me = req.user!.id;
    const convId = String(req.params.convId);
    const member = db
      .prepare('SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?')
      .get(convId, me);
    if (!member) throw new AppError(403, 'Bạn không thuộc cuộc trò chuyện này');

    if (!input.content.trim() && !input.mediaUrl) {
      throw new AppError(400, 'Tin nhắn không được để trống');
    }

    // Deduplicate if client retries with same clientMessageId
    if (input.clientMessageId) {
      const dup = db
        .prepare('SELECT * FROM messages WHERE conversation_id = ? AND sender_id = ? AND client_message_id = ?')
        .get(convId, me, input.clientMessageId);
      if (dup) {
        res.json({ message: hydrateMessage(dup), deduplicated: true });
        return;
      }
    }

    const msgId = uuid();
    db.prepare(`
      INSERT INTO messages (id, client_message_id, conversation_id, sender_id, type, content, media_url, media_name, reply_to_id, read_by_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      msgId,
      input.clientMessageId || null,
      convId,
      me,
      input.type,
      input.content.trim(),
      input.mediaUrl || null,
      input.mediaName || null,
      input.replyToId || null,
      JSON.stringify([me]),
    );
    db.prepare("UPDATE conversations SET updated_at = datetime('now') WHERE id = ?").run(convId);
    db.prepare("UPDATE conversation_members SET last_read_at = datetime('now') WHERE conversation_id = ? AND user_id = ?").run(
      convId,
      me,
    );

    const row = db.prepare('SELECT * FROM messages WHERE id = ?').get(msgId);
    const hydrated = hydrateMessage(row);

    emitToConversation(convId, 'chat:message', hydrated);

    // Notify other participants
    const others = db
      .prepare('SELECT user_id, is_muted FROM conversation_members WHERE conversation_id = ? AND user_id != ?')
      .all(convId, me) as Array<{ user_id: string; is_muted: number }>;
    for (const o of others) {
      emitToUser(o.user_id, 'chat:message', hydrated);
      if (!o.is_muted) {
        const nid = createNotification({
          userId: o.user_id,
          actorId: me,
          type: 'message',
          title: hydrated.sender.displayName,
          body: input.type === 'text' ? input.content.slice(0, 80) : `[${input.type}]`,
          linkUrl: `/messages/${convId}`,
        });
        if (nid) emitToUser(o.user_id, 'notification:new', { id: nid });
      }
    }

    res.status(201).json({ message: hydrated });
  } catch (err) {
    next(err);
  }
});

// Message actions: edit, recall, react, pin
messengerRouter.patch('/messages/:msgId', requireAuth, (req, res, next) => {
  try {
    const content = z.string().trim().min(1).max(4000).parse(req.body?.content);
    const db = getDb();
    const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(String(req.params.msgId)) as any;
    if (!msg) throw new AppError(404, 'Không tìm thấy tin nhắn');
    if (msg.sender_id !== req.user!.id) throw new AppError(403, 'Chỉ người gửi mới có thể chỉnh sửa');
    db.prepare('UPDATE messages SET content = ?, is_edited = 1 WHERE id = ?').run(content, msg.id);
    const updated = hydrateMessage(db.prepare('SELECT * FROM messages WHERE id = ?').get(msg.id));
    emitToConversation(msg.conversation_id, 'chat:updated', updated);
    res.json({ message: updated });
  } catch (err) {
    next(err);
  }
});

messengerRouter.post('/messages/:msgId/recall', requireAuth, (req, res, next) => {
  try {
    const db = getDb();
    const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(String(req.params.msgId)) as any;
    if (!msg) throw new AppError(404, 'Không tìm thấy tin nhắn');
    if (msg.sender_id !== req.user!.id) throw new AppError(403, 'Chỉ người gửi mới có thể thu hồi');
    db.prepare('UPDATE messages SET is_recalled = 1 WHERE id = ?').run(msg.id);
    const updated = hydrateMessage(db.prepare('SELECT * FROM messages WHERE id = ?').get(msg.id));
    emitToConversation(msg.conversation_id, 'chat:recalled', updated);
    res.json({ message: updated });
  } catch (err) {
    next(err);
  }
});

messengerRouter.post('/messages/:msgId/react', requireAuth, (req, res, next) => {
  try {
    const emoji = z.string().min(1).max(12).parse(req.body?.emoji);
    const db = getDb();
    const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(String(req.params.msgId)) as any;
    if (!msg) throw new AppError(404, 'Không tìm thấy tin nhắn');
    let reactions: Array<{ userId: string; emoji: string }> = [];
    try {
      reactions = JSON.parse(msg.reactions_json || '[]');
    } catch {
      reactions = [];
    }
    const idx = reactions.findIndex((r) => r.userId === req.user!.id && r.emoji === emoji);
    if (idx >= 0) reactions.splice(idx, 1);
    else reactions.push({ userId: req.user!.id, emoji });

    db.prepare('UPDATE messages SET reactions_json = ? WHERE id = ?').run(JSON.stringify(reactions), msg.id);
    const updated = hydrateMessage(db.prepare('SELECT * FROM messages WHERE id = ?').get(msg.id));
    emitToConversation(msg.conversation_id, 'chat:reaction', updated);
    res.json({ message: updated });
  } catch (err) {
    next(err);
  }
});

messengerRouter.post('/messages/:msgId/pin', requireAuth, (req, res) => {
  const db = getDb();
  const msg = db.prepare('SELECT id, conversation_id, is_pinned FROM messages WHERE id = ?').get(String(req.params.msgId)) as any;
  if (msg) {
    db.prepare('UPDATE messages SET is_pinned = ? WHERE id = ?').run(msg.is_pinned ? 0 : 1, msg.id);
  }
  res.json({ ok: true });
});

// Conversation preferences (pin, archive, mute, mark unread, accept request)
messengerRouter.patch('/conversations/:convId', requireAuth, (req, res, next) => {
  try {
    const input = z
      .object({
        isPinned: z.boolean().optional(),
        isArchived: z.boolean().optional(),
        isMuted: z.boolean().optional(),
        markedUnread: z.boolean().optional(),
        acceptRequest: z.boolean().optional(),
      })
      .parse(req.body);
    const db = getDb();
    if (input.isPinned !== undefined) {
      db.prepare('UPDATE conversation_members SET is_pinned = ? WHERE conversation_id = ? AND user_id = ?').run(
        input.isPinned ? 1 : 0,
        String(req.params.convId),
        req.user!.id,
      );
    }
    if (input.isArchived !== undefined) {
      db.prepare('UPDATE conversation_members SET is_archived = ? WHERE conversation_id = ? AND user_id = ?').run(
        input.isArchived ? 1 : 0,
        String(req.params.convId),
        req.user!.id,
      );
    }
    if (input.isMuted !== undefined) {
      db.prepare('UPDATE conversation_members SET is_muted = ? WHERE conversation_id = ? AND user_id = ?').run(
        input.isMuted ? 1 : 0,
        String(req.params.convId),
        req.user!.id,
      );
    }
    if (input.markedUnread !== undefined) {
      db.prepare('UPDATE conversation_members SET marked_unread = ? WHERE conversation_id = ? AND user_id = ?').run(
        input.markedUnread ? 1 : 0,
        String(req.params.convId),
        req.user!.id,
      );
    }
    if (input.acceptRequest) {
      db.prepare('UPDATE conversation_members SET is_request = 0 WHERE conversation_id = ? AND user_id = ?').run(
        String(req.params.convId),
        req.user!.id,
      );
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Mark all conversations as read
messengerRouter.post('/read-all', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare(
    "UPDATE conversation_members SET last_read_at = datetime('now'), marked_unread = 0 WHERE user_id = ? AND is_request = 0",
  ).run(req.user!.id);
  res.json({ ok: true });
});

// Call logs
messengerRouter.get('/calls', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM call_logs WHERE caller_id = ? OR callee_id = ? ORDER BY started_at DESC LIMIT 50')
    .all(req.user!.id, req.user!.id);
  res.json({ calls: rows });
});

messengerRouter.post('/calls', requireAuth, (req, res, next) => {
  try {
    const input = z
      .object({
        conversationId: z.string().nullable().optional(),
        calleeId: z.string().min(1),
        callType: z.enum(['audio', 'video', 'group']).default('audio'),
      })
      .parse(req.body);
    const db = getDb();
    const id = uuid();
    db.prepare(`INSERT INTO call_logs (id, conversation_id, caller_id, callee_id, call_type) VALUES (?, ?, ?, ?, ?)`).run(
      id,
      input.conversationId || null,
      req.user!.id,
      input.calleeId,
      input.callType,
    );
    res.status(201).json({ callId: id });
  } catch (err) {
    next(err);
  }
});
