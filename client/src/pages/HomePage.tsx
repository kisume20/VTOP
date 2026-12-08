import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BarChart2, ImagePlus, MapPin, Play, Radio, RefreshCw } from 'lucide-react';
import type { PostItem } from '@vtop/shared';
import { AppShell } from '../components/layout/AppShell';
import { Avatar, Button, EmptyState, ErrorState, Skeleton, Tabs } from '../components/ui';
import { StoryBar } from '../components/domain/StoryBar';
import { NotesBar } from '../components/domain/NotesBar';
import { DailyCheckinButton, DailyCheckinModal } from '../components/domain/DailyCheckinModal';
import { RedEnvelopeBar } from '../components/domain/RedEnvelopeBar';
import { LiveSpotlight } from '../components/domain/LiveSpotlight';
import { DiscoverySidebar } from '../components/domain/DiscoverySidebar';
import { PostCard } from '../components/domain/PostCard';
import { PostComposer } from '../components/domain/PostComposer';
import { ReportSheet } from '../components/domain/ReportSheet';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useAuthModal } from '../context/AuthModalContext';
import { useSocket } from '../context/SocketContext';
import { useStaggerReveal } from '../lib/gsapMotion';
import { useInfiniteScroll } from '../hooks/useInfiniteScroll';

function getGreeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Chào buổi sáng';
  if (h < 18) return 'Chào buổi chiều';
  return 'Chào buổi tối';
}

