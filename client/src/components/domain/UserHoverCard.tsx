import React, { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MapPin, MessageCircle, User as UserIcon } from 'lucide-react';
import type { UserProfile, UserSummary } from '@vtop/shared';
import { Avatar, Button } from '../ui';
import { CrownBadge } from './CrownBadge';
import { apiRequest } from '../../lib/api';
import { formatRelativeTime } from '../../lib/format';
import { useAuth } from '../../context/AuthContext';
import { useChatDock } from '../../context/ChatDockContext';

// In-memory profile cache (60s TTL) to avoid redundant API calls on repeated hovers
const profileCache = new Map<string, { data: UserProfile; ts: number }>();

export function UserHoverCard({
  user: summary,
  children,
}: {
  user: UserSummary;
  children: React.ReactNode;
}) {
  const navigate = useNavigate();
  const { user: me } = useAuth();
  const { openChatWithUser } = useChatDock();
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<UserProfile | null>(null);
  const openTimer = useRef<number | null>(null);
  const closeTimer = useRef<number | null>(null);

  const loadDetail = () => {
    const cached = profileCache.get(summary.username);
    if (cached && Date.now() - cached.ts < 60_000) {
      setDetail(cached.data);
      return;
    }
    apiRequest<{ user: UserProfile }>(`/users/${summary.username}`, { skipDedup: true })
      .then((res) => {
        profileCache.set(summary.username, { data: res.user, ts: Date.now() });
        setDetail(res.user);
      })
      .catch(() => {});
  };

  const handleEnter = () => {
    if (closeTimer.current) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    openTimer.current = window.setTimeout(() => {
      setOpen(true);
      loadDetail();
    }, 300);
  };

  const handleLeave = () => {
    if (openTimer.current) {
      window.clearTimeout(openTimer.current);
      openTimer.current = null;
    }
    closeTimer.current = window.setTimeout(() => {
      setOpen(false);
    }, 180);
  };

  const isOnline = detail?.isOnline ?? summary.isOnline;

  return (
    <span className="relative inline-flex" onMouseEnter={handleEnter} onMouseLeave={handleLeave}>
      {children}

      {open && (
        <div
          onMouseEnter={handleEnter}
          onMouseLeave={handleLeave}
          onClick={(e) => e.stopPropagation()}
          className="hidden sm:block absolute left-0 top-full mt-2 z-[80] w-[308px] vtop-elevated rounded-[22px] shadow-2xl overflow-hidden text-left animate-vtop-pop origin-top-left"
        >
          {/* Discord / Facebook Mini Cover Banner */}
          <div
            className="h-16 w-full relative"
            style={{
              backgroundImage: detail?.coverUrl
                ? `url(${detail.coverUrl})`
                : 'linear-gradient(135deg, #176451 0%, #245D4E 65%, #D9E878 140%)',
              backgroundSize: 'cover',
              backgroundPosition: 'center',
            }}
          />

          <div className="px-4 pb-4 -mt-8 relative">
            <div className="flex items-end justify-between">
              <div className="p-1 rounded-full vtop-surface">
                <Avatar
                  src={summary.avatarUrl}
                  name={summary.displayName}
                  size="lg"
                  isOnline={isOnline}
                  verified={summary.verified}
                />
              </div>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-extrabold ${
                  isOnline
                    ? 'bg-[#EAF3E9] text-[#176451]'
                    : 'vtop-surface-2 vtop-muted'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${isOnline ? 'bg-[#68BD80]' : 'bg-[#929792]'}`}
                />
                {isOnline
                  ? 'Đang hoạt động'
                  : summary.lastSeenAt
                    ? `Hoạt động ${formatRelativeTime(summary.lastSeenAt)}`
                    : 'Ngoại tuyến'}
              </span>
            </div>

            <div className="mt-2">
              <div className="text-[16px] font-extrabold flex items-center gap-1.5 flex-wrap">
                <span className="truncate">{summary.displayName}</span>
                <CrownBadge
                  crownLevel={summary.crownLevel}
                  enabled={summary.crownEnabled}
                  userLevel={summary.userLevel || 1}
                  showLevel
                  compact
                />
              </div>
              <div className="text-[12.5px] vtop-muted">@{summary.username}</div>
            </div>

            {detail?.bio && <p className="text-[13px] mt-2 line-clamp-2 leading-snug">{detail.bio}</p>}

            {detail?.location && (
              <div className="text-[12px] vtop-muted mt-1.5 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" /> {detail.location}
              </div>
            )}

            {detail && (
              <div className="flex items-center gap-4 mt-2.5 pt-2.5 border-t vtop-border text-[12.5px]">
                <span>
                  <strong>{detail.friendCount}</strong> <span className="vtop-muted">bạn bè</span>
                </span>
                <span>
                  <strong>{detail.followerCount}</strong> <span className="vtop-muted">theo dõi</span>
                </span>
              </div>
            )}

            <div className="flex items-center gap-2 mt-3">
              {me && me.id !== summary.id && (
                <Button
                  size="sm"
                  className="flex-1"
                  onClick={async () => {
                    setOpen(false);
                    await openChatWithUser(summary.id);
                  }}
                >
                  <MessageCircle className="w-4 h-4" /> Nhắn tin
                </Button>
              )}
              <Button
                size="sm"
                variant="secondary"
                className={me && me.id !== summary.id ? '' : 'flex-1'}
                onClick={() => {
                  setOpen(false);
                  navigate(`/profile/${summary.username}`);
                }}
              >
                <UserIcon className="w-4 h-4" /> Trang cá nhân
              </Button>
            </div>
          </div>
        </div>
      )}
    </span>
  );
}
