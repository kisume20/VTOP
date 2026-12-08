import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowUp,
  Bell,
  Clapperboard,
  Coins,
  Compass,
  Gamepad2,
  Home,
  MapPin,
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
import { useAuthModal } from '../../context/AuthModalContext';
import { Avatar, Button, IconButton } from '../ui';
import { MessengerDropdown } from '../domain/MessengerDropdown';
import { NotificationsDropdown } from '../domain/NotificationsDropdown';
import { CommandPalette } from '../domain/CommandPalette';
import { CrownBadge } from '../domain/CrownBadge';
import { apiRequest } from '../../lib/api';
import { formatCoins } from '../../lib/format';
import { animateDropdownIn, animatePop, gsap, prefersReducedMotion, usePageEnter } from '../../lib/gsapMotion';

const NAV_TABS = [
  { id: 'home', path: '/', label: 'Trang chủ', icon: Home },
  { id: 'vtok', path: '/reels', label: 'VTOK', icon: Clapperboard },
  { id: 'friends', path: '/friends', label: 'Bạn bè', icon: Users },
  { id: 'live', path: '/live', label: 'LIVE', icon: Radio },
  { id: 'profile', path: '/profile', label: 'Tài khoản', icon: User },
] as const;

const KHAMP_TOOLS = [
  {
    path: '/',
    label: 'Trang chủ',
    sub: 'Bảng tin',
    emoji: '🏠',
    cardBg: 'bg-[#E8F3E9] dark:bg-[#173026] border-[#CFE5D2] dark:border-[#244D3D] text-[#174639] dark:text-[#D5F5E3]',
    iconBg: 'bg-[#CFE8D2] dark:bg-[#1E4435]',
  },
  {
    path: '/reels',
    label: 'VTOK',
    sub: 'Video ngắn',
    emoji: '▶️',
    cardBg: 'bg-[#FFF0ED] dark:bg-[#2F1D1B] border-[#F6D5CE] dark:border-[#4F2D29] text-[#8F3525] dark:text-[#FFD6CE]',
    iconBg: 'bg-[#F7D5CE] dark:bg-[#492521]',
  },
  {
    path: '/friends',
    label: 'Bạn bè',
    sub: 'Quanh đây',
    emoji: '👥',
    cardBg: 'bg-[#EAF2FF] dark:bg-[#192538] border-[#D3E2FB] dark:border-[#293E5E] text-[#1F4E8C] dark:text-[#CFE1FF]',
    iconBg: 'bg-[#D4E4FF] dark:bg-[#233757]',
  },
  {
    path: '/messages',
    label: 'Tin nhắn',
    sub: 'Trò chuyện',
    emoji: '💬',
    cardBg: 'bg-[#E8F5F0] dark:bg-[#162C27] border-[#CFE9DF] dark:border-[#23473F] text-[#1D5A46] dark:text-[#C9F3E4]',
    iconBg: 'bg-[#CFEADF] dark:bg-[#1E3F38]',
  },
  {
    path: '/live',
    label: 'LIVE & PK',
    sub: 'Trực tiếp',
    emoji: '⚔️',
    cardBg: 'bg-[#FFEEF2] dark:bg-[#321922] border-[#FAD0DA] dark:border-[#522736] text-[#A81E38] dark:text-[#FFD0DB]',
    iconBg: 'bg-[#FAD0DA] dark:bg-[#4C2230]',
  },
  {
    path: '/games',
    label: 'Giải trí',
    sub: 'Mini game',
    emoji: '🎮',
    cardBg: 'bg-[#FFF4DF] dark:bg-[#2F2617] border-[#F4E2B9] dark:border-[#4E3E22] text-[#7A500D] dark:text-[#FCE3AE]',
    iconBg: 'bg-[#F7E3B8] dark:bg-[#47381D]',
  },
  {
    path: '/community',
    label: 'Fanpage',
    sub: 'Cộng đồng',
    emoji: '🏛️',
    cardBg: 'bg-[#EDF2F4] dark:bg-[#1D2529] border-[#DCE5E9] dark:border-[#2F3C42] text-[#354B52] dark:text-[#D5E6EC]',
    iconBg: 'bg-[#DCE7EB] dark:bg-[#28353B]',
  },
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
  const { user, refreshMe } = useAuth();
  const { openAuthModal } = useAuthModal();
  const { unreadMessages, unreadNotifications } = useSocket();
  const { theme, toggleTheme } = useTheme();
  const [msgMenuOpen, setMsgMenuOpen] = useState(false);
  const [notifMenuOpen, setNotifMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [presenceMenuOpen, setPresenceMenuOpen] = useState(false);
  const [presenceMode, setPresenceMode] = useState<'online' | 'idle' | 'dnd' | 'invisible'>(() => {
    try {
      const saved = localStorage.getItem('vtop_presence_mode');
      if (saved === 'online' || saved === 'idle' || saved === 'dnd' || saved === 'invisible') return saved;
    } catch {
      // ignore
    }
    return 'online';
  });

  const updatePresenceMode = async (mode: 'online' | 'idle' | 'dnd' | 'invisible') => {
    setPresenceMode(mode);
    setPresenceMenuOpen(false);
    try {
      localStorage.setItem('vtop_presence_mode', mode);
    } catch {
      // ignore
    }
    await apiRequest('/auth/privacy', {
      method: 'PATCH',
      body: JSON.stringify({ showOnlineStatus: mode !== 'invisible' }),
    }).catch(() => {});
    refreshMe().catch(() => {});
  };

  const presenceMeta = {
    online: { label: 'Trực tuyến', dot: 'bg-[#68BD80]', desc: 'Hiển thị chấm xanh đang hoạt động' },
    idle: { label: 'Tạm vắng', dot: 'bg-[#C88B2B]', desc: 'Đang rời bàn tạm thời' },
    dnd: { label: 'Đừng làm phiền', dot: 'bg-[#F0445D]', desc: 'Tạm ẩn thông báo nổi' },
    invisible: { label: 'Ẩn trạng thái', dot: 'bg-[#929792]', desc: 'Hiển thị ngoại tuyến với mọi người' },
  }[presenceMode];

  const toggleMessengerMenu = () => {
    if (!user) {
      openAuthModal('login');
      return;
    }
    setMsgMenuOpen((v) => !v);
  };

  const handleNavClick = (targetPath: string) => {
    if (targetPath === '/' && pathname === '/') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      window.dispatchEvent(new CustomEvent('vtop:refresh-feed'));
      return;
    }
    navigate(targetPath);
  };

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

  // Ctrl+K shortcut opens Discord-style Quick Switcher Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(false);
        setPaletteOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setPaletteOpen(false);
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
    { path: '/reels', label: 'VTOK · Video ngắn', icon: Clapperboard, accent: 'text-[#BD4E3A]' },
    { path: '/friends', label: 'Bạn bè quanh đây', icon: Users, accent: 'text-[#326AB5]' },
    { path: '/live', label: 'LIVE & PK', icon: Radio, accent: 'text-[#F0445D]' },
    { path: '/messages', label: 'Tin nhắn', icon: MessageCircle, badge: unreadMessages, accent: 'text-[#176451]' },
    { path: '/notifications', label: 'Thông báo', icon: Bell, badge: unreadNotifications },
    { path: '/games', label: 'Giải trí & Game', icon: Gamepad2, accent: 'text-[#C88B2B]' },
    { path: '/community', label: 'Fanpage & Cộng đồng', icon: Compass },
    { path: '/rankings', label: 'Bảng xếp hạng', icon: Trophy, accent: 'text-[#C88B2B]' },
    { path: '/wallet', label: 'Ví VTOP Coin', icon: Coins, accent: 'text-[#C88B2B]' },
    { path: '/creator', label: 'Nhà sáng tạo', icon: Sparkles },
    { path: '/settings', label: 'Cài đặt', icon: Settings },
    ...(['moderator', 'admin', 'super_admin'].includes(user?.role || '')
      ? [{ path: '/admin', label: 'VTOP Admin', icon: Shield, accent: 'text-[#176451]' }]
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
            {/* Facebook-Style Clean Top Header: Brand + Search | Center Nav Icons (LG+) | Right Actions */}
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  animatePop(e.currentTarget, 1.06);
                  handleNavClick('/');
                }}
                className="flex items-center gap-2.5 cursor-pointer min-h-[44px] shrink-0"
                aria-label="VTOP Trang chủ"
              >
                {/* Signature VTOP Emerald Squircle Logo */}
                <span className="relative w-10 h-10 rounded-[14px] bg-[#176451] text-[#D9E878] flex items-center justify-center shadow-[0_3px_12px_rgba(23,100,81,0.32)] -rotate-[5deg] font-display font-black text-[22px]">
                  V
                </span>
                <span className="text-[22px] vtop-brand-text">VTOP</span>
              </button>

              {/* Compact Search Input */}
              <div className="hidden md:block w-[240px] xl:w-[270px] relative">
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
                    placeholder="Tìm kiếm trên VTOP..."
                    className="w-full h-[40px] pl-10 pr-12 rounded-full vtop-surface-2 border border-transparent focus:border-[#176451]/60 outline-none text-[14px] transition-colors"
                  />
                  <span className="absolute right-3 text-[10.5px] font-semibold vtop-muted px-1.5 py-0.5 rounded border vtop-border pointer-events-none">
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
                        <div className="text-[12px] font-bold text-[#176451]">{p.author.displayName}</div>
                        <div className="text-[13px] line-clamp-1">{p.content}</div>
                      </button>
                    ))}
                    {liveResults.users?.length === 0 && liveResults.posts?.length === 0 && (
                      <div className="text-[13px] vtop-muted text-center py-3">Không có kết quả khớp với "{quickQuery}"</div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Centered Facebook-Style Desktop Nav Tabs */}
            <nav aria-label="Điều hướng nhanh" className="hidden lg:flex items-center gap-1 flex-1 justify-center max-w-[540px]">
              {[
                { path: '/', label: 'Trang chủ', icon: Home },
                { path: '/reels', label: 'VTOK', icon: Clapperboard },
                { path: '/friends', label: 'Bạn bè', icon: Users },
                { path: '/live', label: 'LIVE & PK', icon: Radio },
                { path: '/games', label: 'Giải trí', icon: Gamepad2 },
                { path: '/community', label: 'Fanpage', icon: Compass },
              ].map((t) => {
                const Icon = t.icon;
                const active = t.path === '/' ? pathname === '/' : pathname === t.path || pathname.startsWith(`${t.path}/`);
                return (
                  <button
                    key={t.path}
                    type="button"
                    title={t.label}
                    aria-label={t.label}
                    onClick={() => handleNavClick(t.path)}
                    className={`relative flex-1 h-[48px] max-w-[88px] rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
                      active
                        ? 'text-[#176451] dark:text-[#8FE3C4]'
                        : 'vtop-muted hover:bg-black/5 dark:hover:bg-white/6 hover:text-[var(--vtop-text)]'
                    }`}
                  >
                    <Icon className="w-[22px] h-[22px]" strokeWidth={active ? 2.4 : 1.9} />
                    {active && (
                      <span className="absolute bottom-0 left-2 right-2 h-[3px] rounded-t-full bg-[#176451] dark:bg-[#8FE3C4]" />
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => navigate('/friends')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 h-[38px] rounded-full vtop-pill-mint text-[13px] cursor-pointer hover:brightness-95 transition"
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>Tìm bạn quanh đây</span>
              </button>
              <IconButton
                label={theme === 'dark' ? 'Chuyển sang giao diện Sáng VTOP' : 'Chuyển sang giao diện Tối'}
                onClick={(e) => {
                  animatePop(e.currentTarget, 1.12);
                  toggleTheme();
                }}
              >
                {theme === 'dark' ? <Sun className="w-5 h-5 text-[#F5D77E]" /> : <Moon className="w-5 h-5 text-[#176451]" />}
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

                {/* Facebook-Style Messenger Dropdown Popover */}
                <MessengerDropdown open={msgMenuOpen} onClose={() => setMsgMenuOpen(false)} />
              </div>
              <div className="relative">
                <IconButton
                  label="Thông báo"
                  badge={unreadNotifications}
                  onClick={() => {
                    if (!user) {
                      openAuthModal('login');
                      return;
                    }
                    setMsgMenuOpen(false);
                    setNotifMenuOpen((v) => !v);
                  }}
                  active={notifMenuOpen || pathname === '/notifications'}
                >
                  <Bell className="w-5 h-5" />
                </IconButton>
                <NotificationsDropdown open={notifMenuOpen} onClose={() => setNotifMenuOpen(false)} />
              </div>
            </div>
          </div>
          <div
            ref={progressRef}
            className="h-[2px] w-full bg-gradient-to-r from-[#176451] via-[#28A07A] to-[#D9E878] origin-left"
            style={{ transform: 'scaleX(0)' }}
          />
        </header>
      )}

      {/* Main Layout: 3-Col Flagship on XL Desktop (Left Rail + Content), Clean Mobile/Tablet below XL */}
      <div className={`vtop-container flex-1 flex w-full sm:px-6 ${showRail ? 'xl:gap-6 xl:items-start' : ''}`}>
        {showRail && (
          <aside className="hidden xl:flex flex-col gap-3 w-[244px] shrink-0 sticky top-[76px] mt-4 pb-6">
            {/* Mini Profile Card + Discord/Facebook Presence Status Selector */}
            {user ? (
              <div className="vtop-elevated rounded-2xl p-3.5 space-y-2.5 relative">
                <button
                  type="button"
                  onClick={() => navigate('/profile')}
                  className="w-full flex items-center gap-3 text-left cursor-pointer pressable"
                >
                  <div className="relative shrink-0">
                    <Avatar src={user.avatarUrl} name={user.displayName} verified={user.verified} />
                    <span
                      title={presenceMeta.label}
                      className={`absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full ring-2 ring-[var(--vtop-surface)] ${presenceMeta.dot}`}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[15px] font-bold truncate">{user.displayName}</div>
                    <div className="flex items-center gap-1.5 text-[12px] vtop-muted mt-0.5 flex-wrap">
                      <span className="px-1.5 py-0.5 rounded bg-[#176451]/15 text-[#176451] font-bold">
                        Lv.{user.userLevel || 1}
                      </span>
                      <CrownBadge crownLevel={user.crownLevel} enabled={user.crownEnabled} compact />
                      <span className="inline-flex items-center gap-0.5 text-[#C88B2B] font-bold">
                        <Coins className="w-3.5 h-3.5" /> {formatCoins(user.coinBalance)}
                      </span>
                    </div>
                  </div>
                </button>

                {/* Discord / Facebook Presence Selector Pill */}
                <button
                  type="button"
                  onClick={() => setPresenceMenuOpen((v) => !v)}
                  className="w-full px-2.5 py-1.5 rounded-xl vtop-surface-2 hover:brightness-95 flex items-center justify-between text-[12px] font-bold cursor-pointer transition"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <span className={`w-2.5 h-2.5 rounded-full ${presenceMeta.dot}`} />
                    {presenceMeta.label}
                  </span>
                  <span className="vtop-muted text-[11px]">Đổi trạng thái ▾</span>
                </button>

                {presenceMenuOpen && (
                  <div className="absolute left-0 right-0 top-full mt-1.5 z-40 vtop-elevated rounded-2xl p-1.5 shadow-2xl border vtop-border space-y-0.5 animate-vtop-pop">
                    {(
                      [
                        { id: 'online', label: 'Trực tuyến', dot: 'bg-[#68BD80]', desc: 'Đang hoạt động' },
                        { id: 'idle', label: 'Tạm vắng', dot: 'bg-[#C88B2B]', desc: 'Rời bàn tạm thời' },
                        { id: 'dnd', label: 'Đừng làm phiền', dot: 'bg-[#F0445D]', desc: 'Tắt tiếng thông báo' },
                        { id: 'invisible', label: 'Ẩn trạng thái', dot: 'bg-[#929792]', desc: 'Hiện ngoại tuyến' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updatePresenceMode(opt.id)}
                        className={`w-full px-2.5 py-2 rounded-xl text-left flex items-center gap-2.5 cursor-pointer ${
                          presenceMode === opt.id ? 'bg-[#EAF3E9] dark:bg-[#173026]' : 'hover:bg-black/5 dark:hover:bg-white/5'
                        }`}
                      >
                        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${opt.dot}`} />
                        <div className="min-w-0">
                          <div className="text-[12.5px] font-bold leading-tight">{opt.label}</div>
                          <div className="text-[10.5px] vtop-muted">{opt.desc}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="vtop-elevated rounded-2xl p-4 space-y-2.5">
                <div className="text-[15px] font-bold">Tham gia VTOP</div>
                <p className="text-[13px] vtop-muted">Kết nối bạn bè, phát LIVE, đấu PK và nhận quà tặng.</p>
                <Button fullWidth size="sm" onClick={() => openAuthModal('login')}>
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
                        ? 'bg-[#EAF3E9] dark:bg-[#1F8A6E]/25 text-[#176451] dark:text-[#8FE3C4] border border-[#176451]/25'
                        : 'hover:bg-black/5 dark:hover:bg-white/5 text-[var(--vtop-text)] border border-transparent'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon className={`w-[19px] h-[19px] shrink-0 ${active ? 'text-[#176451] dark:text-[#8FE3C4]' : item.accent || 'vtop-muted'}`} />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {typeof item.badge === 'number' && item.badge > 0 && (
                      <span className="min-w-[20px] h-[20px] px-1.5 rounded-full bg-[#176451] text-white text-[11px] font-bold flex items-center justify-center">
                        {item.badge > 99 ? '99+' : item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <Button fullWidth variant="primary" onClick={() => navigate('/live')}>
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
          className="fixed right-4 md:right-7 bottom-[84px] md:bottom-6 z-40 w-11 h-11 rounded-full vtop-elevated shadow-lg flex items-center justify-center text-[#176451] hover:scale-105 transition-transform cursor-pointer"
        >
          <ArrowUp className="w-5 h-5" />
        </button>
      )}

      {/* Compact Floating Pill Bottom Nav (from VTOP_GUI_BAN) */}
      {!hideBottomNav && (
        <nav
          aria-label="Điều hướng chính"
          className="xl:hidden fixed bottom-2.5 left-2.5 right-2.5 md:left-1/2 md:-translate-x-1/2 md:right-auto md:w-[500px] z-40 vtop-surface/95 backdrop-blur-md border vtop-border rounded-[36px] shadow-[0_6px_24px_rgba(24,37,29,0.16)]"
          style={{ paddingBottom: 'var(--safe-bottom)' }}
        >
          <div className="relative flex items-center justify-around h-[60px] px-2">
            <span
              ref={indicatorRef}
              className="hidden"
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
                    handleNavClick(tab.path);
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`flex-1 flex flex-col items-center justify-center gap-0.5 h-[48px] rounded-[26px] cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#EAF3E9] dark:bg-[#1F8A6E]/25 text-[#176451] dark:text-[#8FE3C4]'
                      : 'vtop-muted hover:text-[var(--vtop-text)]'
                  }`}
                >
                  <Icon className="w-[21px] h-[21px]" strokeWidth={active ? 2.4 : 1.9} />
                  <span className="text-[10px] font-bold leading-none">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}
      {/* Discord-Style Ctrl+K Command Palette Quick Switcher */}
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