export function HomePage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { openAuthModal } = useAuthModal();
  const { socket } = useSocket();
  const [feedMode, setFeedMode] = useState<'latest' | 'recommended'>('latest');
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [softRefreshing, setSoftRefreshing] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const pullStartYRef = useRef<number | null>(null);
  const wheelOverscrollRef = useRef<number>(0);
  const lastOverscrollRefreshRef = useRef<number>(0);
  const [error, setError] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [dailyOpen, setDailyOpen] = useState(false);
  const [reportPostId, setReportPostId] = useState<string | null>(null);
  const feedRef = useRef<HTMLDivElement>(null);

  useStaggerReveal(feedRef, '[data-testid="post-card"]', [loading, feedMode]);

  const loadMoreRef = useInfiniteScroll(
    () => {
      if (!loadingMore && nextCursor) loadFeed(false);
    },
    Boolean(nextCursor) && !loading && !loadingMore,
  );

  const loadFeed = async (reset = true) => {
    if (reset) {
      setLoading(true);
      setError(null);
    } else {
      setLoadingMore(true);
    }
    try {
      const qs = new URLSearchParams({ mode: feedMode, limit: '15' });
      if (!reset && nextCursor) qs.set('cursor', nextCursor);
      const res = await apiRequest<{ posts: PostItem[]; nextCursor: string | null }>(`/feed?${qs.toString()}`, {
        skipDedup: true,
      });
      if (reset) {
        setPosts(res.posts);
      } else {
        setPosts((prev) => {
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...res.posts.filter((p) => !seen.has(p.id))];
        });
      }
      setNextCursor(res.nextCursor);
    } catch (err: any) {
      setError(err.message || 'Không thể tải bảng tin');
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    loadFeed(true);
  }, [feedMode]);

  // Facebook-style soft feed refresh when clicking VTOP logo or Home icon while on '/'
  useEffect(() => {
    const onSoftRefresh = async () => {
      if (softRefreshing) return;
      setSoftRefreshing(true);
      const started = Date.now();
      try {
        const res = await apiRequest<{ posts: PostItem[]; nextCursor: string | null }>(
          `/feed?mode=${feedMode}&limit=15`,
          { skipDedup: true },
        );
        const elapsed = Date.now() - started;
        if (elapsed < 420) {
          await new Promise((r) => setTimeout(r, 420 - elapsed));
        }
        setPosts(res.posts);
        setNextCursor(res.nextCursor);
      } catch {
        // ignore transient error
      } finally {
        setSoftRefreshing(false);
      }
    };
    window.addEventListener('vtop:refresh-feed', onSoftRefresh);
    return () => window.removeEventListener('vtop:refresh-feed', onSoftRefresh);
  }, [feedMode, softRefreshing]);

  // Pull-to-Refresh (Mobile Touch pull-down at top + Desktop Wheel overscroll at top)
  useEffect(() => {
    const THRESHOLD = 56;
    const onTouchStart = (e: TouchEvent) => {
      if (window.scrollY <= 2 && !softRefreshing) {
        pullStartYRef.current = e.touches[0].clientY;
      } else {
        pullStartYRef.current = null;
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      if (pullStartYRef.current === null || softRefreshing) return;
      if (window.scrollY > 2) {
        pullStartYRef.current = null;
        setPullDistance(0);
        return;
      }
      const dy = e.touches[0].clientY - pullStartYRef.current;
      if (dy > 0) {
        const damped = Math.min(84, Math.round(dy * 0.45));
        setPullDistance(damped);
      } else {
        setPullDistance(0);
      }
    };
    const onTouchEnd = () => {
      if (pullStartYRef.current === null) return;
      pullStartYRef.current = null;
      setPullDistance((current) => {
        if (current >= THRESHOLD && !softRefreshing) {
          window.dispatchEvent(new CustomEvent('vtop:refresh-feed'));
        }
        return 0;
      });
    };

    // Desktop trackpad / mouse-wheel overscroll up while already at top of page
    let wheelResetTimer: ReturnType<typeof setTimeout> | null = null;
    const onWheel = (e: WheelEvent) => {
      if (softRefreshing) return;
      if (window.scrollY <= 0 && e.deltaY < -24) {
        wheelOverscrollRef.current += Math.abs(e.deltaY);
        const visualPull = Math.min(72, Math.round(wheelOverscrollRef.current * 0.28));
        setPullDistance(visualPull);
        if (wheelResetTimer) clearTimeout(wheelResetTimer);
        if (wheelOverscrollRef.current >= 220 && Date.now() - lastOverscrollRefreshRef.current > 2500) {
          lastOverscrollRefreshRef.current = Date.now();
          wheelOverscrollRef.current = 0;
          setPullDistance(0);
          window.dispatchEvent(new CustomEvent('vtop:refresh-feed'));
          return;
        }
        wheelResetTimer = setTimeout(() => {
          wheelOverscrollRef.current = 0;
          setPullDistance(0);
        }, 320);
      } else if (e.deltaY > 0) {
        wheelOverscrollRef.current = 0;
        setPullDistance(0);
      }
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      if (wheelResetTimer) clearTimeout(wheelResetTimer);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('wheel', onWheel);
    };
  }, [softRefreshing]);

  // Realtime Feed: live post creation, deletion & reaction count sync
  useEffect(() => {
    if (!socket) return;
    const onDeleted = (p: { postId: string }) => {
      setPosts((prev) => prev.filter((item) => item.id !== p.postId));
    };
    const onCreated = () => {
      apiRequest<{ posts: PostItem[]; nextCursor: string | null }>(`/feed?mode=${feedMode}&limit=15`, {
        skipDedup: true,
      })
        .then((res) => setPosts(res.posts))
        .catch(() => {});
    };
    const onReaction = (p: { postId: string; totalReactions: number; reactionCounts: Record<string, number> }) => {
      setPosts((prev) =>
        prev.map((item) =>
          item.id === p.postId
            ? { ...item, totalReactions: p.totalReactions, reactionCounts: p.reactionCounts as any }
            : item,
        ),
      );
    };
    socket.on('feed:post_deleted', onDeleted);
    socket.on('feed:post_created', onCreated);
    socket.on('feed:post_updated', onCreated);
    socket.on('post:reaction_updated', onReaction);
    return () => {
      socket.off('feed:post_deleted', onDeleted);
      socket.off('feed:post_created', onCreated);
      socket.off('feed:post_updated', onCreated);
      socket.off('post:reaction_updated', onReaction);
    };
  }, [socket, feedMode]);

  const firstName = user?.displayName?.split(' ').slice(-1)[0] || 'bạn';

  return (
    <AppShell>
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-6 lg:items-start pt-4">
        {/* Main Feed Column */}
        <div
          className={`min-w-0 space-y-4 transition-all duration-200 ${
            softRefreshing ? 'opacity-80' : ''
          }`}
          style={pullDistance > 0 && !softRefreshing ? { transform: `translateY(${Math.min(pullDistance, 56)}px)` } : undefined}
        >
          {/* Facebook-style Pull-to-Refresh & Soft Feed Refresh Indicator (Zero Browser Reload) */}
          {(softRefreshing || pullDistance > 8) && (
            <div
              data-testid="feed-soft-refresh"
              className="mx-3 sm:mx-0 flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl bg-[#EAF3E9] dark:bg-[#173026] text-[#176451] dark:text-[#8FE3C4] text-[13px] font-bold shadow-sm animate-vtop-fade"
            >
              <RefreshCw
                className={`w-4 h-4 ${softRefreshing ? 'animate-spin' : ''}`}
                style={!softRefreshing ? { transform: `rotate(${pullDistance * 4}deg)` } : undefined}
              />
              <span>
                {softRefreshing
                  ? 'Đang làm mới bảng tin...'
                  : pullDistance >= 56
                    ? 'Thả ra để làm mới bảng tin'
                    : 'Kéo xuống để làm mới bảng tin'}
              </span>
            </div>
          )}
          {/* VTOP Greeting Banner + "Tìm bạn quanh đây" (from VTOP_GUI_BAN) */}
          <div className="px-4 sm:px-0 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-[24px] sm:text-[28px] font-extrabold tracking-tight leading-tight">
                {getGreeting()}, {firstName} 👋
              </h1>
              <p className="text-[14px] vtop-muted mt-0.5">Hôm nay bạn muốn chia sẻ điều gì?</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {user && <DailyCheckinButton onClick={() => setDailyOpen(true)} />}
              <button
                type="button"
                onClick={() => navigate('/friends')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-2xl vtop-pill-mint text-[13px] cursor-pointer hover:brightness-95 transition pressable"
              >
                <MapPin className="w-4 h-4" />
                <span>Tìm bạn quanh đây</span>
              </button>
            </div>
          </div>

          {/* Ghi chú 24h (Notes — Instagram/Messenger style) */}
          <NotesBar />

          {/* Stories Strip */}
          <StoryBar />

          {/* Crisp Rounded Composer Card */}
          <div className="vtop-elevated rounded-[24px] px-4 py-4 space-y-3 mx-3 sm:mx-0">
            {user ? (
              <>
                <div className="flex items-center gap-3">
                  <button type="button" onClick={() => navigate('/profile')} className="cursor-pointer">
                    <Avatar src={user.avatarUrl} name={user.displayName} isOnline />
                  </button>
                  <button
                    type="button"
                    onClick={() => setComposerOpen(true)}
                    data-testid="open-post-composer"
                    className="flex-1 min-h-[46px] px-4 rounded-full vtop-surface-2 hover:opacity-90 text-left text-[15px] vtop-muted cursor-pointer transition-opacity"
                  >
                    {firstName} ơi, bạn đang nghĩ gì?
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2.5 border-t vtop-border flex-wrap">
                  <div className="flex items-center gap-1 sm:gap-2">
                    <button
                      type="button"
                      onClick={() => setComposerOpen(true)}
                      className="flex items-center gap-1.5 px-3 min-h-[38px] rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-[13.5px] font-bold cursor-pointer pressable"
                    >
                      <ImagePlus className="w-4 h-4 text-[#176451]" />
                      <span>Ảnh / Video</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/live')}
                      className="flex items-center gap-1.5 px-3 min-h-[38px] rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-[13.5px] font-bold cursor-pointer pressable"
                    >
                      <Radio className="w-4 h-4 text-[#F0445D]" />
                      <span>Phát LIVE</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setComposerOpen(true)}
                      className="hidden sm:flex items-center gap-1.5 px-3 min-h-[38px] rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-[13.5px] font-bold cursor-pointer pressable"
                    >
                      <BarChart2 className="w-4 h-4 text-[#C88B2B]" />
                      <span>Bình chọn</span>
                    </button>
                  </div>
                  <Button size="sm" onClick={() => setComposerOpen(true)}>
                    Viết bài
                  </Button>
                </div>
              </>
            ) : (
              <div className="w-full flex items-center justify-between gap-3">
                <span className="text-[15px] font-medium">Đăng nhập để đăng bài, nhắn tin và gửi quà LIVE</span>
                <Button size="sm" onClick={() => openAuthModal('login')}>
                  Đăng nhập
                </Button>
              </div>
            )}
          </div>

          {/* Lì Xì Mưa Coin */}
          <RedEnvelopeBar scopeType="feed" />

          {/* LIVE & PK Spotlight */}
          <div className="px-3 sm:px-0">
            <LiveSpotlight />
          </div>

          {/* Feed Mode Tabs + Refresh */}
          <div className="flex items-center vtop-elevated rounded-[20px] mx-3 sm:mx-0 overflow-hidden">
            <div className="flex-1">
              <Tabs
                tabs={[
                  { id: 'latest', label: 'Bài viết mới' },
                  { id: 'recommended', label: 'Đề xuất' },
                ]}
                activeId={feedMode}
                onChange={(id) => setFeedMode(id as 'latest' | 'recommended')}
              />
            </div>
            <button
              type="button"
              onClick={() => loadFeed(true)}
              aria-label="Làm mới bảng tin"
              className="touch-target vtop-muted cursor-pointer px-2"
            >
              <RefreshCw className={`w-5 h-5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {/* Feed List */}
          {loading ? (
            <div className="space-y-3 px-3 sm:px-0">
              {[1, 2, 3].map((i) => (
                <div key={i} className="vtop-elevated rounded-[24px] p-4 space-y-3">
                  <div className="flex items-center gap-3">
                    <Skeleton className="w-11 h-11 rounded-full" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-36" />
                      <Skeleton className="h-3 w-24" />
                    </div>
                  </div>
                  <Skeleton className="h-20 w-full" />
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="px-3 sm:px-0">
              <ErrorState message={error} onRetry={() => loadFeed(true)} />
            </div>
          ) : posts.length === 0 ? (
            <div className="px-3 sm:px-0">
              <EmptyState
                title="Bảng tin đang trống"
                description="Hãy đăng bài viết đầu tiên hoặc kết nối thêm bạn bè trên VTOP."
                action={user && <Button onClick={() => setComposerOpen(true)}>Tạo bài viết</Button>}
              />
            </div>
          ) : (
            <div ref={feedRef} className="space-y-4 px-3 sm:px-0">
              {posts.map((post) => (
                <PostCard
                  key={post.id}
                  post={post}
                  onUpdated={(updated) => setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))}
                  onDeleted={(id) => setPosts((prev) => prev.filter((p) => p.id !== id))}
                  onReport={(id) => setReportPostId(id)}
                />
              ))}
              {nextCursor && (
                <div ref={loadMoreRef} className="py-3 flex justify-center">
                  <Button variant="secondary" loading={loadingMore} onClick={() => loadFeed(false)}>
                    {loadingMore ? 'Đang tải thêm...' : 'Tải thêm bài viết'}
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* VTOP_GUI_BAN Home Blocks: Video dành cho bạn + Game gợi ý + Video PK trực tiếp */}
          <section className="px-3 sm:px-0 pt-2 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-[19px] font-extrabold">Video dành cho bạn</h2>
                <p className="text-[13px] vtop-muted">Video ngắn VTOK đang được cộng đồng quan tâm</p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/reels')}
                className="px-3.5 py-1.5 rounded-xl vtop-pill-mint text-[12.5px] cursor-pointer"
              >
                Xem thêm
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => navigate('/reels')}
                className="vtop-elevated rounded-[22px] p-2.5 text-left cursor-pointer pressable"
              >
                <div className="h-[132px] rounded-[16px] bg-gradient-to-br from-[#B8D9CF] to-[#5D9B83] text-white flex flex-col items-center justify-center gap-1.5">
                  <Play className="w-8 h-8 fill-current" />
                  <span className="text-[11px] font-bold">Du lịch & khám phá</span>
                </div>
                <div className="font-bold text-[14px] mt-2.5 truncate">Một ngày khám phá Đà Lạt</div>
                <div className="text-[12px] vtop-muted">12,8K lượt xem · VTOK</div>
              </button>
              <button
                type="button"
                onClick={() => navigate('/reels')}
                className="vtop-elevated rounded-[22px] p-2.5 text-left cursor-pointer pressable"
              >
                <div className="h-[132px] rounded-[16px] bg-gradient-to-br from-[#E9CBA0] to-[#B77C55] text-white flex flex-col items-center justify-center gap-1.5">
                  <Play className="w-8 h-8 fill-current" />
                  <span className="text-[11px] font-bold">Đời sống</span>
                </div>
                <div className="font-bold text-[14px] mt-2.5 truncate">Món ngon hôm nay có gì?</div>
                <div className="text-[12px] vtop-muted">8,4K lượt xem · VTOK</div>
              </button>
            </div>
          </section>

          <section className="px-3 sm:px-0 pt-2 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-[19px] font-extrabold">Game gợi ý</h2>
                <p className="text-[13px] vtop-muted">Thử chơi thư giãn cùng bạn bè trên VTOP</p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/games')}
                className="px-3.5 py-1.5 rounded-xl vtop-pill-mint text-[12.5px] cursor-pointer"
              >
                Tất cả game
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="vtop-elevated rounded-[22px] p-3.5 flex items-center gap-3">
                <div className="w-12 h-12 rounded-[14px] bg-[#EDF4ED] dark:bg-[#1E3A2F] flex items-center justify-center text-[26px] shrink-0">
                  🌱
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-[14px]">Nông trại VTOP</div>
                  <div className="text-[12px] vtop-muted">Nuôi trồng · Thu hoạch Đậu</div>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/games')}
                  className="px-3 py-1.5 rounded-xl vtop-pill-mint text-[12px] cursor-pointer shrink-0"
                >
                  Chơi ngay
                </button>
              </div>
              <div className="vtop-elevated rounded-[22px] p-3.5 flex items-center gap-3">
                <div className="w-12 h-12 rounded-[14px] bg-[#FFF4DF] dark:bg-[#382C16] flex items-center justify-center text-[26px] shrink-0">
                  🧩
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-[14px]">Ghép số VTOP</div>
                  <div className="text-[12px] vtop-muted">Giải đố · Chơi nhanh</div>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/games')}
                  className="px-3 py-1.5 rounded-xl vtop-pill-mint text-[12px] cursor-pointer shrink-0"
                >
                  Chơi ngay
                </button>
              </div>
            </div>
          </section>

          <section className="px-3 sm:px-0 pt-2 pb-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-[19px] font-extrabold">Video PK trực tiếp</h2>
                <p className="text-[13px] vtop-muted">Theo dõi các màn PK và cổ vũ Idol</p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/live')}
                className="px-3.5 py-1.5 rounded-xl vtop-pill-mint text-[12.5px] cursor-pointer"
              >
                Vào khu PK
              </button>
            </div>
            <div className="vtop-elevated rounded-[24px] p-4 space-y-4">
              <div className="flex items-center justify-between text-[12.5px] font-bold text-[#F0445D]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#F0445D] animate-pulse" />
                  LIVE PK
                </span>
                <span>🔥 Đang diễn ra</span>
              </div>
              <div className="flex items-center justify-around text-center py-2">
                <div className="flex flex-col items-center gap-1.5">
                  <Avatar name="Minh Anh" size="lg" ring />
                  <b className="text-[14px]">Minh Anh Live</b>
                  <span className="text-[12px] vtop-muted">Đội đỏ</span>
                </div>
                <strong className="text-[26px] font-display font-black text-[#C88B2B]">VS</strong>
                <div className="flex flex-col items-center gap-1.5">
                  <Avatar name="Quốc Bảo" size="lg" />
                  <b className="text-[14px]">Quốc Bảo VTOP</b>
                  <span className="text-[12px] vtop-muted">Đội xanh</span>
                </div>
              </div>
              <Button fullWidth onClick={() => navigate('/live')}>
                Xem PK & Cổ vũ ngay
              </Button>
            </div>
          </section>
        </div>

        {/* Right Sticky Discovery Column on Desktop */}
        <DiscoverySidebar />
      </div>

      <PostComposer
        open={composerOpen}
        onClose={() => setComposerOpen(false)}
        onCreated={(post) => {
          if (!post.isDraft) setPosts((prev) => [post, ...prev]);
        }}
      />

      <ReportSheet
        open={Boolean(reportPostId)}
        onClose={() => setReportPostId(null)}
        targetType="post"
        targetId={reportPostId}
      />
      <DailyCheckinModal open={dailyOpen} onClose={() => setDailyOpen(false)} />
    </AppShell>
  );
}
