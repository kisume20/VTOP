import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowUp,
  Bell,
  Clapperboard,
  Coins,
  Compass,
  Home,
  MessageCircle,
  Moon,
  Radio,
  Search,
  Settings,
  Shield,
  Sparkles,
  Sun,
  Trophy,
  User,
  Users,
} from 'lucide-react';
import { useSocket } from '../../context/SocketContext';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { useChatDock } from '../../context/ChatDockContext';
import type { ConversationItem } from '@vtop/shared';
import { formatRelativeTime } from '../../lib/format';
import { Avatar, Button, IconButton } from '../ui';
import { apiRequest } from '../../lib/api';
import { formatCoins } from '../../lib/format';
import { animateDropdownIn, animatePop, gsap, prefersReducedMotion, usePageEnter } from '../../lib/gsapMotion';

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
  hideLeftRail = false,
}: {
  children: React.ReactNode;
  hideHeader?: boolean;
  hideBottomNav?: boolean;
  hideLeftRail?: boolean;
}) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { user } = useAuth();
  const { unreadMessages, unreadNotifications } = useSocket();
  const { theme, toggleTheme } = useTheme();
  const { openConversation } = useChatDock();

  const [msgMenuOpen, setMsgMenuOpen] = useState(false);
  const [recentConvs, setRecentConvs] = useState<ConversationItem[]>([]);
  const msgMenuRef = useRef<HTMLDivElement>(null);

  const toggleMessengerMenu = () => {
    if (!user) {
      navigate('/auth');
      return;
    }
    const next = !msgMenuOpen;
    setMsgMenuOpen(next);
    if (next) {
      apiRequest<{ conversations: ConversationItem[] }>('/messenger/conversations', { skipDedup: true })
        .then((res) => setRecentConvs(res.conversations.slice(0, 8)))
        .catch(() => {});
    }
  };

  useEffect(() => {
    if (msgMenuOpen) animateDropdownIn(msgMenuRef.current);
  }, [msgMenuOpen]);

  const mainRef = useRef<HTMLElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const indicatorRef = useRef<HTMLSpanElement>(null);
  const navBtnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const backTopRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const [quickQuery, setQuickQuery] = useState('');
  const [liveResults, setLiveResults] = useState<any>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [showBackTop, setShowBackTop] = useState(false);

  usePageEnter(mainRef, [pathname]);

  const activeIndex = Math.max(
    0,
    NAV_TABS.findIndex((t) =>
      t.path === '/' ? pathname === '/' : pathname === t.path || pathname.startsWith(`${t.path}/`),
    ),
  );

  // Ctrl+K shortcut for instant Header Live Search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Debounced live search dropdown
  useEffect(() => {
    const q = quickQuery.trim();
    if (!q) {
      setLiveResults(null);
      return;
    }
    const timer = setTimeout(() => {
      apiRequest(`/search?q=${encodeURIComponent(q)}`, { skipDedup: true })
        .then((res) => {
          setLiveResults(res);
          setSearchOpen(true);
        })
        .catch(() => {});
    }, 220);
    return () => clearTimeout(timer);
  }, [quickQuery]);

  useEffect(() => {
    if (searchOpen && liveResults) animateDropdownIn(dropdownRef.current);
  }, [searchOpen, Boolean(liveResults)]);

  // GSAP Sliding Active Indicator on Mobile/Tablet Floating Dock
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

  // Scroll Progress Bar + Back-to-Top trigger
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

  const railLinks = [
    { path: '/', label: 'Trang chủ', icon: Home },
    { path: '/friends', label: 'Bạn bè', icon: Users },
    { path: '/reels', label: 'Reels', icon: Clapperboard },
    { path: '/live', label: 'LIVE & PK', icon: Radio, accent: 'text-[#F4435E]' },
    { path: '/messages', label: 'Tin nhắn', icon: MessageCircle, badge: unreadMessages },
    { path: '/notifications', label: 'Thông báo', icon: Bell, badge: unreadNotifications },
    { path: '/community', label: 'Cộng đồng', icon: Compass },
    { path: '/rankings', label: 'Bảng xếp hạng', icon: Trophy },
    { path: '/wallet', label: 'Ví VTOP Coin', icon: Coins, accent: 'text-[#F7B731]' },
    { path: '/creator', label: 'Nhà sáng tạo', icon: Sparkles },
    { path: '/settings', label: 'Cài đặt', icon: Settings },
    ...(['moderator', 'admin', 'super_admin'].includes(user?.role || '')
      ? [{ path: '/admin', label: 'VTOP Admin', icon: Shield, accent: 'text-[#2F89FF]' }]
      : []),
  ];

  const showRail = !hideHeader && !hideBottomNav && !hideLeftRail;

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
              {/* Signature Vibrant Red-Gold VTOP Brand Emblem */}
              <span className="relative w-9 h-9 rounded-xl bg-gradient-to-br from-[#FF2E5B] via-[#FF5744] to-[#FFB800] text-white flex items-center justify-center shadow-[0_4px_16px_rgba(255,46,91,0.42)]">
                <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none">
                  <path d="M4 5.5L10.8 19H13.2L20 5.5H16.2L12 14.3L7.8 5.5H4Z" fill="currentColor" />
                </svg>
                <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#00D68F] ring-2 ring-[var(--vtop-surface)]" />
              </span>
              <span className="text-[23px] vtop-brand-text">VTOP</span>
            </button>

            {/* Live Search Command Palette Input on Tablet/Desktop */}
            <div className="hidden md:block flex-1 max-w-[460px] relative">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setSearchOpen(false);
                  if (quickQuery.trim()) navigate(`/search?q=${encodeURIComponent(quickQuery.trim())}`);
                  else navigate('/search');
                }}
                className="flex items-center relative"
              >
                <Search className="w-4 h-4 vtop-muted absolute left-3.5 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={quickQuery}
                  onFocus={() => {
                    if (liveResults) setSearchOpen(true);
                  }}
                  onBlur={() => setTimeout(() => setSearchOpen(false), 180)}
                  onChange={(e) => setQuickQuery(e.target.value)}
                  placeholder="Tìm kiếm người dùng, bài viết, LIVE..."
                  className="w-full h-[40px] pl-10 pr-16 rounded-full vtop-surface-2 border border-transparent focus:border-[#2F89FF]/60 outline-none text-[14px] transition-colors"
                />
                <span className="absolute right-3 text-[11px] font-semibold vtop-muted px-1.5 py-0.5 rounded border vtop-border pointer-events-none">
                  Ctrl K
                </span>
              </form>

              {searchOpen && liveResults && (
                <div
                  ref={dropdownRef}
                  className="absolute left-0 right-0 top-[46px] z-50 vtop-elevated rounded-2xl p-2.5 shadow-2xl space-y-2 max-h-[380px] overflow-y-auto"
                >
                  {liveResults.users?.slice(0, 3).map((u: any) => (
                    <button
                      key={u.id}
                      type="button"
                      onMouseDown={() => navigate(`/profile/${u.username}`)}
                      className="w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-left cursor-pointer"
                    >
                      <Avatar src={u.avatarUrl} name={u.displayName} size="sm" verified={u.verified} />
                      <div className="min-w-0">
                        <div className="text-[14px] font-bold truncate">{u.displayName}</div>
                        <div className="text-[12px] vtop-muted truncate">@{u.username}</div>
                      </div>
                    </button>
                  ))}
                  {liveResults.posts?.slice(0, 2).map((p: any) => (
                    <button
                      key={p.id}
                      type="button"
                      onMouseDown={() => navigate(`/post/${p.id}`)}
                      className="w-full p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-left cursor-pointer"
                    >
                      <div className="text-[12px] font-bold text-[#2F89FF]">{p.author.displayName}</div>
                      <div className="text-[13px] line-clamp-1">{p.content}</div>
                    </button>
                  ))}
                  {liveResults.users?.length === 0 && liveResults.posts?.length === 0 && (
                    <div className="text-[13px] vtop-muted text-center py-3">Không có kết quả khớp với "{quickQuery}"</div>
                  )}
                </div>
              )}
            </div>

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
              <div className="relative">
                <IconButton
                  label="Messenger"
                  badge={unreadMessages}
                  onClick={toggleMessengerMenu}
                  active={msgMenuOpen || pathname.startsWith('/messages')}
                >
                  <MessageCircle className="w-5 h-5" />
                </IconButton>

                {/* Facebook / Instagram Style Messenger Dropdown Popover */}
                {msgMenuOpen && (
                  <div
                    ref={msgMenuRef}
                    className="absolute right-0 top-[52px] z-50 w-[330px] sm:w-[360px] vtop-elevated rounded-2xl shadow-2xl overflow-hidden"
                  >
                    <div className="px-4 py-3 border-b vtop-border flex items-center justify-between">
                      <span className="text-[17px] font-extrabold">Đoạn chat</span>
                      <button
                        type="button"
                        onClick={() => {
                          setMsgMenuOpen(false);
                          navigate('/messages');
                        }}
                        className="text-[13px] font-bold text-[#FF2E5B] hover:underline cursor-pointer"
                      >
                        Xem tất cả
                      </button>
                    </div>
                    <div className="max-h-[380px] overflow-y-auto divide-y vtop-border">
                      {recentConvs.length === 0 ? (
                        <div className="p-6 text-center text-[14px] vtop-muted">
                          Chưa có cuộc trò chuyện nào. Hãy nhắn tin với bạn bè!
                        </div>
                      ) : (
                        recentConvs.map((c) => {
                          const other = c.participants.find((p) => p.id !== user?.id) || c.participants[0];
                          const label = c.type === 'group' ? c.name || 'Nhóm chat' : other?.displayName || 'Người dùng';
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => {
                                setMsgMenuOpen(false);
                                openConversation(c.id);
                              }}
                              className="w-full px-3.5 py-2.5 flex items-center gap-3 hover:bg-black/5 dark:hover:bg-white/5 text-left cursor-pointer"
                            >
                              <Avatar
                                src={c.type === 'group' ? c.avatarUrl : other?.avatarUrl}
                                name={label}
                                size="md"
                                isOnline={c.type === 'direct' && other?.isOnline}
                              />
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[14px] font-bold truncate">{label}</span>
                                  <span className="text-[11px] vtop-muted shrink-0">
                                    {c.lastMessage ? formatRelativeTime(c.lastMessage.createdAt) : ''}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between gap-2 mt-0.5">
                                  <span
                                    className={`text-[13px] truncate ${
                                      c.unreadCount > 0 ? 'font-bold text-[var(--vtop-text)]' : 'vtop-muted'
                                    }`}
                                  >
                                    {c.lastMessage ? c.lastMessage.content || `[${c.lastMessage.type}]` : 'Bắt đầu trò chuyện'}
                                  </span>
                                  {c.unreadCount > 0 && (
                                    <span className="w-2.5 h-2.5 rounded-full bg-[#FF2E5B] shrink-0" />
                                  )}
                                </div>
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>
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
          <div
            ref={progressRef}
            className="h-[2px] w-full bg-gradient-to-r from-[#FF2E5B] via-[#FF6B4A] to-[#FFB800] origin-left"
            style={{ transform: 'scaleX(0)' }}
          />
        </header>
      )}

      {/* Main Layout: 3-Col Flagship on XL Desktop (Left Rail + Content), Clean Mobile/Tablet below XL */}
      <div className={`vtop-container flex-1 flex w-full sm:px-6 ${showRail ? 'xl:gap-6 xl:items-start' : ''}`}>
        {showRail && (
          <aside className="hidden xl:flex flex-col gap-3 w-[244px] shrink-0 sticky top-[76px] mt-4 pb-6">
            {/* Mini Profile Card */}
            {user ? (
              <button
                type="button"
                onClick={() => navigate('/profile')}
                className="vtop-elevated rounded-2xl p-3.5 flex items-center gap-3 text-left cursor-pointer pressable"
              >
                <Avatar src={user.avatarUrl} name={user.displayName} isOnline verified={user.verified} />
                <div className="min-w-0 flex-1">
                  <div className="text-[15px] font-bold truncate">{user.displayName}</div>
                  <div className="flex items-center gap-1.5 text-[12px] vtop-muted mt-0.5">
                    <span className="px-1.5 py-0.5 rounded bg-[#2F89FF]/15 text-[#2F89FF] font-bold">
                      Lv.{user.userLevel || 1}
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-[#F7B731] font-bold">
                      <Coins className="w-3.5 h-3.5" /> {formatCoins(user.coinBalance)}
                    </span>
                  </div>
                </div>
              </button>
            ) : (
              <div className="vtop-elevated rounded-2xl p-4 space-y-2.5">
                <div className="text-[15px] font-bold">Tham gia VTOP</div>
                <p className="text-[13px] vtop-muted">Kết nối bạn bè, phát LIVE, đấu PK và nhận quà tặng.</p>
                <Button fullWidth size="sm" onClick={() => navigate('/auth')}>
                  Đăng nhập / Đăng ký
                </Button>
              </div>
            )}

            {/* Navigation Rail Links */}
            <nav aria-label="Menu điều hướng desktop" className="vtop-elevated rounded-2xl p-2 space-y-0.5">
              {railLinks.map((item) => {
                const Icon = item.icon;
                const active =
                  item.path === '/' ? pathname === '/' : pathname === item.path || pathname.startsWith(`${item.path}/`);
                return (
                  <button
                    key={item.path}
                    type="button"
                    onClick={() => navigate(item.path)}
                    className={`w-full flex items-center justify-between gap-2.5 px-3 min-h-[42px] rounded-xl text-[14px] font-bold cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#FF2E5B]/16 text-[#FF2E5B] border border-[#FF2E5B]/30'
                        : 'hover:bg-black/5 dark:hover:bg-white/5 text-[var(--vtop-text)] border border-transparent'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon className={`w-[19px] h-[19px] shrink-0 ${active ? 'text-[#FF2E5B]' : item.accent || 'vtop-muted'}`} />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {typeof item.badge === 'number' && item.badge > 0 && (
                      <span className="min-w-[20px] h-[20px] px-1.5 rounded-full bg-[#F4435E] text-white text-[11px] font-bold flex items-center justify-center">
                        {item.badge > 99 ? '99+' : item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <Button fullWidth variant="danger" onClick={() => navigate('/live')}>
              <Radio className="w-4 h-4" /> Phát LIVE ngay
            </Button>
          </aside>
        )}

        <main
          ref={mainRef}
          className={`flex-1 min-w-0 flex flex-col w-full ${hideBottomNav ? '' : 'pb-[88px] xl:pb-10'}`}
        >
          {children}
        </main>
      </div>

      {/* Smooth Back-to-Top Floating Button */}
      {!hideBottomNav && (
        <button
          ref={backTopRef}
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Lên đầu trang"
          style={{ opacity: 0, pointerEvents: 'none' }}
          className="fixed right-4 md:right-7 bottom-[84px] md:bottom-6 z-40 w-11 h-11 rounded-full vtop-elevated shadow-lg flex items-center justify-center text-[#2F89FF] hover:scale-105 transition-transform cursor-pointer"
        >
          <ArrowUp className="w-5 h-5" />
        </button>
      )}

      {/* Mobile Bottom Nav / Tablet Floating Dock (hidden on XL where Left Rail is active) */}
      {!hideBottomNav && (
        <nav
          aria-label="Điều hướng chính"
          className="xl:hidden fixed bottom-0 md:bottom-4 left-0 md:left-1/2 md:-translate-x-1/2 right-0 md:right-auto md:w-[500px] z-40 vtop-surface/92 backdrop-blur-md border-t md:border vtop-border md:rounded-2xl md:shadow-2xl"
          style={{ paddingBottom: 'var(--safe-bottom)' }}
        >
          <div className="relative flex items-center justify-around h-[62px] px-2">
            <span
              ref={indicatorRef}
              className="absolute top-0 left-0 h-[3px] rounded-b-full bg-gradient-to-r from-[#FF2E5B] to-[#FFB800] pointer-events-none"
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
                    active ? 'text-[#FF2E5B]' : 'vtop-muted hover:text-[var(--vtop-text)]'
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
