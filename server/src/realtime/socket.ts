import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { config } from '../config.js';
import { getDb } from '../db/index.js';
import { verifyAccessToken } from '../utils/crypto.js';
import { isBlockedBetween, onlineUserIds } from '../utils/userMapper.js';
import { emitToLiveRoom, emitToUser, getRealViewerCount, liveRoomViewers, setSocketServer } from './hub.js';
import { log } from '../utils/logger.js';

export function initSocketServer(httpServer: HttpServer): Server {
  const io = new Server(httpServer, {
    cors: {
      origin: config.clientOrigin,
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  setSocketServer(io);

  // Authenticate every WebSocket connection
  io.use((socket, next) => {
    const token =
      (socket.handshake.auth?.token as string | undefined) ||
      (socket.handshake.headers.authorization?.replace(/^Bearer\s+/i, '') as string | undefined);
    if (!token) {
      next(new Error('Unauthorized'));
      return;
    }
    try {
      const payload = verifyAccessToken(token);
      const db = getDb();
      const session = db
        .prepare('SELECT id, is_revoked, expires_at FROM user_sessions WHERE id = ? AND user_id = ?')
        .get(payload.sid, payload.sub) as { id: string; is_revoked: number; expires_at: string } | undefined;
      if (!session || session.is_revoked || new Date(session.expires_at).getTime() < Date.now()) {
        next(new Error('Unauthorized'));
        return;
      }
      const user = db
        .prepare("SELECT id, role, status FROM users WHERE id = ? AND status = 'active'")
        .get(payload.sub) as { id: string; role: string; status: string } | undefined;
      if (!user) {
        next(new Error('Unauthorized'));
        return;
      }
      socket.data.userId = user.id;
      socket.data.role = user.role;
      next();
    } catch {
      next(new Error('Unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.data.userId as string;
    socket.join(`user:${userId}`);
    onlineUserIds.add(userId);
    io.emit('presence:online', { userId });

    const db = getDb();
    db.prepare("UPDATE users SET last_seen_at = datetime('now') WHERE id = ?").run(userId);

    // Join conversation rooms the user belongs to
    socket.on('chat:join', (conversationId: string) => {
      const member = db
        .prepare('SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?')
        .get(conversationId, userId);
      if (member) {
        socket.join(`conv:${conversationId}`);
      }
    });

    socket.on('chat:leave', (conversationId: string) => {
      socket.leave(`conv:${conversationId}`);
    });

    socket.on('chat:typing', (payload: { conversationId: string; isTyping: boolean }) => {
      if (!payload?.conversationId) return;
      if (!socket.rooms.has(`conv:${payload.conversationId}`)) return;
      socket.to(`conv:${payload.conversationId}`).emit('chat:typing', {
        conversationId: payload.conversationId,
        userId,
        isTyping: Boolean(payload.isTyping),
      });
    });

    // Per-socket anti-flood throttle state
    let lastHeartAt = 0;
    let lastCallInviteAt = 0;

    // WebRTC Voice/Video Call Signaling (never raw media over WS)
    socket.on('call:invite', (payload: { targetUserId: string; callId: string; callType: 'audio' | 'video'; callerName: string; callerAvatar?: string | null }) => {
      if (!payload?.targetUserId || payload.targetUserId === userId) return;
      const now = Date.now();
      if (now - lastCallInviteAt < 2000) return;
      lastCallInviteAt = now;
      if (isBlockedBetween(userId, payload.targetUserId)) return;
      emitToUser(payload.targetUserId, 'call:incoming', {
        ...payload,
        callerId: userId,
      });
    });

    socket.on('call:accept', (payload: { targetUserId: string; callId: string }) => {
      if (!payload?.targetUserId) return;
      emitToUser(payload.targetUserId, 'call:accepted', { callId: payload.callId, byUserId: userId });
    });

    socket.on('call:reject', (payload: { targetUserId: string; callId: string }) => {
      if (!payload?.targetUserId) return;
      emitToUser(payload.targetUserId, 'call:rejected', { callId: payload.callId, byUserId: userId });
    });

    socket.on('call:end', (payload: { targetUserId: string; callId: string }) => {
      if (!payload?.targetUserId) return;
      emitToUser(payload.targetUserId, 'call:ended', { callId: payload.callId, byUserId: userId });
    });

    socket.on('webrtc:offer', (payload: { targetUserId: string; sdp: unknown; callId?: string; roomId?: string }) => {
      if (!payload?.targetUserId) return;
      emitToUser(payload.targetUserId, 'webrtc:offer', { ...payload, fromUserId: userId });
    });

    socket.on('webrtc:answer', (payload: { targetUserId: string; sdp: unknown; callId?: string; roomId?: string }) => {
      if (!payload?.targetUserId) return;
      emitToUser(payload.targetUserId, 'webrtc:answer', { ...payload, fromUserId: userId });
    });

    socket.on('webrtc:ice-candidate', (payload: { targetUserId: string; candidate: unknown; callId?: string; roomId?: string }) => {
      if (!payload?.targetUserId) return;
      emitToUser(payload.targetUserId, 'webrtc:ice-candidate', { ...payload, fromUserId: userId });
    });

    // Livestream room presence & real viewer count
    socket.on('live:join', (roomId: string) => {
      if (!roomId) return;
      const banned = db
        .prepare("SELECT 1 FROM live_room_roles WHERE room_id = ? AND user_id = ? AND role IN ('banned', 'kicked')")
        .get(roomId, userId);
      if (banned) {
        socket.emit('live:error', { error: 'Bạn đã bị mời khỏi phòng LIVE này' });
        return;
      }
      socket.join(`live:${roomId}`);
      if (!liveRoomViewers.has(roomId)) liveRoomViewers.set(roomId, new Map());
      liveRoomViewers.get(roomId)!.set(socket.id, userId);
      const count = getRealViewerCount(roomId);
      db.prepare(
        'UPDATE live_rooms SET viewer_count = ?, peak_viewer_count = MAX(peak_viewer_count, ?) WHERE id = ?',
      ).run(count, count, roomId);
      emitToLiveRoom(roomId, 'live:viewer_count', { roomId, viewerCount: count });

      // Broadcast VIP / Viewer Entrance Banner
      const viewer = db
        .prepare('SELECT id, username, display_name, avatar_url, verified, user_level FROM users WHERE id = ?')
        .get(userId) as any;
      if (viewer) {
        emitToLiveRoom(roomId, 'live:user_joined', {
          roomId,
          user: {
            id: viewer.id,
            username: viewer.username,
            displayName: viewer.display_name,
            avatarUrl: viewer.avatar_url || null,
            verified: Boolean(viewer.verified),
            userLevel: Number(viewer.user_level || 1),
          },
        });
      }

      // Notify Host & Co-hosts so they initiate real WebRTC video/audio offer to this viewer
      const roomRow = db.prepare('SELECT host_id FROM live_rooms WHERE id = ?').get(roomId) as
        | { host_id: string }
        | undefined;
      if (roomRow && roomRow.host_id !== userId) {
        emitToUser(roomRow.host_id, 'live:viewer_ready', { roomId, viewerId: userId });
      }
      const coHosts = db
        .prepare("SELECT user_id FROM live_room_roles WHERE room_id = ? AND role = 'cohost'")
        .all(roomId) as Array<{ user_id: string }>;
      for (const ch of coHosts) {
        if (ch.user_id !== userId) {
          emitToUser(ch.user_id, 'live:viewer_ready', { roomId, viewerId: userId });
        }
      }
    });

    // Broadcast when a streamer/co-host starts camera so existing viewers can request WebRTC stream
    socket.on('live:broadcaster_ready', (payload: { roomId: string }) => {
      if (!payload?.roomId) return;
      socket.to(`live:${payload.roomId}`).emit('live:broadcaster_ready', {
        roomId: payload.roomId,
        broadcasterId: userId,
      });
    });

    socket.on('live:request_stream', (payload: { roomId: string; broadcasterId: string }) => {
      if (!payload?.roomId || !payload?.broadcasterId) return;
      emitToUser(payload.broadcasterId, 'live:viewer_ready', {
        roomId: payload.roomId,
        viewerId: userId,
      });
    });

    socket.on('live:leave', (roomId: string) => {
      if (!roomId) return;
      socket.leave(`live:${roomId}`);
      const map = liveRoomViewers.get(roomId);
      if (map) {
        map.delete(socket.id);
        const count = getRealViewerCount(roomId);
        db.prepare('UPDATE live_rooms SET viewer_count = ? WHERE id = ?').run(count, roomId);
        emitToLiveRoom(roomId, 'live:viewer_count', { roomId, viewerCount: count });
      }
    });

    socket.on('live:heart', (payload: { roomId: string; count?: number }) => {
      if (!payload?.roomId) return;
      const now = Date.now();
      if (now - lastHeartAt < 200) return;
      lastHeartAt = now;
      const inc = Math.min(Math.max(Number(payload.count || 1), 1), 10);
      const before = db.prepare('SELECT total_hearts FROM live_rooms WHERE id = ?').get(payload.roomId) as
        | { total_hearts: number }
        | undefined;
      db.prepare('UPDATE live_rooms SET total_hearts = total_hearts + ? WHERE id = ?').run(inc, payload.roomId);
      const totalHearts = Number(before?.total_hearts || 0) + inc;
      const milestones = [50, 100, 250, 500, 1000, 5000];
      const hitMilestone = milestones.find((m) => Number(before?.total_hearts || 0) < m && totalHearts >= m) || null;
      emitToLiveRoom(payload.roomId, 'live:heart', {
        roomId: payload.roomId,
        userId,
        count: inc,
        totalHearts,
        milestone: hitMilestone,
      });
    });

    // ── 24/7 Community Voice Lounges WebRTC Mesh Signaling ───────────
    socket.on('voice:join', (payload: { loungeId: string }) => {
      if (!payload?.loungeId) return;
      const prevLounge = (socket.data as any).voiceLoungeId as string | undefined;
      if (prevLounge && prevLounge !== payload.loungeId) {
        socket.leave(`voice:${prevLounge}`);
        socket.to(`voice:${prevLounge}`).emit('voice:peer_left', { loungeId: prevLounge, userId });
      }
      (socket.data as any).voiceLoungeId = payload.loungeId;
      socket.join(`voice:${payload.loungeId}`);
      const me = db.prepare('SELECT display_name FROM users WHERE id = ?').get(userId) as
        | { display_name: string }
        | undefined;
      socket.to(`voice:${payload.loungeId}`).emit('voice:peer_joined', {
        loungeId: payload.loungeId,
        userId,
        displayName: me?.display_name || 'Thành viên',
      });
    });

    socket.on('voice:leave', (payload: { loungeId?: string }) => {
      const loungeId = payload?.loungeId || ((socket.data as any).voiceLoungeId as string | undefined);
      if (!loungeId) return;
      socket.leave(`voice:${loungeId}`);
      if ((socket.data as any).voiceLoungeId === loungeId) {
        delete (socket.data as any).voiceLoungeId;
      }
      socket.to(`voice:${loungeId}`).emit('voice:peer_left', { loungeId, userId });
    });

    socket.on(
      'voice:signal',
      (payload: { targetUserId: string; loungeId: string; type: 'offer' | 'answer' | 'ice'; data: unknown }) => {
        if (!payload?.targetUserId || !payload?.loungeId || !payload?.type) return;
        emitToUser(payload.targetUserId, 'voice:signal', {
          fromUserId: userId,
          loungeId: payload.loungeId,
          type: payload.type,
          data: payload.data,
        });
      }
    );

    socket.on('voice:mute', (payload: { loungeId: string; isMuted: boolean }) => {
      if (!payload?.loungeId) return;
      db.prepare('UPDATE voice_lounge_members SET is_muted = ? WHERE lounge_id = ? AND user_id = ?').run(
        payload.isMuted ? 1 : 0,
        payload.loungeId,
        userId
      );
      io.emit('voice:lounges_updated', { loungeId: payload.loungeId });
    });

    socket.on('disconnect', () => {
      // Remove from voice lounge if connected
      const activeVoiceLounge = (socket.data as any).voiceLoungeId as string | undefined;
      if (activeVoiceLounge) {
        socket.to(`voice:${activeVoiceLounge}`).emit('voice:peer_left', { loungeId: activeVoiceLounge, userId });
        db.prepare('DELETE FROM voice_lounge_members WHERE lounge_id = ? AND user_id = ?').run(
          activeVoiceLounge,
          userId
        );
        io.emit('voice:lounges_updated', { loungeId: activeVoiceLounge });
      }

      // Remove from live rooms
      for (const [roomId, map] of liveRoomViewers.entries()) {
        if (map.delete(socket.id)) {
          const count = getRealViewerCount(roomId);
          db.prepare('UPDATE live_rooms SET viewer_count = ? WHERE id = ?').run(count, roomId);
          emitToLiveRoom(roomId, 'live:viewer_count', { roomId, viewerCount: count });
        }
      }

      // Check if user still has another active socket
      const userRoom = io.sockets.adapter.rooms.get(`user:${userId}`);
      if (!userRoom || userRoom.size === 0) {
        onlineUserIds.delete(userId);
        db.prepare("UPDATE users SET last_seen_at = datetime('now') WHERE id = ?").run(userId);
        io.emit('presence:offline', { userId });
      }
    });
  });

  log('info', 'Socket.IO realtime server initialized');
  return io;
}
