import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowUp,
  Bell,
  Clapperboard,
  Home,
  MessageCircle,
  Moon,
  Radio,
  Search,
  Sun,
  User,
  Users,
} from 'lucide-react';
import { useSocket } from '../../context/SocketContext';
import { useTheme } from '../../context/ThemeContext';
import { IconButton } from '../ui';
import { animatePop, gsap, prefersReducedMotion, usePageEnter } from '../../lib/gsapMotion';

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
  const progressRef = useRef<HTMLDivElement>(null);
  const indicatorRef = useRef<HTMLSpanElement>(null);
  const navBtnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const backTopRef = useRef<HTMLButtonElement>(null);

  const [quickQuery, setQuickQuery] = useState('');
  const [showBackTop, setShowBackTop] = useState(false);

  usePageEnter(mainRef, [pathname]);

  const activeIndex = Math.max(
    0,
    NAV_TABS.findIndex((t) =>
      t.path === '/' ? pathname === '/' : pathname === t.path || pathname.startsWith(`${t.path}/`),
    ),
  );

  // 1. GSAP Sliding Active Indicator on Bottom Navigation / Floating Dock
  useEffect(() => {
    const btn = navBtnRefs.current[activeIndex];
    const ind = indicatorRef.current;
    if (!btn || !ind) return;
    const x = btn.offsetLeft + btn.offsetWidth * 0.2;
    const w = btn.offsetWidth * 0.6;
    if (prefersReducedMotion()) {
      ind.style.transform = `translateX(${x}px)`;
      ind.style.width = `${w}px`;
    } else {
      gsap.to(ind, { x, width: w, duration: 0.34, ease: 'power3.out' });
    }
  }, [activeIndex, pathname]);

  // 2. Scroll Progress Bar + Back-to-Top trigger
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const scrollTop = window.scrollY || document.documentElement.scrollTop;
        const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        const pct = Math.min(100, Math.max(0, (scrollTop / maxScroll) * 100));
        if (progressRef.current) {
          progressRef.current.style.transform = `scaleX(${pct / 100})`;
        }
        setShowBackTop(scrollTop > 420);
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  useEffect(() => {
    if (!backTopRef.current || prefersReducedMotion()) return;
    gsap.to(backTopRef.current, {
      opacity: showBackTop ? 1 : 0,
      y: showBackTop ? 0 : 14,
      scale: showBackTop ? 1 : 0.85,
      pointerEvents: showBackTop ? 'auto' : 'none',
      duration: 0.26,
      ease: 'power3.out',
    });
  }, [showBackTop]);

  return (
    <div className="vtop-shell" data-testid="vtop-mobile-shell">
      {!hideHeader && (
        <header
          className="sticky top-0 z-40 vtop-surface/90 backdrop-blur-md border-b vtop-border w-full"
          style={{ paddingTop: 'var(--safe-top)' }}
        >
          <div className="vtop-container px-4 sm:px-6 flex items-center justify-between gap-4 h-[60px]">
            <button
              type="button"
              onClick={(e) => {
                animatePop(e.currentTarget, 1.06);
                navigate('/');
              }}
              className="flex items-center gap-2.5 cursor-pointer min-h-[44px] shrink-0"
              aria-label="VTOP Trang chủ"
            >
              <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#2F89FF] to-[#1877F2] text-white font-bold text-[19px] flex items-center justify-center shadow-sm">
                V
              </span>
              <span className="text-[22px] font-bold tracking-tight text-[#2F89FF]">VTOP</span>
            </button>

            {/* Quick Search Bar on Tablet/Desktop */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (quickQuery.trim()) navigate(`/search?q=${encodeURIComponent(quickQuery.trim())}`);
                else navigate('/search');
              }}
              className="hidden md:flex items-center flex-1 max-w-[420px] relative"
            >
              <Search className="w-4 h-4 vtop-muted absolute left-3.5 pointer-events-none" />
              <input
                type="search"
                value={quickQuery}
                onChange={(e) => setQuickQuery(e.target.value)}
                placeholder="Tìm kiếm người dùng, bài viết, LIVE..."
                className="w-full h-[40px] pl-10 pr-4 rounded-full vtop-surface-2 border border-transparent focus:border-[#2F89FF]/60 outline-none text-[14px] transition-colors"
              />
            </form>

            <div className="flex items-center gap-1.5 shrink-0">
              <IconButton
                label={theme === 'dark' ? 'Chuyển sang giao diện Sáng dịu' : 'Chuyển sang giao diện Tối'}
                onClick={(e) => {
                  animatePop(e.currentTarget, 1.12);
                  toggleTheme();
                }}
              >
                {theme === 'dark' ? <Sun className="w-5 h-5 text-[#F7B731]" /> : <Moon className="w-5 h-5" />}
              </IconButton>
              <div className="md:hidden">
                <IconButton label="Tìm kiếm" onClick={() => navigate('/search')} active={pathname === '/search'}>
                  <Search className="w-5 h-5" />
                </IconButton>
              </div>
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
          {/* Ultra-thin 2px reading scroll progress bar */}
          <div
            ref={progressRef}
            className="h-[2px] w-full bg-gradient-to-r from-[#2F89FF] to-[#F4435E] origin-left"
            style={{ transform: 'scaleX(0)' }}
          />
        </header>
      )}

      <main ref={mainRef} className={`flex-1 flex flex-col w-full ${hideBottomNav ? '' : 'pb-[88px]'}`}>
        <div className="vtop-container flex-1 flex flex-col w-full sm:px-6">{children}</div>
      </main>

      {/* Smooth Back-to-Top Floating Action Button */}
      {!hideBottomNav && (
        <button
          ref={backTopRef}
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Lên đầu trang"
          style={{ opacity: 0, pointerEvents: 'none' }}
          className="fixed right-4 md:right-7 bottom-[84px] md:bottom-6 z-40 w-11 h-11 rounded-full vtop-surface border vtop-border shadow-lg flex items-center justify-center text-[#2F89FF] hover:scale-105 transition-transform cursor-pointer"
        >
          <ArrowUp className="w-5 h-5" />
        </button>
      )}

      {/* Edge-to-edge on mobile, sleek Floating Dock on tablet/desktop */}
      {!hideBottomNav && (
        <nav
          aria-label="Điều hướng chính"
          className="fixed bottom-0 md:bottom-4 left-0 md:left-1/2 md:-translate-x-1/2 right-0 md:right-auto md:w-[500px] z-40 vtop-surface/92 backdrop-blur-md border-t md:border vtop-border md:rounded-2xl md:shadow-2xl"
          style={{ paddingBottom: 'var(--safe-bottom)' }}
        >
          <div className="relative flex items-center justify-around h-[62px] px-2">
            {/* GSAP Sliding Indicator */}
            <span
              ref={indicatorRef}
              className="absolute top-0 left-0 h-[3px] rounded-b-full bg-gradient-to-r from-[#2F89FF] to-[#5EA8FF] pointer-events-none"
              style={{ width: 0 }}
            />
            {NAV_TABS.map((tab, idx) => {
              const Icon = tab.icon;
              const active = idx === activeIndex;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    navBtnRefs.current[idx] = el;
                  }}
                  type="button"
                  onClick={(e) => {
                    animatePop(e.currentTarget.querySelector('svg'), 1.2);
                    navigate(tab.path);
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`flex-1 flex flex-col items-center justify-center gap-1 min-h-[48px] rounded-xl cursor-pointer transition-colors ${
                    active ? 'text-[#2F89FF]' : 'vtop-muted hover:text-[var(--vtop-text)]'
                  }`}
                >
                  <Icon className="w-[22px] h-[22px]" strokeWidth={active ? 2.4 : 1.85} />
                  <span className="text-[11px] font-semibold leading-none">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
