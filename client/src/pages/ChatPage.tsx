import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ImagePlus, Phone, Pin, Reply, RotateCcw, Send, Video } from 'lucide-react';
import type { ConversationItem, MessageItem } from '@vtop/shared';
import { AppShell } from '../components/layout/AppShell';
import { Avatar, IconButton, LoadingIndicator } from '../components/ui';
import { apiRequest, generateIdempotencyKey, uploadFiles } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import { formatRelativeTime } from '../lib/format';

export function ChatPage() {
  const { convId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { socket, refreshBadges } = useSocket();
  const { showToast } = useToast();
  const [conv, setConv] = useState<ConversationItem | null>(null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<MessageItem | null>(null);
  const [typingUser, setTypingUser] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const load = async () => {
    if (!convId) return;
    try {
      const [cRes, mRes] = await Promise.all([
        apiRequest<{ conversations: ConversationItem[] }>('/messenger/conversations', { skipDedup: true }),
        apiRequest<{ messages: MessageItem[] }>(`/messenger/conversations/${convId}/messages`, { skipDedup: true }),
      ]);
      setConv(cRes.conversations.find((c) => c.id === convId) || null);
      setMessages(mRes.messages);
      refreshBadges();
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    if (!socket || !convId) return;
    socket.emit('chat:join', convId);

    const onNew = (msg: MessageItem) => {
      if (msg.conversationId !== convId) return;
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    };
    const onUpdated = (msg: MessageItem) => {
      if (msg.conversationId !== convId) return;
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? msg : m)));
    };
    const onTyping = (p: { conversationId: string; userId: string; isTyping: boolean }) => {
      if (p.conversationId === convId && p.userId !== user?.id) {
        setTypingUser(p.isTyping);
      }
    };

    socket.on('chat:message', onNew);
    socket.on('chat:updated', onUpdated);
    socket.on('chat:recalled', onUpdated);
    socket.on('chat:reaction', onUpdated);
    socket.on('chat:typing', onTyping);

    return () => {
      socket.emit('chat:leave', convId);
      socket.off('chat:message', onNew);
      socket.off('chat:updated', onUpdated);
      socket.off('chat:recalled', onUpdated);
      socket.off('chat:reaction', onUpdated);
      socket.off('chat:typing', onTyping);
    };
  }, [convId, socket]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const sendMessage = async (e?: React.FormEvent, media?: { url: string; type: string; originalName: string }) => {
    e?.preventDefault();
    if (!convId || (!text.trim() && !media)) return;
    const clientMessageId = generateIdempotencyKey('msg');
    const contentToSend = text.trim();
    setText('');
    socket?.emit('chat:typing', { conversationId: convId, isTyping: false });

    try {
      const res = await apiRequest<{ message: MessageItem }>(`/messenger/conversations/${convId}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          clientMessageId,
          type: media ? (media.type === 'video' ? 'video' : media.type === 'image' ? 'image' : 'file') : 'text',
          content: contentToSend,
          mediaUrl: media?.url || null,
          mediaName: media?.originalName || null,
          replyToId: replyTo?.id || null,
        }),
      });
      setReplyTo(null);
      setMessages((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]));
    } catch (err: any) {
      showToast(err.message || 'Gửi tin nhắn thất bại', 'error');
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.length) return;
    try {
      const files = await uploadFiles(e.target.files);
      for (const f of files) {
        await sendMessage(undefined, f);
      }
    } catch (err: any) {
      showToast(err.message || 'Gửi tệp thất bại', 'error');
    }
  };

  const other = conv?.participants.find((p) => p.id !== user?.id);
  const title = conv?.type === 'group' ? conv.name || 'Nhóm' : other?.displayName || 'Trò chuyện';

  const startCall = async (callType: 'audio' | 'video') => {
    if (!other || !user) return;
    const res = await apiRequest<{ callId: string }>('/messenger/calls', {
      method: 'POST',
      body: JSON.stringify({ conversationId: convId, calleeId: other.id, callType }),
    });
    socket?.emit('call:invite', {
      targetUserId: other.id,
      callId: res.callId,
      callType,
      callerName: user.displayName,
      callerAvatar: user.avatarUrl,
    });
    showToast(`Đang gọi ${callType === 'video' ? 'video' : 'thoại'} cho ${other.displayName}...`, 'info');
  };

  return (
    <AppShell hideHeader hideBottomNav>
      {/* Chat Header */}
      <header className="sticky top-0 z-30 vtop-surface border-b vtop-border px-2 h-[58px] flex items-center justify-between">
        <div className="flex items-center gap-2 min-w-0">
          <IconButton label="Quay lại" onClick={() => navigate('/messages')}>
            <ArrowLeft className="w-5 h-5" />
          </IconButton>
          <Avatar src={other?.avatarUrl} name={title} size="sm" isOnline={other?.isOnline} />
          <div className="min-w-0">
            <div className="text-[16px] font-bold truncate">{title}</div>
            <div className="text-[12px] vtop-muted">{typingUser ? 'Đang nhập...' : other?.isOnline ? 'Đang hoạt động' : 'Ngoại tuyến'}</div>
          </div>
        </div>
        {other && (
          <div className="flex items-center gap-1">
            <IconButton label="Gọi thoại" onClick={() => startCall('audio')}>
              <Phone className="w-5 h-5 text-[#1877F2]" />
            </IconButton>
            <IconButton label="Gọi video" onClick={() => startCall('video')}>
              <Video className="w-5 h-5 text-[#1877F2]" />
            </IconButton>
          </div>
        )}
      </header>

      {/* Messages Stream */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {loading ? (
          <LoadingIndicator />
        ) : (
          messages.map((m) => {
            const mine = m.sender.id === user?.id;
            return (
              <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                <div className={`flex items-end gap-2 max-w-[82%] ${mine ? 'flex-row-reverse' : ''}`}>
                  {!mine && <Avatar src={m.sender.avatarUrl} name={m.sender.displayName} size="xs" />}
                  <div
                    className={`px-3.5 py-2.5 rounded-2xl text-[16px] leading-snug break-words ${
                      m.isRecalled
                        ? 'vtop-surface-2 italic vtop-muted'
                        : mine
                          ? 'bg-[#1877F2] text-white'
                          : 'vtop-surface border vtop-border'
                    }`}
                  >
                    {m.replyPreview && (
                      <div className="text-[12px] opacity-80 border-l-2 border-current pl-2 mb-1.5">
                        <strong>{m.replyPreview.senderName}:</strong> {m.replyPreview.content}
                      </div>
                    )}
                    {m.mediaUrl && m.type === 'image' && (
                      <img src={m.mediaUrl} alt="" className="max-w-full rounded-lg mb-1.5" />
                    )}
                    {m.mediaUrl && m.type === 'video' && (
                      <video src={m.mediaUrl} controls className="max-w-full rounded-lg mb-1.5" />
                    )}
                    {m.content && <div>{m.content}</div>}
                    {m.reactions.length > 0 && (
                      <div className="mt-1 flex gap-1 text-[13px]">
                        {m.reactions.map((r, i) => (
                          <span key={i}>{r.emoji}</span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 mt-0.5 px-2 text-[11px] vtop-muted">
                  <span>{formatRelativeTime(m.createdAt)}</span>
                  {m.isPinned && <Pin className="w-3 h-3 text-[#1877F2]" />}
                  {!m.isRecalled && (
                    <>
                      <button type="button" onClick={() => setReplyTo(m)} className="cursor-pointer" aria-label="Trả lời">
                        <Reply className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => apiRequest(`/messenger/messages/${m.id}/react`, { method: 'POST', body: JSON.stringify({ emoji: '❤️' }) })}
                        className="cursor-pointer"
                      >
                        ❤️
                      </button>
                      {mine && (
                        <button
                          type="button"
                          onClick={() => apiRequest(`/messenger/messages/${m.id}/recall`, { method: 'POST' })}
                          className="cursor-pointer"
                          aria-label="Thu hồi tin nhắn"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input Bar */}
      <form
        onSubmit={(e) => sendMessage(e)}
        className="sticky bottom-0 vtop-surface border-t vtop-border p-2.5 space-y-1.5"
        style={{ paddingBottom: 'max(10px, var(--safe-bottom))' }}
      >
        {replyTo && (
          <div className="flex items-center justify-between px-3 py-1 rounded-lg vtop-surface-2 text-[13px]">
            <span className="truncate">Đang trả lời: {replyTo.content}</span>
            <button type="button" onClick={() => setReplyTo(null)} className="text-[#1877F2] font-bold cursor-pointer">
              Hủy
            </button>
          </div>
        )}
        <div className="flex items-center gap-2">
          <label className="touch-target rounded-full vtop-surface-2 text-[#1877F2] cursor-pointer">
            <ImagePlus className="w-5 h-5" />
            <input type="file" accept="image/*,video/*,.pdf" className="hidden" onChange={handleUpload} />
          </label>
          <input
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              socket?.emit('chat:typing', { conversationId: convId, isTyping: e.target.value.length > 0 });
            }}
            placeholder="Nhắn tin..."
            className="flex-1 min-h-[44px] px-4 rounded-full vtop-surface-2 text-[16px] outline-none focus:ring-2 focus:ring-[#1877F2]"
          />
          <button
            type="submit"
            disabled={!text.trim()}
            aria-label="Gửi tin nhắn"
            className="touch-target rounded-full bg-[#1877F2] text-white disabled:opacity-40 cursor-pointer"
          >
            <Send className="w-5 h-5" />
          </button>
        </div>
      </form>
    </AppShell>
  );
}
