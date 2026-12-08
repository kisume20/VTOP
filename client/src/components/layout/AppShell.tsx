import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Bell, Clapperboard, Home, MessageCircle, Radio, Search, User, Users } from 'lucide-react';
import { useSocket } from '../../context/SocketContext';
import { IconButton } from '../ui';

const NAV_TABS = [
  { id: 'home', path: '/', label: 'Trang chủ', icon: Home },
  { id: 'friends', path: '/friends', label: 'Bạn bè', icon: Users },
  { id: 'reels', path: '/reels', label: 'Reels', icon: Clapperboard },
  { id: 'live', path: '/live', label: 'LIVE', icon: Radio },
  { id: 'profile', path: '/profile', label: 'Cá nhân', icon: User },
] as const;

export function AppShell({
  children,
  hideHeader = false,
  hideBottomNav = false,
}: {
  children: React.ReactNode;
  hideHeader?: boolean;
  hideBottomNav?: boolean;
}) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { unreadMessages, unreadNotifications } = useSocket();

  return (
    <div className="vtop-shell" data-testid="vtop-mobile-shell">
      {!hideHeader && (
        <header
          className="sticky top-0 z-40 vtop-surface border-b vtop-border px-3 flex items-center justify-between h-[56px]"
          style={{ paddingTop: 'var(--safe-top)' }}
        >
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-2 cursor-pointer min-h-[44px]"
            aria-label="VTOP Trang chủ"
          >
            <span className="w-8 h-8 rounded-lg bg-[#1877F2] text-white font-bold text-[18px] flex items-center justify-center">
              V
            </span>
            <span className="text-[22px] font-bold tracking-tight text-[#1877F2]">VTOP</span>
          </button>

          <div className="flex items-center gap-1.5">
            <IconButton label="Tìm kiếm" onClick={() => navigate('/search')} active={pathname === '/search'}>
              <Search className="w-5 h-5" />
            </IconButton>
            <IconButton
              label="Messenger"
              badge={unreadMessages}
              onClick={() => navigate('/messages')}
              active={pathname.startsWith('/messages')}
            >
              <MessageCircle className="w-5 h-5" />
            </IconButton>
            <IconButton
              label="Thông báo"
              badge={unreadNotifications}
              onClick={() => navigate('/notifications')}
              active={pathname === '/notifications'}
            >
              <Bell className="w-5 h-5" />
            </IconButton>
          </div>
        </header>
      )}

      <main className={`flex-1 flex flex-col ${hideBottomNav ? '' : 'pb-[68px]'}`}>{children}</main>

      {!hideBottomNav && (
        <nav
          aria-label="Điều hướng chính"
          className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[600px] z-40 vtop-surface border-t vtop-border flex items-center justify-around h-[60px]"
          style={{ paddingBottom: 'var(--safe-bottom)' }}
        >
          {NAV_TABS.map((tab) => {
            const Icon = tab.icon;
            const active =
              tab.path === '/' ? pathname === '/' : pathname === tab.path || pathname.startsWith(`${tab.path}/`);
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => navigate(tab.path)}
                aria-current={active ? 'page' : undefined}
                className={`flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[48px] cursor-pointer transition-colors ${
                  active ? 'text-[#1877F2]' : 'vtop-muted'
                }`}
              >
                <Icon className="w-6 h-6" strokeWidth={active ? 2.4 : 1.9} />
                <span className="text-[12px] font-semibold leading-none">{tab.label}</span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
}
