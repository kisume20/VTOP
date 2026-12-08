import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Clapperboard,
  Coins,
  Compass,
  Gamepad2,
  Home,
  MessageCircle,
  Radio,
  Search,
  Settings,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import type { UserSummary } from '@vtop/shared';
import { Avatar } from '../ui';
import { apiRequest } from '../../lib/api';
import { useChatDock } from '../../context/ChatDockContext';
import { useAuth } from '../../context/AuthContext';

const QUICK_ROUTES = [
  { path: '/', label: 'Trang chủ · Bảng tin', icon: Home },
  { path: '/reels', label: 'VTOK · Video ngắn & Vương Miện', icon: Clapperboard },
  { path: '/live', label: 'LIVE & Đấu trường PK', icon: Radio },
  { path: '/friends', label: 'Tìm bạn quanh đây', icon: Users },
  { path: '/messages', label: 'VTOP Messenger', icon: MessageCircle },
  { path: '/games', label: 'Giải trí · Mini Games', icon: Gamepad2 },
  { path: '/rankings', label: 'Bảng xếp hạng Realtime', icon: Trophy },
  { path: '/wallet', label: 'Ví VTOP Coin', icon: Coins },
  { path: '/community', label: 'Fanpage & Cộng đồng', icon: Compass },
  { path: '/settings', label: 'Cài đặt & Bảo mật', icon: Settings },
];

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { openChatWithUser } = useChatDock();
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setUsers([]);
      setSelectedIndex(0);
    }
  }, [open]);

  useEffect(() => {
    const q = query.trim();
    if (!open || !q) {
      setUsers([]);
      return;
    }
    const timer = window.setTimeout(() => {
      apiRequest<{ users: UserSummary[] }>(`/search?q=${encodeURIComponent(q)}`, { skipDedup: true })
        .then((r) => setUsers((r.users || []).slice(0, 5)))
        .catch(() => {});
    }, 180);
    return () => window.clearTimeout(timer);
  }, [query, open]);

  const filteredRoutes = QUICK_ROUTES.filter(
    (r) => !query.trim() || r.label.toLowerCase().includes(query.trim().toLowerCase()),
  );

  const totalItems = filteredRoutes.length + users.length;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown' && totalItems > 0) {
        e.preventDefault();
        setSelectedIndex((i) => (i + 1) % totalItems);
      } else if (e.key === 'ArrowUp' && totalItems > 0) {
        e.preventDefault();
        setSelectedIndex((i) => (i - 1 + totalItems) % totalItems);
      } else if (e.key === 'Enter' && totalItems > 0) {
        e.preventDefault();
        if (selectedIndex < filteredRoutes.length) {
          navigate(filteredRoutes[selectedIndex].path);
          onClose();
        } else {
          const u = users[selectedIndex - filteredRoutes.length];
          if (u) {
            navigate(`/profile/${u.username}`);
            onClose();
          }
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, totalItems, selectedIndex, filteredRoutes, users, navigate, onClose]);

  if (!open) return null;

  return (
    <div
      data-testid="command-palette"
      className="fixed inset-0 z-[115] flex items-start justify-center pt-[12vh] px-4 bg-black/55 backdrop-blur-[2px] animate-vtop-fade"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[540px] vtop-elevated rounded-[22px] shadow-2xl overflow-hidden animate-vtop-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b vtop-border flex items-center gap-3">
          <Search className="w-5 h-5 text-[#176451] shrink-0" />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Đi tới nhanh trang, bạn bè, LIVE... (↑↓ chọn · Enter mở)"
            autoFocus
            className="flex-1 bg-transparent text-[15.5px] font-medium outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="w-8 h-8 rounded-full vtop-surface-2 flex items-center justify-center vtop-muted cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[52vh] overflow-y-auto p-2 space-y-1">
          {filteredRoutes.length > 0 && (
            <div className="px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider vtop-muted">
              Điều hướng nhanh
            </div>
          )}
          {filteredRoutes.map((r, idx) => {
            const Icon = r.icon;
            const active = selectedIndex === idx;
            return (
              <button
                key={r.path}
                type="button"
                onMouseEnter={() => setSelectedIndex(idx)}
                onClick={() => {
                  navigate(r.path);
                  onClose();
                }}
                className={`w-full px-3 py-2.5 rounded-xl flex items-center gap-3 text-left cursor-pointer transition ${
                  active ? 'bg-[#EAF3E9] dark:bg-[#173026] text-[#176451] dark:text-[#8FE3C4]' : 'hover:bg-black/5 dark:hover:bg-white/5'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="text-[14px] font-bold">{r.label}</span>
              </button>
            );
          })}

          {users.length > 0 && (
            <>
              <div className="px-2.5 pt-2 pb-1 text-[11px] font-extrabold uppercase tracking-wider vtop-muted">
                Người dùng trên VTOP
              </div>
              {users.map((u, uIdx) => {
                const idx = filteredRoutes.length + uIdx;
                const active = selectedIndex === idx;
                return (
                  <div
                    key={u.id}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    className={`w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 transition ${
                      active ? 'bg-[#EAF3E9] dark:bg-[#173026]' : 'hover:bg-black/5 dark:hover:bg-white/5'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        navigate(`/profile/${u.username}`);
                        onClose();
                      }}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <Avatar src={u.avatarUrl} name={u.displayName} size="sm" isOnline={u.isOnline} verified={u.verified} />
                      <div className="min-w-0">
                        <div className="text-[14px] font-bold truncate">{u.displayName}</div>
                        <div className="text-[12px] vtop-muted truncate">@{u.username}</div>
                      </div>
                    </button>
                    {user && user.id !== u.id && (
                      <button
                        type="button"
                        onClick={async () => {
                          onClose();
                          await openChatWithUser(u.id);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-[#176451] text-white text-[12px] font-bold cursor-pointer shrink-0"
                      >
                        Nhắn tin
                      </button>
                    )}
                  </div>
                );
              })}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
