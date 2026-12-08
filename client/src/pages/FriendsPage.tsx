import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MapPin, MessageCircle, UserCheck, UserPlus, UserX } from 'lucide-react';
import type { UserProfile } from '@vtop/shared';
import { AppShell } from '../components/layout/AppShell';
import { Avatar, Button, EmptyState, LoadingIndicator, Tabs } from '../components/ui';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { useChatDock } from '../context/ChatDockContext';

export function FriendsPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { socket } = useSocket();
  const { showToast } = useToast();
  const confirm = useConfirm();
  const { openChatWithUser } = useChatDock();
  const [tab, setTab] = useState<'requests' | 'suggestions' | 'friends'>('suggestions');
  const [distanceFilter, setDistanceFilter] = useState<'all' | '1km' | '5km' | 'friends'>('all');
  const [region, setRegion] = useState<'TP.HCM, Việt Nam' | 'Hà Nội, Việt Nam' | 'Vientiane, Lào'>('TP.HCM, Việt Nam');
  const [incoming, setIncoming] = useState<Array<{ requestId: string; user: UserProfile }>>([]);
  const [suggestions, setSuggestions] = useState<UserProfile[]>([]);
  const [friends, setFriends] = useState<UserProfile[]>([]);
  const [closeFriendIds, setCloseFriendIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);

  const load = async (silent = false) => {
    if (!user) {
      setLoading(false);
      return;
    }
    if (!silent) setLoading(true);
    try {
      const [reqRes, sugRes, frRes, cfRes] = await Promise.all([
        apiRequest<{ incoming: Array<{ requestId: string; user: UserProfile }> }>('/users/friends/requests', { skipDedup: true }),
        apiRequest<{ users: UserProfile[] }>('/users/friends/suggestions', { skipDedup: true }),
        apiRequest<{ friends: UserProfile[] }>('/users/friends/list', { skipDedup: true }),
        apiRequest<{ friendIds: string[] }>('/engagement/close-friends', { skipDedup: true }).catch(() => ({ friendIds: [] })),
      ]);
      setIncoming(reqRes.incoming);
      setSuggestions(sugRes.users);
      setFriends(frRes.friends);
      setCloseFriendIds(new Set(cfRes.friendIds));
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    load(false);
  }, [user?.id]);

  useEffect(() => {
    if (!socket || !user) return;
    const onFriendsUpdated = () => load(true);
    socket.on('friends:updated', onFriendsUpdated);
    return () => {
      socket.off('friends:updated', onFriendsUpdated);
    };
  }, [socket, user?.id]);

  const sendRequest = async (targetId: string) => {
    try {
      await apiRequest(`/users/${targetId}/friend-request`, { method: 'POST' });
      showToast('Đã gửi lời mời kết bạn', 'success');
      await load(true);
    } catch (err: any) {
      showToast(err.message || 'Thao tác thất bại', 'error');
    }
  };

  const acceptRequest = async (targetId: string) => {
    try {
      await apiRequest(`/users/${targetId}/friend-accept`, { method: 'POST' });
      showToast('Đã chấp nhận lời mời kết bạn!', 'success');
      await load(true);
    } catch (err: any) {
      showToast(err.message || 'Thao tác thất bại', 'error');
    }
  };

  const removeFriend = async (targetId: string) => {
    const ok = await confirm({
      title: 'Hủy kết bạn?',
      description: 'Bạn có chắc chắn muốn xóa người này khỏi danh sách bạn bè?',
      confirmText: 'Hủy kết bạn',
      variant: 'danger',
    });
    if (!ok) return;
    await apiRequest(`/users/${targetId}/friend`, { method: 'DELETE' });
    showToast('Đã cập nhật danh sách bạn bè');
    await load(true);
  };

  const startChat = async (targetId: string) => {
    await openChatWithUser(targetId);
  };

  const toggleCloseFriend = async (targetId: string, name: string) => {
    try {
      const res = await apiRequest<{ isCloseFriend: boolean }>(`/engagement/close-friends/${targetId}`, { method: 'POST' });
      setCloseFriendIds((prev) => {
        const next = new Set(prev);
        if (res.isCloseFriend) next.add(targetId);
        else next.delete(targetId);
        return next;
      });
      showToast(res.isCloseFriend ? `💚 Đã thêm ${name} vào Bạn thân!` : `Đã gỡ ${name} khỏi danh sách Bạn thân`, 'success');
    } catch {
      showToast('Không thể cập nhật Bạn thân', 'error');
    }
  };

  const sendWave = async (targetId: string, name: string) => {
    try {
      await apiRequest(`/engagement/wave/${targetId}`, { method: 'POST' });
      showToast(`👋 Đã vẫy tay chào ${name}!`, 'success');
    } catch (err: any) {
      showToast(err.message || 'Không thể vẫy tay lúc này', 'error');
    }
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
      <div className="px-4 pt-4 pb-3 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-[24px] font-extrabold">Tìm bạn quanh đây</h1>
            <p className="text-[13.5px] vtop-muted">Gặp gỡ và kết nối với những người đang ở gần bạn.</p>
          </div>
          <button
            type="button"
            onClick={() =>
              setRegion((r) =>
                r === 'TP.HCM, Việt Nam'
                  ? 'Hà Nội, Việt Nam'
                  : r === 'Hà Nội, Việt Nam'
                    ? 'Vientiane, Lào'
                    : 'TP.HCM, Việt Nam',
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl vtop-pill-mint text-[13px] cursor-pointer"
          >
            <MapPin className="w-4 h-4" />
            <span>{region} · Đổi khu vực</span>
          </button>
        </div>

        {/* Interactive Emerald Nearby Map Card (from VTOP_GUI_BAN) */}
        <div className="vtop-nearby-map relative h-[210px] sm:h-[250px] rounded-[24px] overflow-hidden">
          <span className="absolute top-3.5 left-3.5 px-3 py-1.5 rounded-full bg-white/95 dark:bg-[#171E1B]/95 text-[#176451] dark:text-[#8FE3C4] text-[12px] font-extrabold shadow-sm inline-flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5" /> {region.toUpperCase()}
          </span>
          {[
            { top: '38%', left: '28%', label: 'M', name: 'Minh Anh · 500m' },
            { top: '56%', left: '62%', label: 'Q', name: 'Quốc Bảo · 1.2km' },
            { top: '26%', left: '74%', label: 'L', name: 'Linh Trần · 2.4km' },
            { top: '64%', left: '18%', label: 'K', name: 'Kim Anh · 3.1km' },
          ].map((pin) => (
            <button
              key={pin.name}
              type="button"
              title={pin.name}
              onClick={() => showToast(`📍 ${pin.name}`, 'info')}
              style={{ top: pin.top, left: pin.left }}
              className="absolute -translate-x-1/2 -translate-y-1/2 w-11 h-11 rounded-full rounded-bl-none -rotate-45 bg-white p-1 shadow-lg hover:scale-110 transition-transform cursor-pointer"
            >
              <span className="w-full h-full rounded-full bg-[#176451] text-white rotate-45 flex items-center justify-center text-[14px] font-extrabold">
                {pin.label}
              </span>
            </button>
          ))}
        </div>

        {/* Distance Filter Pills */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'all', label: 'Tất cả' },
              { id: '1km', label: 'Trong 1 km' },
              { id: '5km', label: 'Trong 5 km' },
              { id: 'friends', label: 'Bạn bè' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setDistanceFilter(f.id);
                if (f.id === 'friends') setTab('friends');
                else setTab('suggestions');
              }}
              className={`px-4 py-2 rounded-full text-[13px] font-bold border transition-colors cursor-pointer shrink-0 ${
                distanceFilter === f.id
                  ? 'bg-[#176451] text-white border-[#176451]'
                  : 'vtop-surface vtop-border vtop-muted hover:text-[var(--vtop-text)]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="vtop-elevated sm:rounded-[20px] mx-0 sm:mx-4 overflow-hidden">
        <Tabs
          tabs={[
            { id: 'suggestions', label: 'Gợi ý quanh đây' },
            { id: 'requests', label: 'Lời mời', count: incoming.length },
            { id: 'friends', label: 'Bạn bè', count: friends.length },
          ]}
          activeId={tab}
          onChange={(id) => setTab(id as any)}
        />
      </div>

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
                    <div className="flex items-center gap-2">
                      <Button size="sm" variant="secondary" onClick={() => sendWave(u.id, u.displayName)} title="Vẫy tay chào làm quen">
                        👋 Vẫy tay
                      </Button>
                      <Button size="sm" className="flex-1" onClick={() => sendRequest(u.id)}>
                        <UserPlus className="w-4 h-4" /> Thêm bạn bè
                      </Button>
                    </div>
                  </div>
                </div>
              ))
            ))}

          {tab === 'friends' &&
            (friends.length === 0 ? (
              <EmptyState title="Chưa có bạn bè nào" description="Hãy gửi lời mời kết bạn ở mục Gợi ý nhé!" />
            ) : (
              friends.map((u) => {
                const isClose = closeFriendIds.has(u.id);
                return (
                  <div key={u.id} className="vtop-surface rounded-xl border vtop-border p-3 flex items-center gap-3">
                    <button type="button" onClick={() => navigate(`/profile/${u.username}`)} className="cursor-pointer">
                      <Avatar
                        src={u.avatarUrl}
                        name={u.displayName}
                        isOnline={u.isOnline}
                        verified={u.verified}
                        ring={isClose}
                      />
                    </button>
                    <div className="flex-1 min-w-0">
                      <div className="text-[16px] font-bold truncate flex items-center gap-1.5">
                        <span className="truncate">{u.displayName}</span>
                        {isClose && (
                          <span className="px-1.5 py-0.5 rounded-full bg-[#EAF3E9] text-[#176451] text-[10.5px] font-extrabold shrink-0">
                            💚 Bạn thân
                          </span>
                        )}
                      </div>
                      <div className="text-[13px] vtop-muted">@{u.username}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleCloseFriend(u.id, u.displayName)}
                      title={isClose ? 'Bỏ Bạn thân' : 'Thêm vào Bạn thân (Close Friends)'}
                      className={`px-2.5 h-9 rounded-xl text-[12px] font-bold cursor-pointer transition shrink-0 ${
                        isClose ? 'bg-[#176451] text-white' : 'vtop-surface-2 vtop-muted hover:text-[#176451]'
                      }`}
                    >
                      {isClose ? '💚 Thân' : '☆ Bạn thân'}
                    </button>
                    <Button size="sm" variant="secondary" onClick={() => startChat(u.id)}>
                      <MessageCircle className="w-4 h-4" />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => removeFriend(u.id)} aria-label="Hủy kết bạn">
                      <UserX className="w-4 h-4 text-[#F0445D]" />
                    </Button>
                  </div>
                );
              })
            ))}
        </div>
      )}
    </AppShell>
  );
}
