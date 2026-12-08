import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Pin, Plus, Users } from 'lucide-react';
import type { ConversationItem, UserProfile } from '@vtop/shared';
import { AppShell } from '../components/layout/AppShell';
import { Avatar, BottomSheet, Button, EmptyState, IconButton, Input, LoadingIndicator, SearchBar, Tabs } from '../components/ui';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { formatRelativeTime } from '../lib/format';
import { useToast } from '../context/ToastContext';

export function MessengerPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { socket, refreshBadges } = useSocket();
  const { showToast } = useToast();
  const [tab, setTab] = useState<'inbox' | 'requests' | 'archived'>('inbox');
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [showGroup, setShowGroup] = useState(false);
  const [friends, setFriends] = useState<UserProfile[]>([]);
  const [groupName, setGroupName] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const load = async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const qs =
        tab === 'requests' ? '?requests=true' : tab === 'archived' ? '?archived=true' : '';
      const res = await apiRequest<{ conversations: ConversationItem[] }>(`/messenger/conversations${qs}`, {
        skipDedup: true,
      });
      setConversations(res.conversations);
      refreshBadges();
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [tab, user?.id]);

  useEffect(() => {
    if (!socket) return;
    const onMsg = () => load();
    socket.on('chat:message', onMsg);
    return () => {
      socket.off('chat:message', onMsg);
    };
  }, [socket, tab]);

  const openGroupCreator = async () => {
    setShowGroup(true);
    const res = await apiRequest<{ friends: UserProfile[] }>('/users/friends/list');
    setFriends(res.friends);
  };

  const createGroup = async () => {
    if (selectedIds.length === 0) {
      showToast('Chọn ít nhất 1 người bạn để tạo nhóm', 'error');
      return;
    }
    const res = await apiRequest<{ conversationId: string }>('/messenger/conversations', {
      method: 'POST',
      body: JSON.stringify({ type: 'group', name: groupName.trim() || 'Nhóm VTOP', participantIds: selectedIds }),
    });
    setShowGroup(false);
    setGroupName('');
    setSelectedIds([]);
    navigate(`/messages/${res.conversationId}`);
  };

  if (!user) {
    return (
      <AppShell>
        <div className="p-4">
          <EmptyState
            title="VTOP Messenger"
            description="Đăng nhập để nhắn tin thời gian thực và gọi video với bạn bè."
            action={<Button onClick={() => navigate('/auth')}>Đăng nhập</Button>}
          />
        </div>
      </AppShell>
    );
  }

  const filtered = conversations.filter((c) => {
    if (!search.trim()) return true;
    const other = c.participants.find((p) => p.id !== user.id);
    const label = c.type === 'group' ? c.name || 'Nhóm' : other?.displayName || '';
    return label.toLowerCase().includes(search.toLowerCase());
  });

  return (
    <AppShell>
      <div className="vtop-surface px-4 pt-3 pb-2 space-y-2.5">
        <div className="flex items-center justify-between">
          <h1 className="text-[22px] font-bold">Tin nhắn</h1>
          <IconButton label="Tạo nhóm chat" onClick={openGroupCreator}>
            <Plus className="w-5 h-5" />
          </IconButton>
        </div>
        <SearchBar value={search} onChange={setSearch} placeholder="Tìm kiếm cuộc trò chuyện..." />
      </div>

      <Tabs
        tabs={[
          { id: 'inbox', label: 'Hộp thư' },
          { id: 'requests', label: 'Tin nhắn chờ' },
          { id: 'archived', label: 'Lưu trữ' },
        ]}
        activeId={tab}
        onChange={(id) => setTab(id as any)}
      />

      {loading ? (
        <LoadingIndicator />
      ) : filtered.length === 0 ? (
        <div className="p-4">
          <EmptyState
            title="Chưa có cuộc trò chuyện nào"
            description="Nhắn tin với bạn bè từ trang Bạn bè hoặc tạo nhóm trò chuyện mới."
            action={<Button onClick={() => navigate('/friends')}>Tìm bạn bè</Button>}
          />
        </div>
      ) : (
        <div className="divide-y vtop-border vtop-surface">
          {filtered.map((c) => {
            const other = c.participants.find((p) => p.id !== user.id) || c.participants[0];
            const title = c.type === 'group' ? c.name || 'Nhóm trò chuyện' : other?.displayName || 'Người dùng';
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => navigate(`/messages/${c.id}`)}
                className="w-full px-3.5 py-3 flex items-center gap-3 text-left hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
              >
                <Avatar
                  src={c.type === 'group' ? c.avatarUrl : other?.avatarUrl}
                  name={title}
                  isOnline={c.type === 'direct' && other?.isOnline}
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[16px] font-bold truncate flex items-center gap-1">
                      {c.isPinned && <Pin className="w-3.5 h-3.5 text-[#1877F2]" />}
                      {c.type === 'group' && <Users className="w-3.5 h-3.5 vtop-muted" />}
                      {title}
                    </span>
                    <span className="text-[12px] vtop-muted shrink-0">
                      {c.lastMessage ? formatRelativeTime(c.lastMessage.createdAt) : ''}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-0.5">
                    <span
                      className={`text-[14px] truncate ${
                        c.unreadCount > 0 ? 'font-bold text-[var(--vtop-text)]' : 'vtop-muted'
                      }`}
                    >
                      {c.lastMessage ? c.lastMessage.content || `[${c.lastMessage.type}]` : 'Bắt đầu cuộc trò chuyện'}
                    </span>
                    {c.unreadCount > 0 && (
                      <span className="min-w-[20px] h-[20px] px-1.5 rounded-full bg-[#1877F2] text-white text-[12px] font-bold flex items-center justify-center">
                        {c.unreadCount}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      <BottomSheet open={showGroup} onClose={() => setShowGroup(false)} title="Tạo nhóm trò chuyện">
        <div className="space-y-3">
          <Input label="Tên nhóm" placeholder="Ví dụ: Hội bạn thân VTOP" value={groupName} onChange={(e) => setGroupName(e.target.value)} />
          <div className="text-[14px] font-semibold">Chọn thành viên ({selectedIds.length})</div>
          <div className="max-h-60 overflow-y-auto space-y-1.5">
            {friends.map((f) => {
              const checked = selectedIds.includes(f.id);
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() =>
                    setSelectedIds((prev) => (checked ? prev.filter((id) => id !== f.id) : [...prev, f.id]))
                  }
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border cursor-pointer ${
                    checked ? 'border-[#1877F2] bg-[#1877F2]/10' : 'vtop-border'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Avatar src={f.avatarUrl} name={f.displayName} size="sm" />
                    <span className="text-[15px] font-medium">{f.displayName}</span>
                  </div>
                  <span className="text-[14px] font-bold text-[#1877F2]">{checked ? '✓' : '+'}</span>
                </button>
              );
            })}
          </div>
          <Button fullWidth onClick={createGroup}>
            Tạo nhóm
          </Button>
        </div>
      </BottomSheet>
    </AppShell>
  );
}
