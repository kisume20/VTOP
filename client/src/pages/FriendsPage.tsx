import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageCircle, UserCheck, UserPlus, UserX } from 'lucide-react';
import type { UserProfile } from '@vtop/shared';
import { AppShell } from '../components/layout/AppShell';
import { Avatar, Button, EmptyState, LoadingIndicator, Tabs } from '../components/ui';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export function FriendsPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();
  const [tab, setTab] = useState<'requests' | 'suggestions' | 'friends'>('requests');
  const [incoming, setIncoming] = useState<Array<{ requestId: string; user: UserProfile }>>([]);
  const [suggestions, setSuggestions] = useState<UserProfile[]>([]);
  const [friends, setFriends] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [reqRes, sugRes, frRes] = await Promise.all([
        apiRequest<{ incoming: Array<{ requestId: string; user: UserProfile }> }>('/users/friends/requests', { skipDedup: true }),
        apiRequest<{ users: UserProfile[] }>('/users/friends/suggestions', { skipDedup: true }),
        apiRequest<{ friends: UserProfile[] }>('/users/friends/list', { skipDedup: true }),
      ]);
      setIncoming(reqRes.incoming);
      setSuggestions(sugRes.users);
      setFriends(frRes.friends);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [user?.id]);

  const sendRequest = async (targetId: string) => {
    try {
      await apiRequest(`/users/${targetId}/friend-request`, { method: 'POST' });
      showToast('Đã gửi lời mời kết bạn', 'success');
      await load();
    } catch (err: any) {
      showToast(err.message || 'Thao tác thất bại', 'error');
    }
  };

  const acceptRequest = async (targetId: string) => {
    try {
      await apiRequest(`/users/${targetId}/friend-accept`, { method: 'POST' });
      showToast('Đã chấp nhận lời mời kết bạn!', 'success');
      await load();
    } catch (err: any) {
      showToast(err.message || 'Thao tác thất bại', 'error');
    }
  };

  const removeFriend = async (targetId: string) => {
    await apiRequest(`/users/${targetId}/friend`, { method: 'DELETE' });
    showToast('Đã cập nhật danh sách bạn bè');
    await load();
  };

  const startChat = async (targetId: string) => {
    const res = await apiRequest<{ conversationId: string }>('/messenger/conversations', {
      method: 'POST',
      body: JSON.stringify({ type: 'direct', participantIds: [targetId] }),
    });
    navigate(`/messages/${res.conversationId}`);
  };

  if (!user) {
    return (
      <AppShell>
        <div className="p-4">
          <EmptyState
            title="Kết nối bạn bè trên VTOP"
            description="Đăng nhập để xem lời mời kết bạn, gợi ý và danh sách bạn bè của bạn."
            action={<Button onClick={() => navigate('/auth')}>Đăng nhập</Button>}
          />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="vtop-surface px-4 pt-3 pb-2">
        <h1 className="text-[22px] font-bold">Bạn bè</h1>
      </div>
      <Tabs
        tabs={[
          { id: 'requests', label: 'Lời mời', count: incoming.length },
          { id: 'suggestions', label: 'Gợi ý' },
          { id: 'friends', label: 'Bạn bè', count: friends.length },
        ]}
        activeId={tab}
        onChange={(id) => setTab(id as any)}
      />

      {loading ? (
        <LoadingIndicator />
      ) : (
        <div className="p-3 space-y-2.5">
          {tab === 'requests' &&
            (incoming.length === 0 ? (
              <EmptyState title="Không có lời mời kết bạn mới" description="Khi có ai đó gửi lời mời kết bạn, thông tin sẽ hiển thị tại đây." />
            ) : (
              incoming.map(({ requestId, user: u }) => (
                <div key={requestId} className="vtop-surface rounded-xl border vtop-border p-3 flex items-center gap-3">
                  <button type="button" onClick={() => navigate(`/profile/${u.username}`)} className="cursor-pointer">
                    <Avatar src={u.avatarUrl} name={u.displayName} size="lg" verified={u.verified} />
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className="text-[16px] font-bold truncate">{u.displayName}</div>
                    <div className="text-[13px] vtop-muted mb-2">{u.mutualFriendCount || 0} bạn chung</div>
                    <div className="flex gap-2">
                      <Button size="sm" className="flex-1" onClick={() => acceptRequest(u.id)}>
                        <UserCheck className="w-4 h-4" /> Xác nhận
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => removeFriend(u.id)}>
                        Xóa
                      </Button>
                    </div>
                  </div>
                </div>
              ))
            ))}

          {tab === 'suggestions' &&
            (suggestions.length === 0 ? (
              <EmptyState title="Chưa có gợi ý mới" />
            ) : (
              suggestions.map((u) => (
                <div key={u.id} className="vtop-surface rounded-xl border vtop-border p-3 flex items-center gap-3">
                  <button type="button" onClick={() => navigate(`/profile/${u.username}`)} className="cursor-pointer">
                    <Avatar src={u.avatarUrl} name={u.displayName} size="lg" verified={u.verified} />
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className="text-[16px] font-bold truncate">{u.displayName}</div>
                    <div className="text-[13px] vtop-muted mb-2">@{u.username} · {u.mutualFriendCount || 0} bạn chung</div>
                    <Button size="sm" fullWidth onClick={() => sendRequest(u.id)}>
                      <UserPlus className="w-4 h-4" /> Thêm bạn bè
                    </Button>
                  </div>
                </div>
              ))
            ))}

          {tab === 'friends' &&
            (friends.length === 0 ? (
              <EmptyState title="Chưa có bạn bè nào" description="Hãy gửi lời mời kết bạn ở mục Gợi ý nhé!" />
            ) : (
              friends.map((u) => (
                <div key={u.id} className="vtop-surface rounded-xl border vtop-border p-3 flex items-center gap-3">
                  <button type="button" onClick={() => navigate(`/profile/${u.username}`)} className="cursor-pointer">
                    <Avatar src={u.avatarUrl} name={u.displayName} isOnline={u.isOnline} verified={u.verified} />
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className="text-[16px] font-bold truncate">{u.displayName}</div>
                    <div className="text-[13px] vtop-muted">@{u.username}</div>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => startChat(u.id)}>
                    <MessageCircle className="w-4 h-4" />
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => removeFriend(u.id)} aria-label="Hủy kết bạn">
                    <UserX className="w-4 h-4 text-[#E41E3F]" />
                  </Button>
                </div>
              ))
            ))}
        </div>
      )}
    </AppShell>
  );
}
