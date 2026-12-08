import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Hash, MessageCircle, Trophy, UserPlus, Users } from 'lucide-react';
import type { UserProfile } from '@vtop/shared';
import { Avatar, Button } from '../ui';
import { UserHoverCard } from './UserHoverCard';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { useToast } from '../../context/ToastContext';
import { useChatDock } from '../../context/ChatDockContext';
import { useStaggerReveal } from '../../lib/gsapMotion';

export function DiscoverySidebar() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { socket } = useSocket();
  const { showToast } = useToast();
  const { openChatWithUser } = useChatDock();
  const [rankings, setRankings] = useState<any>(null);
  const [suggestions, setSuggestions] = useState<UserProfile[]>([]);
  const [friends, setFriends] = useState<UserProfile[]>([]);
  const [requestedIds, setRequestedIds] = useState<Set<string>>(new Set());
  const asideRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const loadRank = () =>
      apiRequest('/rankings?period=week', { skipDedup: true })
        .then(setRankings)
        .catch(() => {});
    loadRank();
    if (user) {
      apiRequest<{ users: UserProfile[] }>('/users/friends/suggestions')
        .then((r) => setSuggestions(r.users.slice(0, 3)))
        .catch(() => {});
      apiRequest<{ friends: UserProfile[] }>('/users/friends/list')
        .then((r) => setFriends(r.friends.slice(0, 5)))
        .catch(() => {});
    }
    if (!socket) return;
    socket.on('rankings:updated', loadRank);
    return () => {
      socket.off('rankings:updated', loadRank);
    };
  }, [user?.id, socket]);

  useStaggerReveal(asideRef, '.vtop-side-card', []);

  const quickAddFriend = async (targetId: string) => {
    try {
      await apiRequest(`/users/${targetId}/friend-request`, { method: 'POST' });
      setRequestedIds((prev) => new Set(prev).add(targetId));
      showToast('Đã gửi lời mời kết bạn!', 'success');
    } catch (err: any) {
      showToast(err.message || 'Không thể gửi lời mời', 'error');
    }
  };

  const quickMessage = async (targetId: string) => {
    try {
      await openChatWithUser(targetId);
    } catch {
      navigate('/messages');
    }
  };

  return (
    <aside ref={asideRef} className="hidden lg:flex flex-col gap-4 sticky top-[76px] mt-4">
      {/* Active Contacts (1-click Messenger) */}
      {user && friends.length > 0 && (
        <div className="vtop-side-card vtop-elevated rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[14px] font-bold flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#36B357]" /> Liên hệ nhanh
            </h3>
            <button
              type="button"
              onClick={() => navigate('/messages')}
              className="text-[12px] text-[#176451] font-semibold cursor-pointer"
            >
              Messenger
            </button>
          </div>
          <div className="space-y-2">
            {friends.map((f) => (
              <UserHoverCard key={f.id} user={f}>
                <button
                  type="button"
                  onClick={() => quickMessage(f.id)}
                  className="w-full flex items-center justify-between gap-2.5 p-1.5 -mx-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar src={f.avatarUrl} name={f.displayName} size="sm" isOnline={f.isOnline} />
                    <span className="text-[14px] font-semibold truncate">{f.displayName}</span>
                  </div>
                  <MessageCircle className="w-4 h-4 vtop-muted shrink-0" />
                </button>
              </UserHoverCard>
            ))}
          </div>
        </div>
      )}

      {/* 1-Click Friend Suggestions */}
      {user && suggestions.length > 0 && (
        <div className="vtop-side-card vtop-elevated rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[14px] font-bold flex items-center gap-1.5">
              <Users className="w-4 h-4 text-[#176451]" /> Gợi ý kết bạn
            </h3>
            <button
              type="button"
              onClick={() => navigate('/friends')}
              className="text-[12px] text-[#176451] font-semibold cursor-pointer"
            >
              Xem thêm
            </button>
          </div>
          <div className="space-y-3">
            {suggestions.map((u) => {
              const sent = requestedIds.has(u.id);
              return (
                <div key={u.id} className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => navigate(`/profile/${u.username}`)}
                    className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                  >
                    <Avatar src={u.avatarUrl} name={u.displayName} size="sm" verified={u.verified} />
                    <div className="min-w-0">
                      <div className="text-[14px] font-bold truncate">{u.displayName}</div>
                      <div className="text-[12px] vtop-muted truncate">@{u.username}</div>
                    </div>
                  </button>
                  <Button
                    size="sm"
                    variant={sent ? 'secondary' : 'primary'}
                    disabled={sent}
                    onClick={() => quickAddFriend(u.id)}
                    className="shrink-0 !min-h-[34px] !px-2.5 !text-[12px]"
                  >
                    <UserPlus className="w-3.5 h-3.5" /> {sent ? 'Đã gửi' : 'Kết bạn'}
                  </Button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Top Creators */}
      {rankings?.topCreators?.length > 0 && (
        <div className="vtop-side-card vtop-elevated rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[14px] font-bold flex items-center gap-1.5">
              <Trophy className="w-4 h-4 text-[#C88B2B]" /> Nhà sáng tạo nổi bật
            </h3>
            <button
              type="button"
              onClick={() => navigate('/rankings')}
              className="text-[12px] text-[#176451] font-semibold cursor-pointer"
            >
              BXH
            </button>
          </div>
          <div className="space-y-2.5">
            {rankings.topCreators.slice(0, 4).map((item: any, idx: number) => (
              <button
                key={item.user.id}
                type="button"
                onClick={() => navigate(`/profile/${item.user.username}`)}
                className="w-full flex items-center justify-between gap-2.5 text-left hover:opacity-90 cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${
                      idx === 0 ? 'bg-[#C88B2B] text-black' : 'vtop-surface-2 vtop-muted'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <Avatar src={item.user.avatarUrl} name={item.user.displayName} size="sm" verified={item.user.verified} />
                  <div className="min-w-0">
                    <div className="text-[14px] font-bold truncate">{item.user.displayName}</div>
                    <div className="text-[12px] vtop-muted truncate">@{item.user.username}</div>
                  </div>
                </div>
                <span className="text-[12px] vtop-muted shrink-0">{item.followers} theo dõi</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Trending Hashtags */}
      {rankings?.trendingHashtags?.length > 0 && (
        <div className="vtop-side-card vtop-elevated rounded-2xl p-4 space-y-2.5">
          <h3 className="text-[14px] font-bold flex items-center gap-1.5">
            <Hash className="w-4 h-4 text-[#176451]" /> Xu hướng trên VTOP
          </h3>
          <div className="flex flex-wrap gap-2">
            {rankings.trendingHashtags.slice(0, 8).map((h: any) => (
              <button
                key={h.tag}
                type="button"
                onClick={() => navigate(`/search?q=${encodeURIComponent(h.tag)}`)}
                className="px-3 py-1.5 rounded-full vtop-surface-2 hover:bg-[#176451]/15 hover:text-[#176451] text-[13px] font-semibold cursor-pointer transition-colors"
              >
                #{h.tag}
              </button>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}
