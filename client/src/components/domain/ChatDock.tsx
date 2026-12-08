import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BellOff,
  BellRing,
  ChevronDown,
  Image as ImageIcon,
  Maximize2,
  Mic,
  MicOff,
  Minus,
  Palette,
  Phone,
  PhoneOff,
  Reply,
  RotateCcw,
  Search,
  SendHorizontal,
  Smile,
  Square,
  SquarePen,
  Sticker,
  ThumbsUp,
  User as UserIcon,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import type { ConversationItem, MessageItem, UserSummary } from '@vtop/shared';
import { CHAT_THEMES, useChatDock, type OpenChatWindow } from '../../context/ChatDockContext';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { useToast } from '../../context/ToastContext';
import { useConfirm } from '../../context/ConfirmContext';
import { apiRequest, generateIdempotencyKey, uploadFiles } from '../../lib/api';
import { formatRelativeTime } from '../../lib/format';
import { getIceConfig, stopMediaStream } from '../../lib/webrtc';
import { Avatar } from '../ui';
import { gsap, prefersReducedMotion } from '../../lib/gsapMotion';

const QUICK_REACTIONS = ['❤️', '😆', '😮', '😢', '😡', '👍'];
const QUICK_EMOJI_OPTIONS = ['👍', '❤️', '😂', '🔥', '🎉', '😍'];

const EMOJI_GRID = [
  '😂', '❤️', '😍', '🥰', '😭', '🤣', '😊', '🙏',
  '👍', '🔥', '🎉', '👏', '😮', '😢', '😡', '🤔',
  '😎', '🥳', '💯', '✨', '🌹', '👑', '⚡', '🫶',
  '🤝', '🙌', '💀', '👀', '🤭', '😜', '🤩', '💪',
];

const STICKER_PACKS: Array<{ id: string; label: string; items: Array<{ emoji: string; caption: string; bg: string }> }> = [
  {
    id: 'mood',
    label: 'Cảm xúc',
    items: [
      { emoji: '😂', caption: 'Cười xỉu', bg: 'from-[#F59E0B]/25 to-[#EF4444]/25' },
      { emoji: '🥹', caption: 'Cảm động', bg: 'from-[#3B82F6]/25 to-[#8B5CF6]/25' },
      { emoji: '😍', caption: 'U mê', bg: 'from-[#EC4899]/25 to-[#F43F5E]/25' },
      { emoji: '😤', caption: 'Dỗi rồi nha', bg: 'from-[#EF4444]/25 to-[#F97316]/25' },
      { emoji: '🫡', caption: 'Rõ thưa sếp', bg: 'from-[#10B981]/25 to-[#06B6D4]/25' },
      { emoji: '😴', caption: 'Đi ngủ đây', bg: 'from-[#6366F1]/25 to-[#3B82F6]/25' },
    ],
  },
  {
    id: 'vtop',
    label: 'VTOP Hype',
    items: [
      { emoji: '🔥', caption: 'CHÁY QUÁ!', bg: 'from-[#176451]/30 to-[#C88B2B]/30' },
      { emoji: '👑', caption: 'TOP 1 MVP', bg: 'from-[#C88B2B]/30 to-[#F97316]/30' },
      { emoji: '⚔️', caption: 'LÊN KÈO PK!', bg: 'from-[#176451]/30 to-[#176451]/30' },
      { emoji: '🚀', caption: 'TO THE MOON', bg: 'from-[#176451]/30 to-[#06B6D4]/30' },
      { emoji: '🌹', caption: 'TẶNG HOA NÈ', bg: 'from-[#F43F5E]/30 to-[#EC4899]/30' },
      { emoji: '🎉', caption: 'CHÚC MỪNG!', bg: 'from-[#10B981]/30 to-[#F59E0B]/30' },
    ],
  },
];

const GIF_ITEMS = [
  { id: 'gg', tag: 'haha cười', title: 'CƯỜI XỈU 😂', gradient: 'from-[#FF512F] to-[#F09819]', emoji: '🤣' },
  { id: 'love', tag: 'love yêu tim', title: 'GỬI NGÀN TIM ❤️', gradient: 'from-[#176451] to-[#EC4899]', emoji: '💖' },
  { id: 'ok', tag: 'ok duyệt', title: 'DUYỆT LUÔN! 👌', gradient: 'from-[#176451] to-[#00C6FF]', emoji: '👌' },
  { id: 'wow', tag: 'wow bất ngờ', title: 'ĐỈNH CỦA CHÓP ⚡', gradient: 'from-[#176451] to-[#176451]', emoji: '🤯' },
  { id: 'party', tag: 'party quẩy chúc mừng', title: 'QUẨY LÊN NÀO 🎉', gradient: 'from-[#10B981] to-[#3B82F6]', emoji: '🥳' },
  { id: 'wait', tag: 'wait chờ đợi', title: 'ĐANG TỚI LIỀN 🏃', gradient: 'from-[#F59E0B] to-[#EF4444]', emoji: '💨' },
];

// Detect if a text message is 1–3 standalone emojis (rendered huge without bubble like Facebook Messenger)
function isStandaloneEmoji(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 12) return false;
  // Must not contain ASCII letters or digits
  if (/[a-zA-Z0-9]/.test(trimmed)) return false;
  const emojiRegex = /^(\p{Extended_Pictographic}|\uFE0F|\u200D|\s)+$/u;
  return emojiRegex.test(trimmed);
}

function formatMessageDivider(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const now = new Date();
  const diffDays = Math.floor((now.getTime() - d.getTime()) / 86_400_000);
  if (diffDays === 0 && d.getDate() === now.getDate()) return `${hh}:${mm}`;
  const days = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  if (diffDays < 7) return `${hh}:${mm} ${days[d.getDay()]}`;
  return `${hh}:${mm} ${d.getDate()}/${d.getMonth() + 1}`;
}

