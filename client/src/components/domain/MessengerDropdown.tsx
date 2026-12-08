import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BellOff,
  BellRing,
  Check,
  CheckCheck,
  Maximize2,
  MoreHorizontal,
  Search,
  SquarePen,
  User as UserIcon,
  Users,
} from 'lucide-react';
import type { ConversationItem, UserSummary } from '@vtop/shared';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { useChatDock } from '../../context/ChatDockContext';
import { useToast } from '../../context/ToastContext';
import { apiRequest } from '../../lib/api';
import { formatRelativeTime } from '../../lib/format';
import { animateDropdownIn } from '../../lib/gsapMotion';
import { Avatar } from '../ui';

type FilterTab = 'all' | 'unread' | 'groups' | 'requests';

export function MessengerDropdown({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { socket, refreshBadges } = useSocket();
  const { openConversation, openChatWithUser, openCompose } = useChatDock();
  const { showToast } = useToast();

  const panelRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<FilterTab>('all');
  const [query, setQuery] = useState('');
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [requestConvs, setRequestConvs] = useState<ConversationItem[]>([]);
  const [userResults, setUserResults] = useState<UserSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [rowMenuId, setRowMenuId] = useState<string | null>(null);

  const loadConversations = async () => {
    setLoading(true);
    try {
      const [mainRes, reqRes] = await Promise.all([
        apiRequest<{ conversations: ConversationItem[] }>('/messenger/conversations', { skipDedup: true }),
        apiRequest<{ conversations: ConversationItem[] }>('/messenger/conversations?requests=true', { skipDedup: true }),
      ]);
      setConversations(mainRes.conversations);
      setRequestConvs(reqRes.conversations);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    loadConversations();
    animateDropdownIn(panelRef.current);
  }, [open]);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const t = setTimeout(() => document.addEventListener('mousedown', onDown), 20);
    return () => {
      clearTimeout(t);
      document.removeEventListener('mousedown', onDown);
    };
  }, [open, onClose]);

  // Live refresh when a message arrives while dropdown is open
  useEffect(() => {
    if (!open || !socket) return;
    const onNew = () => loadConversations();
    socket.on('chat:message', onNew);
    return () => {
      socket.off('chat:message', onNew);
    };
  }, [open, socket]);

  // Search users on Messenger when typing a query
  useEffect(() => {
    const q = query.trim();
    if (!open || !q) {
      setUserResults([]);
      return;
    }
    const timer = setTimeout(() => {
      apiRequest<{ users: UserSummary[] }>(`/search?q=${encodeURIComponent(q)}`, { skipDedup: true })
        .then((r) => setUserResults((r.users || []).filter((u) => u.id !== user?.id).slice(0, 5)))
        .catch(() => {});
    }, 200);
    return () => clearTimeout(timer);
  }, [query, open, user?.id]);

  const filtered = useMemo(() => {
    const base = tab === 'requests' ? requestConvs : conversations;
    const q = query.trim().toLowerCase();
    return base.filter((c) => {
      if (tab === 'unread' && c.unreadCount === 0) return false;
      if (tab === 'groups' && c.type !== 'group') return false;
      if (!q) return true;
      const other = c.participants.find((p) => p.id !== user?.id) || c.participants[0];
      const title = (c.type === 'group' ? c.name || 'Nhóm chat' : other?.displayName || '').toLowerCase();
      const preview = (c.lastMessage?.content || '').toLowerCase();
      return title.includes(q) || preview.includes(q);
    });
  }, [conversations, requestConvs, tab, query, user?.id]);

  const markAllRead = async () => {
    setHeaderMenuOpen(false);
    try {
      await apiRequest('/messenger/read-all', { method: 'POST' });
      setConversations((prev) => prev.map((c) => ({ ...c, unreadCount: 0 })));
      refreshBadges();
      showToast('Đã đánh dấu tất cả là đã đọc', 'success');
    } catch {
      showToast('Không thể cập nhật trạng thái đọc', 'error');
    }
  };

  const toggleConversationPref = async (c: ConversationItem, patch: { isMuted?: boolean; markedUnread?: boolean }) => {
    setRowMenuId(null);
    try {
      await apiRequest(`/messenger/conversations/${c.id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      await loadConversations();
      refreshBadges();
    } catch {
      showToast('Thao tác thất bại', 'error');
    }
  };

  const formatPreview = (c: ConversationItem) => {
    const m = c.lastMessage;
    if (!m) return 'Bắt đầu cuộc trò chuyện';
    const isMe = m.sender.id === user?.id;
    const prefix = isMe ? 'Bạn: ' : c.type === 'group' ? `${m.sender.displayName.split(' ').slice(-1)[0]}: ` : '';
    if (m.isRecalled) return `${prefix}Tin nhắn đã thu hồi`;
    if (m.type === 'image') return `${prefix}đã gửi một ảnh`;
    if (m.type === 'video') return `${prefix}đã gửi một video`;
    if (m.type === 'voice') return `${prefix}đã gửi tin nhắn thoại`;
    if (m.type === 'sticker') return `${prefix}đã gửi một nhãn dán`;
    if (m.type === 'gif') return `${prefix}đã gửi một file GIF`;
    if (m.type === 'file') return `${prefix}đã gửi một file đính kèm`;
    return `${prefix}${m.content}`;
  };

  if (!open) return null;

  return (
    <div
      ref={panelRef}
      data-testid="messenger-dropdown"
      className="absolute right-0 top-[52px] z-50 w-[348px] sm:w-[376px] vtop-elevated rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[min(82vh,640px)]"
    >
      {/* Top Header: "Đoạn chat" + ... + Expand + Compose */}
      <div className="px-4 pt-3.5 pb-2 flex items-center justify-between gap-2 shrink-0">
        <h3 className="text-[22px] font-extrabold tracking-tight">Đoạn chat</h3>
        <div className="flex items-center gap-1 relative">
          <button
            type="button"
            onClick={() => setHeaderMenuOpen((v) => !v)}
            aria-label="Tùy chọn đoạn chat"
            title="Tùy chọn"
            className="w-8 h-8 rounded-full hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center vtop-muted hover:text-[var(--vtop-text)] cursor-pointer transition-colors"
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              navigate('/messages');
            }}
            aria-label="Xem tất cả trong Messenger"
            title="Mở toàn màn hình Messenger"
            className="w-8 h-8 rounded-full hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center vtop-muted hover:text-[var(--vtop-text)] cursor-pointer transition-colors"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              openCompose();
            }}
            aria-label="Tin nhắn mới"
            title="Soạn tin nhắn mới"
            className="w-8 h-8 rounded-full hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center vtop-muted hover:text-[var(--vtop-text)] cursor-pointer transition-colors"
          >
            <SquarePen className="w-4 h-4" />
          </button>

          {headerMenuOpen && (
            <div className="absolute right-0 top-9 z-30 w-[230px] vtop-elevated rounded-xl p-1.5 shadow-2xl border vtop-border">
              <button
                type="button"
                onClick={markAllRead}
                className="w-full px-3 py-2 rounded-lg text-[13px] font-semibold flex items-center gap-2.5 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <CheckCheck className="w-4 h-4 text-[#0084FF]" />
                Đánh dấu tất cả là đã đọc
              </button>
              <button
                type="button"
                onClick={() => {
                  setHeaderMenuOpen(false);
                  setTab('requests');
                }}
                className="w-full px-3 py-2 rounded-lg text-[13px] font-semibold flex items-center gap-2.5 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <Users className="w-4 h-4 text-[#FF2E5B]" />
                Tin nhắn đang chờ ({requestConvs.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setHeaderMenuOpen(false);
                  onClose();
                  openCompose();
                }}
                className="w-full px-3 py-2 rounded-lg text-[13px] font-semibold flex items-center gap-2.5 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <SquarePen className="w-4 h-4 text-[#10B981]" />
                Tạo đoạn chat / nhóm mới
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Search Bar: "Tìm kiếm trên Messenger" */}
      <div className="px-4 pb-2.5 shrink-0">
        <div className="relative flex items-center">
          <Search className="w-4 h-4 vtop-muted absolute left-3.5 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm kiếm trên Messenger"
            className="w-full h-[38px] pl-10 pr-3 rounded-full vtop-surface-2 text-[14px] outline-none focus:ring-1 focus:ring-[#0084FF]/60"
          />
        </div>
      </div>

      {/* Filter Pills: Tất cả | Chưa đọc | Nhóm | Tin nhắn chờ */}
      <div className="px-4 pb-2.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
        {(
          [
            { id: 'all', label: 'Tất cả' },
            { id: 'unread', label: 'Chưa đọc' },
            { id: 'groups', label: 'Nhóm' },
            { id: 'requests', label: requestConvs.length ? `Chờ (${requestConvs.length})` : 'Tin nhắn chờ' },
          ] as Array<{ id: FilterTab; label: string }>
        ).map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-1.5 rounded-full text-[13px] font-bold transition-colors cursor-pointer shrink-0 ${
                active
                  ? 'bg-[#0084FF]/18 text-[#3897FF]'
                  : 'hover:bg-black/5 dark:hover:bg-white/8 text-[var(--vtop-text)]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Scrollable Conversations List */}
      <div className="flex-1 overflow-y-auto px-2 pb-2 space-y-0.5">
        {/* Live user matches when searching */}
        {query.trim() && userResults.length > 0 && (
          <div className="mb-2 pb-2 border-b vtop-border">
            <div className="px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider vtop-muted">
              Mọi người trên VTOP
            </div>
            {userResults.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={async () => {
                  onClose();
                  await openChatWithUser(u.id);
                }}
                className="w-full px-2.5 py-2 rounded-xl flex items-center gap-3 hover:bg-black/5 dark:hover:bg-white/8 text-left cursor-pointer"
              >
                <Avatar src={u.avatarUrl} name={u.displayName} size="md" isOnline={u.isOnline} verified={u.verified} />
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-bold truncate">{u.displayName}</div>
                  <div className="text-[12px] vtop-muted truncate">@{u.username} · Nhấn để nhắn tin</div>
                </div>
              </button>
            ))}
          </div>
        )}

        {loading && conversations.length === 0 ? (
          <div className="py-10 text-center text-[13px] vtop-muted">Đang tải đoạn chat...</div>
        ) : filtered.length === 0 ? (
          <div className="py-10 px-4 text-center text-[14px] vtop-muted">
            {tab === 'unread'
              ? 'Không có tin nhắn chưa đọc nào 🎉'
              : tab === 'groups'
                ? 'Chưa có nhóm chat nào. Bấm nút Soạn tin để tạo nhóm!'
                : tab === 'requests'
                  ? 'Không có tin nhắn đang chờ.'
                  : 'Không tìm thấy đoạn chat phù hợp.'}
          </div>
        ) : (
          filtered.map((c) => {
            const other = c.participants.find((p) => p.id !== user?.id) || c.participants[0];
            const label = c.type === 'group' ? c.name || 'Nhóm chat' : other?.displayName || 'Người dùng';
            const unread = c.unreadCount > 0;
            return (
              <div
                key={c.id}
                className="group relative flex items-center rounded-xl hover:bg-black/5 dark:hover:bg-white/8 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    openConversation(c.id);
                  }}
                  className="flex-1 min-w-0 px-2.5 py-2.5 flex items-center gap-3 text-left cursor-pointer"
                >
                  <Avatar
                    src={c.type === 'group' ? c.avatarUrl : other?.avatarUrl}
                    name={label}
                    size="lg"
                    isOnline={c.type === 'direct' && other?.isOnline}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className={`text-[14px] truncate ${unread ? 'font-extrabold' : 'font-semibold'}`}>
                        {label}
                      </span>
                      {c.isMuted && <BellOff className="w-3.5 h-3.5 vtop-muted shrink-0" />}
                    </div>
                    <div className="flex items-center gap-1 mt-0.5 text-[12.5px]">
                      <span className={`truncate ${unread ? 'font-bold text-[var(--vtop-text)]' : 'vtop-muted'}`}>
                        {formatPreview(c)}
                      </span>
                      {c.lastMessage && (
                        <>
                          <span className="vtop-muted shrink-0">·</span>
                          <span className="vtop-muted shrink-0 text-[12px]">
                            {formatRelativeTime(c.lastMessage.createdAt)}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  {unread && <span className="w-3 h-3 rounded-full bg-[#0084FF] shrink-0" />}
                </button>

                {/* Hover ... Action Menu */}
                <div className="relative pr-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setRowMenuId((prev) => (prev === c.id ? null : c.id));
                    }}
                    aria-label="Tùy chọn hội thoại"
                    className="w-8 h-8 rounded-full vtop-surface border vtop-border shadow-md flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>

                  {rowMenuId === c.id && (
                    <div className="absolute right-2 top-9 z-40 w-[210px] vtop-elevated rounded-xl p-1.5 shadow-2xl border vtop-border">
                      <button
                        type="button"
                        onClick={() => toggleConversationPref(c, { markedUnread: !unread })}
                        className="w-full px-2.5 py-2 rounded-lg text-[13px] font-semibold flex items-center gap-2 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                      >
                        <Check className="w-4 h-4 text-[#0084FF]" />
                        {unread ? 'Đánh dấu là đã đọc' : 'Đánh dấu là chưa đọc'}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleConversationPref(c, { isMuted: !c.isMuted })}
                        className="w-full px-2.5 py-2 rounded-lg text-[13px] font-semibold flex items-center gap-2 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                      >
                        {c.isMuted ? (
                          <>
                            <BellRing className="w-4 h-4 text-[#10B981]" /> Bật thông báo
                          </>
                        ) : (
                          <>
                            <BellOff className="w-4 h-4 vtop-muted" /> Tắt thông báo
                          </>
                        )}
                      </button>
                      {c.type === 'direct' && other && (
                        <button
                          type="button"
                          onClick={() => {
                            setRowMenuId(null);
                            onClose();
                            navigate(`/profile/${other.username}`);
                          }}
                          className="w-full px-2.5 py-2 rounded-lg text-[13px] font-semibold flex items-center gap-2 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                        >
                          <UserIcon className="w-4 h-4 vtop-muted" />
                          Xem trang cá nhân
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Sticky Footer: Xem tất cả trong Messenger */}
      <div className="border-t vtop-border py-2.5 text-center shrink-0 vtop-surface">
        <button
          type="button"
          onClick={() => {
            onClose();
            navigate('/messages');
          }}
          className="text-[14px] font-bold text-[#3897FF] hover:underline cursor-pointer"
        >
          Xem tất cả trong Messenger
        </button>
      </div>
    </div>
  );
}
