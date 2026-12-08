import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ImagePlus, Maximize2, Minus, Phone, Send, Video, X } from 'lucide-react';
import type { ConversationItem, MessageItem } from '@vtop/shared';
import { useChatDock, type OpenChatWindow } from '../../context/ChatDockContext';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { useToast } from '../../context/ToastContext';
import { apiRequest, generateIdempotencyKey, uploadFiles } from '../../lib/api';
import { Avatar } from '../ui';
import { gsap, prefersReducedMotion } from '../../lib/gsapMotion';

function FloatingChatBox({ win }: { win: OpenChatWindow }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { socket, refreshBadges } = useSocket();
  const { showToast } = useToast();
  const { closeWindow, toggleMinimize } = useChatDock();

  const [conv, setConv] = useState<ConversationItem | null>(null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [text, setText] = useState('');
  const [typing, setTyping] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!boxRef.current || prefersReducedMotion()) return;
    gsap.fromTo(
      boxRef.current,
      { opacity: 0, y: 24, scale: 0.94 },
      { opacity: 1, y: 0, scale: 1, duration: 0.28, ease: 'power3.out', clearProps: 'transform' },
    );
  }, [win.minimized]);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<{ conversations: ConversationItem[] }>('/messenger/conversations', { skipDedup: true }),
      apiRequest<{ messages: MessageItem[] }>(`/messenger/conversations/${win.conversationId}/messages`, {
        skipDedup: true,
      }),
    ])
      .then(([cRes, mRes]) => {
        if (!active) return;
        setConv(cRes.conversations.find((c) => c.id === win.conversationId) || null);
        setMessages(mRes.messages);
        refreshBadges();
      })
      .catch(() => {});

    if (!socket) return;
    socket.emit('chat:join', win.conversationId);

    const onNew = (msg: MessageItem) => {
      if (msg.conversationId !== win.conversationId) return;
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    };
    const onUpdated = (msg: MessageItem) => {
      if (msg.conversationId !== win.conversationId) return;
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? msg : m)));
    };
    const onTyping = (p: { conversationId: string; userId: string; isTyping: boolean }) => {
      if (p.conversationId === win.conversationId && p.userId !== user?.id) setTyping(p.isTyping);
    };

    socket.on('chat:message', onNew);
    socket.on('chat:updated', onUpdated);
    socket.on('chat:recalled', onUpdated);
    socket.on('chat:typing', onTyping);

    return () => {
      active = false;
      socket.emit('chat:leave', win.conversationId);
      socket.off('chat:message', onNew);
      socket.off('chat:updated', onUpdated);
      socket.off('chat:recalled', onUpdated);
      socket.off('chat:typing', onTyping);
    };
  }, [win.conversationId, socket, user?.id]);

  useEffect(() => {
    if (!win.minimized) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, win.minimized]);

  const other = conv?.participants.find((p) => p.id !== user?.id) || conv?.participants[0];
  const title = conv?.type === 'group' ? conv.name || 'Nhóm chat' : other?.displayName || 'Tin nhắn';

  const sendMessage = async (e?: React.FormEvent, media?: { url: string; type: string; originalName: string }) => {
    e?.preventDefault();
    if (!text.trim() && !media) return;
    const contentToSend = text.trim();
    setText('');
    socket?.emit('chat:typing', { conversationId: win.conversationId, isTyping: false });
    try {
      const res = await apiRequest<{ message: MessageItem }>(
        `/messenger/conversations/${win.conversationId}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({
            clientMessageId: generateIdempotencyKey('pop'),
            type: media ? (media.type === 'video' ? 'video' : media.type === 'image' ? 'image' : 'file') : 'text',
            content: contentToSend,
            mediaUrl: media?.url || null,
            mediaName: media?.originalName || null,
          }),
        },
      );
      setMessages((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]));
    } catch (err: any) {
      showToast(err.message || 'Gửi tin nhắn thất bại', 'error');
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.length) return;
    try {
      const files = await uploadFiles(e.target.files);
      for (const f of files) await sendMessage(undefined, f);
    } catch {
      showToast('Gửi tệp thất bại', 'error');
    }
  };

  if (win.minimized) {
    return (
      <div
        ref={boxRef}
        className="pointer-events-auto relative group flex items-center gap-2 px-3 py-2 rounded-full vtop-elevated shadow-2xl cursor-pointer"
        onClick={() => toggleMinimize(win.conversationId)}
      >
        <Avatar src={other?.avatarUrl} name={title} size="sm" isOnline={other?.isOnline} />
        <span className="text-[13px] font-bold max-w-[110px] truncate">{title}</span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            closeWindow(win.conversationId);
          }}
          aria-label="Đóng bong bóng chat"
          className="w-6 h-6 rounded-full hover:bg-white/10 flex items-center justify-center vtop-muted"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div
      ref={boxRef}
      data-testid="floating-chat-popup"
      className="pointer-events-auto fixed sm:static inset-0 sm:inset-auto w-full sm:w-[348px] h-[100dvh] sm:h-[468px] vtop-elevated sm:rounded-t-2xl sm:rounded-b-none flex flex-col shadow-2xl overflow-hidden z-[65]"
    >
      {/* Popup Header */}
      <div className="px-3 py-2.5 border-b vtop-border vtop-surface flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={() => other && navigate(`/profile/${other.username}`)}
          className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
        >
          <Avatar src={other?.avatarUrl} name={title} size="sm" isOnline={other?.isOnline} />
          <div className="min-w-0">
            <div className="text-[14px] font-bold truncate">{title}</div>
            <div className="text-[11px] vtop-muted truncate">
              {typing ? 'Đang nhập...' : other?.isOnline ? 'Đang hoạt động' : 'VTOP Messenger'}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              closeWindow(win.conversationId);
              navigate(`/messages/${win.conversationId}`);
            }}
            aria-label="Mở toàn màn hình"
            title="Mở toàn màn hình / Gọi Video"
            className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center vtop-muted cursor-pointer"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => toggleMinimize(win.conversationId)}
            aria-label="Thu gọn"
            className="hidden sm:flex w-8 h-8 rounded-full hover:bg-white/10 items-center justify-center vtop-muted cursor-pointer"
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => closeWindow(win.conversationId)}
            aria-label="Đóng cửa sổ chat"
            className="w-8 h-8 rounded-full hover:bg-[#FF2E5B]/20 hover:text-[#FF2E5B] flex items-center justify-center vtop-muted cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2 bg-[var(--vtop-bg)]/60">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4">
            <Avatar src={other?.avatarUrl} name={title} size="lg" className="mb-2" />
            <div className="text-[15px] font-bold">{title}</div>
            <div className="text-[12px] vtop-muted mt-0.5">Gửi lời chào ngay trên VTOP Messenger!</div>
          </div>
        ) : (
          messages.map((m) => {
            const mine = m.sender.id === user?.id;
            return (
              <div key={m.id} className={`flex items-end gap-1.5 ${mine ? 'justify-end' : 'justify-start'}`}>
                {!mine && <Avatar src={m.sender.avatarUrl} name={m.sender.displayName} size="xs" />}
                <div
                  className={`max-w-[78%] px-3 py-2 rounded-2xl text-[14px] leading-snug break-words ${
                    m.isRecalled
                      ? 'vtop-surface-2 italic vtop-muted'
                      : mine
                        ? 'bg-gradient-to-r from-[#FF2E5B] to-[#FF5744] text-white'
                        : 'vtop-surface border vtop-border'
                  }`}
                >
                  {m.mediaUrl && m.type === 'image' && <img src={m.mediaUrl} alt="" className="rounded-lg mb-1 max-w-full" />}
                  {m.content}
                </div>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {/* Quick Call + Input Bar */}
      <form
        onSubmit={(e) => sendMessage(e)}
        className="p-2 border-t vtop-border vtop-surface flex items-center gap-1.5 shrink-0"
        style={{ paddingBottom: 'max(8px, var(--safe-bottom))' }}
      >
        <label className="w-9 h-9 rounded-full vtop-surface-2 flex items-center justify-center text-[#FF2E5B] cursor-pointer shrink-0">
          <ImagePlus className="w-4 h-4" />
          <input type="file" accept="image/*,video/*" className="hidden" onChange={handleUpload} />
        </label>
        <input
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            socket?.emit('chat:typing', { conversationId: win.conversationId, isTyping: e.target.value.length > 0 });
          }}
          placeholder="Nhắn tin..."
          className="flex-1 h-9 px-3.5 rounded-full vtop-surface-2 text-[14px] outline-none focus:ring-1 focus:ring-[#FF2E5B]"
        />
        {text.trim() ? (
          <button
            type="submit"
            aria-label="Gửi tin nhắn"
            className="w-9 h-9 rounded-full bg-[#FF2E5B] text-white flex items-center justify-center cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              setText('❤️');
              setTimeout(() => {
                apiRequest(`/messenger/conversations/${win.conversationId}/messages`, {
                  method: 'POST',
                  body: JSON.stringify({ clientMessageId: generateIdempotencyKey('heart'), type: 'text', content: '❤️' }),
                }).catch(() => {});
                setText('');
              }, 0);
            }}
            aria-label="Gửi tim nhanh"
            className="w-9 h-9 rounded-full hover:bg-white/10 text-[18px] flex items-center justify-center cursor-pointer shrink-0"
          >
            ❤️
          </button>
        )}
      </form>
    </div>
  );
}

export function ChatDock() {
  const { windows } = useChatDock();
  const { user } = useAuth();
  if (!user || windows.length === 0) return null;

  return (
    <div className="fixed bottom-0 right-4 z-[60] flex items-end gap-3 pointer-events-none">
      {windows.map((w) => (
        <FloatingChatBox key={w.conversationId} win={w} />
      ))}
    </div>
  );
}
