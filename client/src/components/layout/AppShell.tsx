import React, { useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Bell, Clapperboard, Home, MessageCircle, Moon, Radio, Search, Sun, User, Users } from 'lucide-react';
import { useSocket } from '../../context/SocketContext';
import { useTheme } from '../../context/ThemeContext';
import { IconButton } from '../ui';
import { animatePop, usePageEnter } from '../../lib/gsapMotion';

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
  const { theme, toggleTheme } = useTheme();
  const mainRef = useRef<HTMLElement>(null);

  usePageEnter(mainRef, [pathname]);

  return (
    <div className="vtop-shell" data-testid="vtop-mobile-shell">
      {!hideHeader && (
        <header
          className="sticky top-0 z-40 vtop-surface/95 backdrop-blur-sm border-b vtop-border w-full"
          style={{ paddingTop: 'var(--safe-top)' }}
        >
          <div className="vtop-container px-4 sm:px-6 flex items-center justify-between h-[60px]">
            <button
              type="button"
              onClick={(e) => {
                animatePop(e.currentTarget, 1.06);
                navigate('/');
              }}
              className="flex items-center gap-2.5 cursor-pointer min-h-[44px]"
              aria-label="VTOP Trang chủ"
            >
              <span className="w-9 h-9 rounded-xl bg-[#1877F2] text-white font-bold text-[19px] flex items-center justify-center shadow-xs">
                V
              </span>
              <span className="text-[23px] font-bold tracking-tight text-[#1877F2]">VTOP</span>
            </button>

            <div className="flex items-center gap-2">
              <IconButton
                label={theme === 'dark' ? 'Chuyển sang giao diện Sáng dịu' : 'Chuyển sang giao diện Tối'}
                onClick={toggleTheme}
              >
                {theme === 'dark' ? <Sun className="w-5 h-5 text-[#F7B731]" /> : <Moon className="w-5 h-5" />}
              </IconButton>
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
          </div>
        </header>
      )}

      <main
        ref={mainRef}
        className={`flex-1 flex flex-col w-full ${hideBottomNav ? '' : 'pb-[76px]'}`}
      >
        <div className="vtop-container flex-1 flex flex-col w-full sm:px-6">{children}</div>
      </main>

      {!hideBottomNav && (
        <nav
          aria-label="Điều hướng chính"
          className="fixed bottom-0 left-0 right-0 z-40 vtop-surface/95 backdrop-blur-sm border-t vtop-border w-full"
          style={{ paddingBottom: 'var(--safe-bottom)' }}
        >
          <div className="vtop-container flex items-center justify-around h-[64px] px-2">
            {NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              const active =
                tab.path === '/' ? pathname === '/' : pathname === tab.path || pathname.startsWith(`${tab.path}/`);
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={(e) => {
                    animatePop(e.currentTarget.querySelector('svg'), 1.2);
                    navigate(tab.path);
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`relative flex-1 flex flex-col items-center justify-center gap-1 min-h-[48px] rounded-xl cursor-pointer transition-colors ${
                    active ? 'text-[#1877F2]' : 'vtop-muted hover:text-[var(--vtop-text)]'
                  }`}
                >
                  {active && (
                    <span className="absolute top-0 left-1/2 -translate-x-1/2 w-10 h-[3px] rounded-b-full bg-[#1877F2]" />
                  )}
                  <Icon className="w-6 h-6" strokeWidth={active ? 2.4 : 1.9} />
                  <span className="text-[12px] font-semibold leading-none">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