function FloatingChatBox({ win }: { win: OpenChatWindow }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { socket, refreshBadges } = useSocket();
  const { showToast } = useToast();
  const confirm = useConfirm();
  const { closeWindow, toggleMinimize, getCustomization, setCustomization } = useChatDock();

  const custom = getCustomization(win.conversationId);
  const theme = CHAT_THEMES.find((t) => t.id === custom.themeId) || CHAT_THEMES[0];

  const [conv, setConv] = useState<ConversationItem | null>(null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [text, setText] = useState('');
  const [typing, setTyping] = useState(false);
  const [replyTo, setReplyTo] = useState<MessageItem | null>(null);

  // Header settings menu & sub-panels
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  // Composer popovers
  const [activePopover, setActivePopover] = useState<'none' | 'emoji' | 'sticker' | 'gif'>('none');
  const [stickerPackId, setStickerPackId] = useState(STICKER_PACKS[0].id);
  const [gifQuery, setGifQuery] = useState('');

  // Hover message react picker
  const [reactingMsgId, setReactingMsgId] = useState<string | null>(null);

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);

  // Outgoing WebRTC call state directly inside floating popup
  const [outgoingCall, setOutgoingCall] = useState<{ callId: string; callType: 'audio' | 'video'; status: string } | null>(
    null,
  );
  const [callMic, setCallMic] = useState(true);
  const [callCam, setCallCam] = useState(true);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const boxRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!boxRef.current || prefersReducedMotion()) return;
    gsap.fromTo(
      boxRef.current,
      { opacity: 0, y: 20, scale: 0.94 },
      { opacity: 1, y: 0, scale: 1, duration: 0.25, ease: 'power3.out', clearProps: 'transform' },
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
    socket.on('chat:reaction', onUpdated);
    socket.on('chat:typing', onTyping);

    return () => {
      active = false;
      socket.emit('chat:leave', win.conversationId);
      socket.off('chat:message', onNew);
      socket.off('chat:updated', onUpdated);
      socket.off('chat:recalled', onUpdated);
      socket.off('chat:reaction', onUpdated);
      socket.off('chat:typing', onTyping);
    };
  }, [win.conversationId, socket, user?.id]);

  // WebRTC call signaling listeners for outgoing call
  useEffect(() => {
    if (!socket || !outgoingCall) return;
    const onAccepted = async (p: { callId: string; fromUserId: string }) => {
      if (p.callId !== outgoingCall.callId || !pcRef.current) return;
      setOutgoingCall((prev) => (prev ? { ...prev, status: 'Đang kết nối...' } : null));
      const offer = await pcRef.current.createOffer();
      await pcRef.current.setLocalDescription(offer);
      socket.emit('webrtc:offer', { targetUserId: p.fromUserId, sdp: offer, callId: outgoingCall.callId });
    };
    const onAnswer = async (p: { callId: string; sdp: RTCSessionDescriptionInit }) => {
      if (p.callId !== outgoingCall.callId || !pcRef.current) return;
      await pcRef.current.setRemoteDescription(new RTCSessionDescription(p.sdp));
      setOutgoingCall((prev) => (prev ? { ...prev, status: 'Đã kết nối' } : null));
    };
    const onIce = async (p: { callId: string; candidate: RTCIceCandidateInit }) => {
      if (p.callId === outgoingCall.callId && pcRef.current && p.candidate) {
        await pcRef.current.addIceCandidate(new RTCIceCandidate(p.candidate)).catch(() => {});
      }
    };
    const onEnded = (p: { callId: string }) => {
      if (p.callId === outgoingCall.callId) endOutgoingCall(false);
    };
    socket.on('call:accepted', onAccepted);
    socket.on('webrtc:answer', onAnswer);
    socket.on('webrtc:ice-candidate', onIce);
    socket.on('call:rejected', onEnded);
    socket.on('call:ended', onEnded);
    return () => {
      socket.off('call:accepted', onAccepted);
      socket.off('webrtc:answer', onAnswer);
      socket.off('webrtc:ice-candidate', onIce);
      socket.off('call:rejected', onEnded);
      socket.off('call:ended', onEnded);
    };
  }, [socket, outgoingCall]);

  useEffect(() => {
    if (!win.minimized) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, win.minimized, typing]);

  const other = conv?.participants.find((p) => p.id !== user?.id) || conv?.participants[0];
  const title = conv?.type === 'group' ? conv.name || 'Nhóm chat' : other?.displayName || 'Tin nhắn';

  const visibleMessages = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter((m) => m.content.toLowerCase().includes(q));
  }, [messages, searchTerm]);

  const endOutgoingCall = (emitEnd = true) => {
    if (emitEnd && outgoingCall && other) {
      socket?.emit('call:end', { targetUserId: other.id, callId: outgoingCall.callId });
    }
    pcRef.current?.close();
    pcRef.current = null;
    stopMediaStream(streamRef.current);
    streamRef.current = null;
    setOutgoingCall(null);
  };

  const startCall = async (callType: 'audio' | 'video') => {
    if (!other || !user) {
      showToast('Chưa hỗ trợ gọi trong nhóm chat này', 'info');
      return;
    }
    try {
      const res = await apiRequest<{ callId: string }>('/messenger/calls', {
        method: 'POST',
        body: JSON.stringify({ conversationId: win.conversationId, calleeId: other.id, callType }),
      });
      setOutgoingCall({ callId: res.callId, callType, status: 'Đang đổ chuông...' });
      const cfg = await getIceConfig();
      const pc = new RTCPeerConnection(cfg);
      pcRef.current = pc;

      const stream = await navigator.mediaDevices
        ?.getUserMedia({ audio: true, video: callType === 'video' })
        .catch(() => null);
      if (stream) {
        streamRef.current = stream;
        if (localVideoRef.current) localVideoRef.current.srcObject = stream;
        stream.getTracks().forEach((t) => pc.addTrack(t, stream));
      }
      pc.ontrack = (ev) => {
        if (remoteVideoRef.current && ev.streams[0]) remoteVideoRef.current.srcObject = ev.streams[0];
      };
      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          socket?.emit('webrtc:ice-candidate', {
            targetUserId: other.id,
            candidate: ev.candidate,
            callId: res.callId,
          });
        }
      };
      socket?.emit('call:invite', {
        targetUserId: other.id,
        callId: res.callId,
        callType,
        callerName: user.displayName,
        callerAvatar: user.avatarUrl,
      });
    } catch (err: any) {
      showToast(err.message || 'Không thể khởi tạo cuộc gọi', 'error');
      endOutgoingCall(false);
    }
  };

  const sendPayload = async (payload: {
    type: 'text' | 'image' | 'video' | 'file' | 'voice' | 'sticker' | 'gif';
    content?: string;
    mediaUrl?: string | null;
    mediaName?: string | null;
  }) => {
    socket?.emit('chat:typing', { conversationId: win.conversationId, isTyping: false });
    try {
      const res = await apiRequest<{ message: MessageItem }>(
        `/messenger/conversations/${win.conversationId}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({
            clientMessageId: generateIdempotencyKey('fb'),
            type: payload.type,
            content: payload.content || '',
            mediaUrl: payload.mediaUrl || null,
            mediaName: payload.mediaName || null,
            replyToId: replyTo?.id || null,
          }),
        },
      );
      setReplyTo(null);
      setMessages((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]));
    } catch (err: any) {
      showToast(err.message || 'Gửi tin nhắn thất bại', 'error');
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!text.trim()) return;
    const content = text.trim();
    setText('');
    setActivePopover('none');
    await sendPayload({ type: 'text', content });
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.length) return;
    try {
      const files = await uploadFiles(e.target.files);
      for (const f of files) {
        const msgType =
          f.type === 'video' ? 'video' : f.type === 'gif' ? 'gif' : f.type === 'voice' ? 'voice' : f.type === 'image' ? 'image' : 'file';
        await sendPayload({ type: msgType, content: '', mediaUrl: f.url, mediaName: f.originalName });
      }
    } catch {
      showToast('Tải tệp thất bại', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const toggleVoiceRecording = async () => {
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showToast('Trình duyệt cần HTTPS hoặc quyền Micro để ghi âm thoại', 'info');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      audioChunksRef.current = [];
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        if (blob.size < 200) return;
        const file = new File([blob], `voice-${Date.now()}.webm`, { type: 'audio/webm' });
        const dt = new DataTransfer();
        dt.items.add(file);
        try {
          const uploaded = await uploadFiles(dt.files);
          if (uploaded[0]) {
            await sendPayload({ type: 'voice', content: `Tin nhắn thoại (${recordSeconds || 1}s)`, mediaUrl: uploaded[0].url, mediaName: uploaded[0].originalName });
          }
        } catch {
          showToast('Gửi tin nhắn thoại thất bại', 'error');
        }
      };
      mediaRecorderRef.current = mr;
      mr.start();
      setRecordSeconds(0);
      setRecording(true);
      recordTimerRef.current = window.setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    } catch {
      showToast('Không thể truy cập Micro (hãy cấp quyền hoặc dùng HTTPS)', 'error');
    }
  };

  const reactMessage = async (msgId: string, emoji: string) => {
    setReactingMsgId(null);
    try {
      const res = await apiRequest<{ message: MessageItem }>(`/messenger/messages/${msgId}/react`, {
        method: 'POST',
        body: JSON.stringify({ emoji }),
      });
      setMessages((prev) => prev.map((m) => (m.id === msgId ? res.message : m)));
    } catch {
      // ignore
    }
  };

  const recallMessage = async (msgId: string) => {
    const ok = await confirm({
      title: 'Thu hồi tin nhắn?',
      description: 'Tin nhắn này sẽ bị thu hồi với tất cả mọi người trong đoạn chat.',
      confirmText: 'Thu hồi',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      const res = await apiRequest<{ message: MessageItem }>(`/messenger/messages/${msgId}/recall`, {
        method: 'POST',
      });
      setMessages((prev) => prev.map((m) => (m.id === msgId ? res.message : m)));
    } catch {
      showToast('Không thể thu hồi tin nhắn', 'error');
    }
  };

  const toggleMute = async () => {
    if (!conv) return;
    setHeaderMenuOpen(false);
    const nextMuted = !conv.isMuted;
    await apiRequest(`/messenger/conversations/${conv.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isMuted: nextMuted }),
    }).catch(() => {});
    setConv({ ...conv, isMuted: nextMuted });
    showToast(nextMuted ? 'Đã tắt thông báo đoạn chat' : 'Đã bật thông báo đoạn chat', 'success');
  };

  // Minimized Chat Head Bubble (Facebook Web style)
  if (win.minimized) {
    return (
      <div
        ref={boxRef}
        className="pointer-events-auto relative group cursor-pointer mb-3"
        onClick={() => toggleMinimize(win.conversationId)}
        title={title}
      >
        <div className="p-0.5 rounded-full shadow-2xl ring-2 ring-[var(--vtop-surface)] hover:scale-105 transition-transform">
          <Avatar src={other?.avatarUrl} name={title} size="lg" isOnline={other?.isOnline} />
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            closeWindow(win.conversationId);
          }}
          aria-label="Đóng bong bóng chat"
          className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-[#242526] text-white border border-white/20 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
        >
          <X className="w-3 h-3" />
        </button>
      </div>
    );
  }

  const lastMessage = visibleMessages[visibleMessages.length - 1];
  const lastMine = lastMessage?.sender.id === user?.id;

  return (
    <>
      <div
        ref={boxRef}
        data-testid="floating-chat-popup"
        className="pointer-events-auto fixed sm:static inset-0 sm:inset-auto w-full sm:w-[344px] h-[100dvh] sm:h-[472px] vtop-elevated sm:rounded-t-2xl sm:rounded-b-none flex flex-col shadow-[0_12px_40px_rgba(0,0,0,0.45)] overflow-hidden z-[65]"
      >
        {/* Facebook-Style Header: Avatar + Name v + Phone + Video + Minimize + Close */}
        <div className="px-2.5 py-2 border-b vtop-border vtop-surface flex items-center justify-between gap-1 shrink-0 relative">
          <button
            type="button"
            onClick={() => setHeaderMenuOpen((v) => !v)}
            className="flex items-center gap-2 min-w-0 px-1.5 py-1 rounded-xl hover:bg-black/5 dark:hover:bg-white/8 text-left cursor-pointer transition-colors"
          >
            <Avatar src={other?.avatarUrl} name={title} size="sm" isOnline={other?.isOnline} />
            <div className="min-w-0">
              <div className="flex items-center gap-0.5">
                <span className="text-[14px] font-bold truncate max-w-[130px]">{title}</span>
                <ChevronDown className="w-3.5 h-3.5 shrink-0" style={{ color: theme.accentHex }} />
              </div>
              <div className="text-[11px] vtop-muted truncate leading-tight">
                {typing ? 'Đang nhập...' : other?.isOnline ? 'Đang hoạt động' : 'VTOP Messenger'}
              </div>
            </div>
          </button>

          {/* Header Dropdown Menu (Name v) */}
          {headerMenuOpen && (
            <div className="absolute left-2 top-[54px] z-40 w-[264px] vtop-elevated rounded-2xl p-2 shadow-2xl border vtop-border space-y-1.5">
              {other && conv?.type !== 'group' && (
                <button
                  type="button"
                  onClick={() => {
                    setHeaderMenuOpen(false);
                    navigate(`/profile/${other.username}`);
                  }}
                  className="w-full px-2.5 py-2 rounded-xl text-[13px] font-semibold flex items-center gap-2.5 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                >
                  <UserIcon className="w-4 h-4 vtop-muted" />
                  Xem trang cá nhân
                </button>
              )}

              {/* Theme Picker */}
              <div className="px-2.5 py-1.5 rounded-xl vtop-surface-2">
                <div className="text-[11.5px] font-bold vtop-muted flex items-center gap-1.5 mb-2">
                  <Palette className="w-3.5 h-3.5" /> Chủ đề màu chat
                </div>
                <div className="flex items-center gap-2">
                  {CHAT_THEMES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      title={t.name}
                      onClick={() => setCustomization(win.conversationId, { themeId: t.id })}
                      className={`w-6 h-6 rounded-full cursor-pointer transition-transform ${
                        custom.themeId === t.id ? 'scale-115 ring-2 ring-white' : 'opacity-80 hover:opacity-100'
                      }`}
                      style={{ background: t.swatch }}
                    />
                  ))}
                </div>
              </div>

              {/* Quick Emoji Picker */}
              <div className="px-2.5 py-1.5 rounded-xl vtop-surface-2">
                <div className="text-[11.5px] font-bold vtop-muted mb-1.5">Biểu tượng cảm xúc nhanh</div>
                <div className="flex items-center justify-between">
                  {QUICK_EMOJI_OPTIONS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setCustomization(win.conversationId, { quickEmoji: em })}
                      className={`w-8 h-8 rounded-lg text-[18px] flex items-center justify-center cursor-pointer ${
                        custom.quickEmoji === em ? 'bg-[#176451]/25 ring-1 ring-[#176451]' : 'hover:bg-white/10'
                      }`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setHeaderMenuOpen(false);
                  setSearchOpen((v) => !v);
                }}
                className="w-full px-2.5 py-2 rounded-xl text-[13px] font-semibold flex items-center gap-2.5 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <Search className="w-4 h-4 vtop-muted" />
                Tìm kiếm trong đoạn chat
              </button>
              <button
                type="button"
                onClick={toggleMute}
                className="w-full px-2.5 py-2 rounded-xl text-[13px] font-semibold flex items-center gap-2.5 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                {conv?.isMuted ? <BellRing className="w-4 h-4 text-[#10B981]" /> : <BellOff className="w-4 h-4 vtop-muted" />}
                {conv?.isMuted ? 'Bật thông báo' : 'Tắt thông báo'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setHeaderMenuOpen(false);
                  closeWindow(win.conversationId);
                  navigate(`/messages/${win.conversationId}`);
                }}
                className="w-full px-2.5 py-2 rounded-xl text-[13px] font-semibold flex items-center gap-2.5 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <Maximize2 className="w-4 h-4 vtop-muted" />
                Mở trong Messenger
              </button>
            </div>
          )}

          {/* Right Action Icons (Phone, Video, Minimize, Close) tinted by chat theme */}
          <div className="flex items-center gap-0.5 shrink-0" style={{ color: theme.accentHex }}>
            <button
              type="button"
              onClick={() => startCall('audio')}
              aria-label="Gọi thoại"
              title="Bắt đầu gọi thoại"
              className="w-8 h-8 rounded-full hover:bg-black/8 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"
            >
              <Phone className="w-[17px] h-[17px]" />
            </button>
            <button
              type="button"
              onClick={() => startCall('video')}
              aria-label="Gọi video"
              title="Bắt đầu gọi video"
              className="w-8 h-8 rounded-full hover:bg-black/8 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"
            >
              <Video className="w-[18px] h-[18px]" />
            </button>
            <button
              type="button"
              onClick={() => toggleMinimize(win.conversationId)}
              aria-label="Thu gọn"
              title="Thu gọn thành bong bóng"
              className="hidden sm:flex w-8 h-8 rounded-full hover:bg-black/8 dark:hover:bg-white/10 items-center justify-center cursor-pointer"
            >
              <Minus className="w-[18px] h-[18px]" />
            </button>
            <button
              type="button"
              onClick={() => closeWindow(win.conversationId)}
              aria-label="Đóng cửa sổ chat"
              title="Đóng đoạn chat"
              className="w-8 h-8 rounded-full hover:bg-black/8 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"
            >
              <X className="w-[18px] h-[18px]" />
            </button>
          </div>
        </div>

        {/* Optional In-Chat Search Bar */}
        {searchOpen && (
          <div className="px-3 py-2 border-b vtop-border vtop-surface flex items-center gap-2 shrink-0">
            <Search className="w-3.5 h-3.5 vtop-muted shrink-0" />
            <input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Tìm trong cuộc trò chuyện..."
              autoFocus
              className="flex-1 bg-transparent text-[13px] outline-none"
            />
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setSearchOpen(false);
              }}
              className="text-[12px] font-bold vtop-muted hover:text-[var(--vtop-text)] cursor-pointer"
            >
              Đóng
            </button>
          </div>
        )}

        {/* Messages Area */}
        <div
          className="flex-1 overflow-y-auto px-3 py-2.5 bg-[var(--vtop-bg)]/65"
          onClick={() => {
            setHeaderMenuOpen(false);
            setActivePopover('none');
            setReactingMsgId(null);
          }}
        >
          {visibleMessages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-4">
              <Avatar src={other?.avatarUrl} name={title} size="lg" isOnline={other?.isOnline} className="mb-2" />
              <div className="text-[15px] font-bold">{title}</div>
              <div className="text-[12px] vtop-muted mt-0.5">
                {searchTerm ? 'Không tìm thấy tin nhắn phù hợp' : 'Các bạn đã kết nối trên VTOP Messenger'}
              </div>
            </div>
          ) : (
            visibleMessages.map((m, idx) => {
              const mine = m.sender.id === user?.id;
              const prev = visibleMessages[idx - 1];
              const next = visibleMessages[idx + 1];
              const showTimeDivider =
                !prev || new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() > 15 * 60_000;
              const isSamePrev = prev && prev.sender.id === m.sender.id && !showTimeDivider;
              const isSameNext =
                next &&
                next.sender.id === m.sender.id &&
                new Date(next.createdAt).getTime() - new Date(m.createdAt).getTime() <= 15 * 60_000;

              const bigEmoji = !m.isRecalled && m.type === 'text' && !m.mediaUrl && isStandaloneEmoji(m.content);
              const isSticker = !m.isRecalled && m.type === 'sticker';
              const isGifCard = !m.isRecalled && m.type === 'gif' && !m.mediaUrl;

              const bubbleRadius = mine
                ? `${isSamePrev ? 'rounded-tr-md' : 'rounded-tr-[20px]'} ${isSameNext ? 'rounded-br-md' : 'rounded-br-[20px]'} rounded-l-[20px]`
                : `${isSamePrev ? 'rounded-tl-md' : 'rounded-tl-[20px]'} ${isSameNext ? 'rounded-bl-md' : 'rounded-bl-[20px]'} rounded-r-[20px]`;

              return (
                <React.Fragment key={m.id}>
                  {showTimeDivider && (
                    <div className="text-center text-[11px] font-semibold vtop-muted my-3">
                      {formatMessageDivider(m.createdAt)}
                    </div>
                  )}

                  <div
                    className={`group flex items-end gap-1.5 ${mine ? 'justify-end' : 'justify-start'} ${
                      isSamePrev ? 'mt-[3px]' : 'mt-2.5'
                    }`}
                  >
                    {/* Left avatar only on last message of other person's group */}
                    {!mine && (
                      <div className="w-7 shrink-0">
                        {!isSameNext && <Avatar src={m.sender.avatarUrl} name={m.sender.displayName} size="xs" />}
                      </div>
                    )}

                    {/* Hover Actions on LEFT of mine */}
                    {mine && !m.isRecalled && (
                      <div className="relative flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity self-center">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setReactingMsgId((v) => (v === m.id ? null : m.id));
                          }}
                          title="Thả cảm xúc"
                          className="w-6 h-6 rounded-full hover:bg-white/10 flex items-center justify-center vtop-muted cursor-pointer"
                        >
                          <Smile className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setReplyTo(m);
                          }}
                          title="Trả lời"
                          className="w-6 h-6 rounded-full hover:bg-white/10 flex items-center justify-center vtop-muted cursor-pointer"
                        >
                          <Reply className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            recallMessage(m.id);
                          }}
                          title="Thu hồi"
                          className="w-6 h-6 rounded-full hover:bg-white/10 flex items-center justify-center vtop-muted hover:text-[#176451] cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                        {reactingMsgId === m.id && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="absolute bottom-7 right-0 z-30 flex items-center gap-1 px-2 py-1 rounded-full vtop-elevated shadow-xl border vtop-border"
                          >
                            {QUICK_REACTIONS.map((em) => (
                              <button
                                key={em}
                                type="button"
                                onClick={() => reactMessage(m.id, em)}
                                className="text-[16px] hover:scale-125 transition-transform cursor-pointer"
                              >
                                {em}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Message Body */}
                    <div className={`max-w-[76%] relative ${m.reactions.length > 0 ? 'mb-2.5' : ''}`}>
                      {m.replyPreview && !m.isRecalled && (
                        <div className="text-[11px] vtop-muted px-2.5 py-1 mb-0.5 rounded-xl bg-black/10 dark:bg-white/6 truncate">
                          ↩ {m.replyPreview.senderName}: {m.replyPreview.content}
                        </div>
                      )}

                      {bigEmoji ? (
                        <div className="text-[48px] leading-none py-1 select-none drop-shadow-md">{m.content}</div>
                      ) : isSticker ? (
                        <div className="px-4 py-2.5 rounded-2xl bg-gradient-to-br from-[#176451]/20 to-[#176451]/20 border border-white/10 text-center">
                          <div className="text-[46px] leading-none">{m.content.split(' ')[0]}</div>
                          {m.content.includes(' ') && (
                            <div className="text-[11px] font-extrabold mt-1 tracking-wide uppercase">
                              {m.content.slice(m.content.indexOf(' ') + 1)}
                            </div>
                          )}
                        </div>
                      ) : isGifCard ? (
                        <div className="px-4 py-3 rounded-2xl bg-gradient-to-r from-[#176451] to-[#176451] text-white font-extrabold text-[13px] shadow-md flex items-center gap-2">
                          <span className="px-1.5 py-0.5 rounded bg-black/30 text-[10px]">GIF</span>
                          <span>{m.content}</span>
                        </div>
                      ) : (
                        <div
                          className={`px-3 py-2 text-[14px] leading-snug break-words ${bubbleRadius} ${
                            m.isRecalled
                              ? 'vtop-surface-2 italic vtop-muted border vtop-border'
                              : mine
                                ? theme.bubbleClass
                                : 'bg-[#2C2F36] text-white dark:bg-[#2A2D35] [.light_&]:bg-[#E4E6EB] [.light_&]:text-[#050505]'
                          }`}
                        >
                          {m.mediaUrl && m.type === 'image' && (
                            <img src={m.mediaUrl} alt="" className="rounded-xl mb-1 max-w-full max-h-[220px] object-cover" />
                          )}
                          {m.mediaUrl && m.type === 'video' && (
                            <video src={m.mediaUrl} controls className="rounded-xl mb-1 max-w-full max-h-[220px]" />
                          )}
                          {m.mediaUrl && m.type === 'voice' && (
                            <audio src={m.mediaUrl} controls className="w-[200px] h-8 mb-1" />
                          )}
                          {m.mediaUrl && m.type === 'file' && (
                            <a href={m.mediaUrl} target="_blank" rel="noreferrer" className="underline text-[13px] block mb-1">
                              📎 {m.mediaName || 'Tệp đính kèm'}
                            </a>
                          )}
                          {m.content}
                        </div>
                      )}

                      {/* Attached Reaction Pills */}
                      {m.reactions.length > 0 && (
                        <div
                          className={`absolute -bottom-2.5 ${
                            mine ? 'right-1.5' : 'left-1.5'
                          } flex items-center gap-0.5 px-1.5 py-0.5 rounded-full vtop-elevated border vtop-border shadow text-[11px]`}
                        >
                          {Array.from(new Set(m.reactions.map((r) => r.emoji))).map((em) => (
                            <span key={em}>{em}</span>
                          ))}
                          {m.reactions.length > 1 && <span className="font-bold ml-0.5">{m.reactions.length}</span>}
                        </div>
                      )}
                    </div>

                    {/* Hover Actions on RIGHT of other's message */}
                    {!mine && !m.isRecalled && (
                      <div className="relative flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity self-center">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setReactingMsgId((v) => (v === m.id ? null : m.id));
                          }}
                          title="Thả cảm xúc"
                          className="w-6 h-6 rounded-full hover:bg-white/10 flex items-center justify-center vtop-muted cursor-pointer"
                        >
                          <Smile className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setReplyTo(m);
                          }}
                          title="Trả lời"
                          className="w-6 h-6 rounded-full hover:bg-white/10 flex items-center justify-center vtop-muted cursor-pointer"
                        >
                          <Reply className="w-3.5 h-3.5" />
                        </button>
                        {reactingMsgId === m.id && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="absolute bottom-7 left-0 z-30 flex items-center gap-1 px-2 py-1 rounded-full vtop-elevated shadow-xl border vtop-border"
                          >
                            {QUICK_REACTIONS.map((em) => (
                              <button
                                key={em}
                                type="button"
                                onClick={() => reactMessage(m.id, em)}
                                className="text-[16px] hover:scale-125 transition-transform cursor-pointer"
                              >
                                {em}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </React.Fragment>
              );
            })
          )}

          {/* Delivery / Seen indicator under last outgoing message (like "Đã gửi 1 ngày trước") */}
          {lastMine && lastMessage && (
            <div className="text-right text-[11px] vtop-muted mt-1 pr-1">
              {lastMessage.readBy.length > 1
                ? 'Đã xem'
                : `Đã gửi ${formatRelativeTime(lastMessage.createdAt)}`}
            </div>
          )}

          {/* Typing Indicator */}
          {typing && (
            <div className="flex items-center gap-2 mt-2">
              <Avatar src={other?.avatarUrl} name={title} size="xs" />
              <div className="px-3 py-2 rounded-2xl vtop-surface-2 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-current opacity-60 animate-bounce" />
                <span className="w-1.5 h-1.5 rounded-full bg-current opacity-60 animate-bounce [animation-delay:120ms]" />
                <span className="w-1.5 h-1.5 rounded-full bg-current opacity-60 animate-bounce [animation-delay:240ms]" />
              </div>
            </div>
          )}

          <div ref={endRef} />
        </div>

        {/* Reply Quote Bar */}
        {replyTo && (
          <div className="px-3 py-1.5 border-t vtop-border vtop-surface flex items-center justify-between gap-2 text-[12px] shrink-0">
            <div className="min-w-0">
              <div className="font-bold">Đang trả lời {replyTo.sender.displayName}</div>
              <div className="vtop-muted truncate">{replyTo.content || `[${replyTo.type}]`}</div>
            </div>
            <button
              type="button"
              onClick={() => setReplyTo(null)}
              className="w-6 h-6 rounded-full hover:bg-white/10 flex items-center justify-center vtop-muted cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Composer Popovers: Emoji / Sticker / GIF */}
        {activePopover !== 'none' && (
          <div className="border-t vtop-border vtop-surface p-2.5 shrink-0 max-h-[200px] overflow-y-auto">
            {activePopover === 'emoji' && (
              <div className="grid grid-cols-8 gap-1">
                {EMOJI_GRID.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setText((prev) => prev + em)}
                    className="h-8 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 text-[20px] flex items-center justify-center cursor-pointer"
                  >
                    {em}
                  </button>
                ))}
              </div>
            )}

            {activePopover === 'sticker' && (
              <div>
                <div className="flex items-center gap-1.5 mb-2">
                  {STICKER_PACKS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setStickerPackId(p.id)}
                      className={`px-2.5 py-1 rounded-full text-[11.5px] font-bold cursor-pointer ${
                        stickerPackId === p.id ? 'bg-[#176451]/20 text-[#176451]' : 'vtop-surface-2 vtop-muted'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(STICKER_PACKS.find((p) => p.id === stickerPackId) || STICKER_PACKS[0]).items.map((st) => (
                    <button
                      key={st.caption}
                      type="button"
                      onClick={() => {
                        setActivePopover('none');
                        sendPayload({ type: 'sticker', content: `${st.emoji} ${st.caption}` });
                      }}
                      className={`p-2 rounded-xl bg-gradient-to-br ${st.bg} hover:scale-105 transition-transform text-center cursor-pointer`}
                    >
                      <div className="text-[28px] leading-none">{st.emoji}</div>
                      <div className="text-[10.5px] font-bold mt-1 truncate">{st.caption}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {activePopover === 'gif' && (
              <div className="space-y-2">
                <input
                  value={gifQuery}
                  onChange={(e) => setGifQuery(e.target.value)}
                  placeholder="Tìm GIF..."
                  className="w-full h-8 px-3 rounded-full vtop-surface-2 text-[12.5px] outline-none"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  {GIF_ITEMS.filter(
                    (g) => !gifQuery.trim() || `${g.tag} ${g.title}`.toLowerCase().includes(gifQuery.toLowerCase()),
                  ).map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        setActivePopover('none');
                        sendPayload({ type: 'gif', content: `${g.emoji} ${g.title}` });
                      }}
                      className={`p-2.5 rounded-xl bg-gradient-to-r ${g.gradient} text-white text-left font-extrabold text-[11.5px] hover:brightness-110 transition cursor-pointer`}
                    >
                      <div className="text-[20px] leading-none mb-1">{g.emoji}</div>
                      {g.title}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Exact Facebook Bottom Composer Bar: Mic | Image | Sticker | GIF | [Aa  😊] | 👍/Send */}
        <form
          onSubmit={handleSubmit}
          className="px-2 py-2 border-t vtop-border vtop-surface flex items-center gap-1 shrink-0"
          style={{ paddingBottom: 'max(8px, var(--safe-bottom))' }}
        >
          {recording ? (
            <div className="flex-1 flex items-center justify-between px-3 h-9 rounded-full bg-[#176451]/15 text-[#176451]">
              <span className="flex items-center gap-2 text-[13px] font-bold">
                <span className="w-2.5 h-2.5 rounded-full bg-[#176451] animate-pulse" />
                Đang ghi âm {Math.floor(recordSeconds / 60)}:{String(recordSeconds % 60).padStart(2, '0')}
              </span>
              <button
                type="button"
                onClick={toggleVoiceRecording}
                className="px-2.5 py-1 rounded-full bg-[#176451] text-white text-[12px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <Square className="w-3 h-3 fill-current" /> Gửi thoại
              </button>
            </div>
          ) : (
            <>
              {/* Left 4 Facebook Action Icons */}
              <div className="flex items-center shrink-0" style={{ color: theme.accentHex }}>
                <button
                  type="button"
                  onClick={toggleVoiceRecording}
                  title="Gửi tin nhắn thoại"
                  aria-label="Ghi âm thoại"
                  className="w-8 h-8 rounded-full hover:bg-black/8 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"
                >
                  <Mic className="w-[18px] h-[18px]" />
                </button>
                <label
                  title="Đính kèm ảnh / video / tệp"
                  className="w-8 h-8 rounded-full hover:bg-black/8 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"
                >
                  <ImageIcon className="w-[18px] h-[18px]" />
                  <input type="file" accept="image/*,video/*,audio/*,.pdf,.zip,.txt" className="hidden" onChange={handleUpload} />
                </label>
                <button
                  type="button"
                  onClick={() => setActivePopover((v) => (v === 'sticker' ? 'none' : 'sticker'))}
                  title="Chọn nhãn dán (Sticker)"
                  aria-label="Nhãn dán"
                  className={`w-8 h-8 rounded-full hover:bg-black/8 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer ${
                    activePopover === 'sticker' ? 'bg-black/10 dark:bg-white/15' : ''
                  }`}
                >
                  <Sticker className="w-[18px] h-[18px]" />
                </button>
                <button
                  type="button"
                  onClick={() => setActivePopover((v) => (v === 'gif' ? 'none' : 'gif'))}
                  title="Chọn file GIF"
                  aria-label="GIF"
                  className={`w-8 h-8 rounded-full hover:bg-black/8 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer ${
                    activePopover === 'gif' ? 'bg-black/10 dark:bg-white/15' : ''
                  }`}
                >
                  <span className="text-[9.5px] font-black px-1 py-0.5 rounded border-[1.6px] border-current leading-none">
                    GIF
                  </span>
                </button>
              </div>

              {/* Center Pill Input ("Aa") + Inline Emoji Trigger */}
              <div className="flex-1 relative flex items-center min-w-0">
                <input
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    socket?.emit('chat:typing', {
                      conversationId: win.conversationId,
                      isTyping: e.target.value.length > 0,
                    });
                  }}
                  placeholder="Aa"
                  className="w-full h-9 pl-3.5 pr-9 rounded-full vtop-surface-2 text-[14px] outline-none"
                />
                <button
                  type="button"
                  onClick={() => setActivePopover((v) => (v === 'emoji' ? 'none' : 'emoji'))}
                  title="Chọn biểu tượng cảm xúc"
                  aria-label="Emoji"
                  style={{ color: theme.accentHex }}
                  className="absolute right-1 w-7 h-7 rounded-full hover:bg-black/8 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"
                >
                  <Smile className="w-[18px] h-[18px]" />
                </button>
              </div>

              {/* Right Quick Emoji (👍) or Send Button */}
              {text.trim() ? (
                <button
                  type="submit"
                  aria-label="Gửi tin nhắn"
                  style={{ color: theme.accentHex }}
                  className="w-8 h-8 rounded-full hover:bg-black/8 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <SendHorizontal className="w-[19px] h-[19px]" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => sendPayload({ type: 'text', content: custom.quickEmoji })}
                  aria-label={`Gửi ${custom.quickEmoji}`}
                  title={`Gửi ${custom.quickEmoji}`}
                  style={{ color: theme.accentHex }}
                  className="w-8 h-8 rounded-full hover:bg-black/8 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer shrink-0"
                >
                  {custom.quickEmoji === '👍' ? (
                    <ThumbsUp className="w-[19px] h-[19px] fill-current" />
                  ) : (
                    <span className="text-[19px] leading-none">{custom.quickEmoji}</span>
                  )}
                </button>
              )}
            </>
          )}
        </form>
      </div>

      {/* Integrated Outgoing Call Overlay (Voice / Video) */}
      {outgoingCall && (
        <div className="fixed inset-0 z-[95] bg-[#14161D]/95 backdrop-blur-md text-white flex flex-col items-center justify-between py-12 px-6 pointer-events-auto">
          <div className="text-center">
            <Avatar src={other?.avatarUrl} name={title} size="xl" className="mx-auto mb-3" />
            <h2 className="text-[22px] font-extrabold">{title}</h2>
            <p className="text-[15px] text-white/75 mt-1">{outgoingCall.status}</p>
          </div>
          {outgoingCall.callType === 'video' && (
            <div className="relative w-full max-w-[420px] aspect-[3/4] rounded-2xl overflow-hidden bg-black border border-white/10">
              <video ref={remoteVideoRef} autoPlay playsInline className="w-full h-full object-cover" />
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                className="w-28 h-36 object-cover rounded-xl absolute bottom-3 right-3 border border-white/30"
              />
            </div>
          )}
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => {
                const next = !callMic;
                setCallMic(next);
                streamRef.current?.getAudioTracks().forEach((t) => (t.enabled = next));
              }}
              className="w-14 h-14 rounded-full bg-white/15 flex items-center justify-center cursor-pointer"
            >
              {callMic ? <Mic className="w-6 h-6" /> : <MicOff className="w-6 h-6 text-[#176451]" />}
            </button>
            {outgoingCall.callType === 'video' && (
              <button
                type="button"
                onClick={() => {
                  const next = !callCam;
                  setCallCam(next);
                  streamRef.current?.getVideoTracks().forEach((t) => (t.enabled = next));
                }}
                className="w-14 h-14 rounded-full bg-white/15 flex items-center justify-center cursor-pointer"
              >
                {callCam ? <Video className="w-6 h-6" /> : <VideoOff className="w-6 h-6 text-[#176451]" />}
              </button>
            )}
            <button
              type="button"
              onClick={() => endOutgoingCall(true)}
              className="w-16 h-16 rounded-full bg-[#176451] flex items-center justify-center cursor-pointer shadow-lg"
            >
              <PhoneOff className="w-7 h-7" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}

// Facebook-style floating "Tin nhắn mới" popup
function NewMessagePopup() {
  const { user } = useAuth();
  const { closeCompose, openConversation, openChatWithUser } = useChatDock();
  const { showToast } = useToast();
  const confirm = useConfirm();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<UserSummary[]>([]);
  const [selected, setSelected] = useState<UserSummary[]>([]);
  const [groupName, setGroupName] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      const url = q.trim() ? `/search?q=${encodeURIComponent(q.trim())}` : '/users/suggestions';
      apiRequest<any>(url, { skipDedup: true })
        .then((r) => setResults((r.users || []).filter((u: UserSummary) => u.id !== user?.id).slice(0, 8)))
        .catch(() => {});
    }, 180);
    return () => clearTimeout(timer);
  }, [q, user?.id]);

  const toggleSelect = (u: UserSummary) => {
    setSelected((prev) => (prev.some((x) => x.id === u.id) ? prev.filter((x) => x.id !== u.id) : [...prev, u]));
  };

  const startChat = async () => {
    if (selected.length === 0) return;
    try {
      if (selected.length === 1) {
        await openChatWithUser(selected[0].id);
        return;
      }
      const res = await apiRequest<{ conversationId: string }>('/messenger/conversations', {
        method: 'POST',
        body: JSON.stringify({
          type: 'group',
          participantIds: selected.map((u) => u.id),
          name: groupName.trim() || selected.map((u) => u.displayName.split(' ').slice(-1)[0]).join(', '),
        }),
      });
      closeCompose();
      openConversation(res.conversationId);
    } catch (err: any) {
      showToast(err.message || 'Không thể tạo cuộc trò chuyện', 'error');
    }
  };

  return (
    <div
      data-testid="new-message-popup"
      className="pointer-events-auto fixed sm:static inset-0 sm:inset-auto w-full sm:w-[344px] h-[100dvh] sm:h-[472px] vtop-elevated sm:rounded-t-2xl sm:rounded-b-none flex flex-col shadow-2xl overflow-hidden z-[65]"
    >
      <div className="px-3.5 py-3 border-b vtop-border vtop-surface flex items-center justify-between shrink-0">
        <span className="text-[15px] font-extrabold">Tin nhắn mới</span>
        <button
          type="button"
          onClick={closeCompose}
          aria-label="Đóng soạn tin"
          className="w-8 h-8 rounded-full hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center vtop-muted cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="px-3 py-2 border-b vtop-border space-y-2 shrink-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[13px] vtop-muted font-semibold">Đến:</span>
          {selected.map((u) => (
            <span
              key={u.id}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#176451]/18 text-[#176451] text-[12px] font-bold"
            >
              {u.displayName}
              <button type="button" onClick={() => toggleSelect(u)} className="cursor-pointer">
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Nhập tên người dùng..."
            autoFocus
            className="flex-1 min-w-[120px] bg-transparent text-[13.5px] outline-none"
          />
        </div>
        {selected.length >= 2 && (
          <input
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            placeholder="Tên nhóm chat (tuỳ chọn)..."
            className="w-full h-8 px-3 rounded-xl vtop-surface-2 text-[13px] outline-none"
          />
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        <div className="px-2 py-1 text-[11px] font-bold uppercase tracking-wider vtop-muted">Gợi ý</div>
        {results.map((u) => {
          const picked = selected.some((x) => x.id === u.id);
          return (
            <button
              key={u.id}
              type="button"
              onClick={() => {
                if (selected.length === 0) {
                  openChatWithUser(u.id);
                } else {
                  toggleSelect(u);
                }
              }}
              className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2.5 text-left cursor-pointer transition-colors ${
                picked ? 'bg-[#176451]/15' : 'hover:bg-black/5 dark:hover:bg-white/8'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Avatar src={u.avatarUrl} name={u.displayName} size="sm" isOnline={u.isOnline} verified={u.verified} />
                <div className="min-w-0">
                  <div className="text-[13.5px] font-bold truncate">{u.displayName}</div>
                  <div className="text-[11.5px] vtop-muted truncate">@{u.username}</div>
                </div>
              </div>
              <span
                onClick={(e) => {
                  e.stopPropagation();
                  toggleSelect(u);
                }}
                className={`w-5 h-5 rounded-full border-2 flex items-center justify-center text-[11px] font-bold shrink-0 ${
                  picked ? 'bg-[#176451] border-[#176451] text-white' : 'border-white/30'
                }`}
              >
                {picked ? '✓' : ''}
              </span>
            </button>
          );
        })}
      </div>

      {selected.length > 0 && (
        <div className="p-3 border-t vtop-border shrink-0">
          <button
            type="button"
            onClick={startChat}
            className="w-full h-9 rounded-xl bg-gradient-to-r from-[#176451] to-[#176451] text-white text-[13.5px] font-bold cursor-pointer hover:brightness-110 transition"
          >
            {selected.length > 1 ? `Tạo nhóm (${selected.length + 1} người)` : `Nhắn tin với ${selected[0].displayName}`}
          </button>
        </div>
      )}
    </div>
  );
}

export function ChatDock() {
  const { windows, composeOpen, openCompose } = useChatDock();
  const { user } = useAuth();
  if (!user) return null;

  const expandedWindows = windows.filter((w) => !w.minimized);
  const minimizedWindows = windows.filter((w) => w.minimized);

  return (
    <div className="fixed bottom-0 right-4 z-[60] flex items-end gap-3 pointer-events-none">
      {/* Open floating chat windows */}
      {expandedWindows.map((w) => (
        <FloatingChatBox key={w.conversationId} win={w} />
      ))}

      {/* Floating "Tin nhắn mới" popup */}
      {composeOpen && <NewMessagePopup />}

      {/* Right-edge stack: Minimized Chat Head Bubbles + Facebook Compose FAB (desktop) */}
      <div className="hidden sm:flex flex-col items-center gap-1 pb-4 pointer-events-none">
        {minimizedWindows.map((w) => (
          <FloatingChatBox key={w.conversationId} win={w} />
        ))}
        <button
          type="button"
          onClick={openCompose}
          title="Tin nhắn mới"
          aria-label="Soạn tin nhắn mới"
          className="pointer-events-auto w-12 h-12 rounded-full vtop-elevated border vtop-border shadow-2xl flex items-center justify-center hover:scale-105 transition-transform cursor-pointer"
        >
          <SquarePen className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}
