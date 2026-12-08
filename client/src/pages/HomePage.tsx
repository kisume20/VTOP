import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Coins, Compass, ImagePlus, Radio, RefreshCw, Sparkles, Trophy } from 'lucide-react';
import type { PostItem } from '@vtop/shared';
import { AppShell } from '../components/layout/AppShell';
import { Avatar, Button, EmptyState, ErrorState, Skeleton, Tabs } from '../components/ui';
import { StoryBar } from '../components/domain/StoryBar';
import { PostCard } from '../components/domain/PostCard';
import { PostComposer } from '../components/domain/PostComposer';
import { ReportSheet } from '../components/domain/ReportSheet';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';

export function HomePage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [feedMode, setFeedMode] = useState<'latest' | 'recommended'>('latest');
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [reportPostId, setReportPostId] = useState<string | null>(null);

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

  return (
    <AppShell>
      {/* Composer Bar */}
      <div className="vtop-surface border-b vtop-border px-3.5 py-3 flex items-center gap-2.5">
        {user ? (
          <>
            <button type="button" onClick={() => navigate('/profile')} className="cursor-pointer">
              <Avatar src={user.avatarUrl} name={user.displayName} isOnline />
            </button>
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              data-testid="open-post-composer"
              className="flex-1 min-h-[44px] px-4 rounded-full vtop-surface-2 text-left text-[16px] vtop-muted cursor-pointer"
            >
              Bạn đang nghĩ gì?
            </button>
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              aria-label="Đăng ảnh hoặc video"
              className="touch-target rounded-full text-[#31A24C] cursor-pointer"
            >
              <ImagePlus className="w-6 h-6" />
            </button>
          </>
        ) : (
          <div className="w-full flex items-center justify-between gap-2">
            <span className="text-[15px] font-medium">Đăng nhập để đăng bài, nhắn tin và gửi quà LIVE</span>
            <Button size="sm" onClick={() => navigate('/auth')}>
              Đăng nhập
            </Button>
          </div>
        )}
      </div>

      {/* Quick Ecosystem Shortcuts */}
      <div className="vtop-surface border-b vtop-border px-3 py-2 flex items-center gap-2 overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => navigate('/live')}
          className="shrink-0 inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-full vtop-surface-2 text-[14px] font-semibold cursor-pointer"
        >
          <Radio className="w-4 h-4 text-[#E41E3F]" />
          <span>Phát LIVE</span>
        </button>
        <button
          type="button"
          onClick={() => navigate('/wallet')}
          className="shrink-0 inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-full vtop-surface-2 text-[14px] font-semibold cursor-pointer"
        >
          <Coins className="w-4 h-4 text-[#F7B125]" />
          <span>Ví Coin</span>
        </button>
        <button
          type="button"
          onClick={() => navigate('/rankings')}
          className="shrink-0 inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-full vtop-surface-2 text-[14px] font-semibold cursor-pointer"
        >
          <Trophy className="w-4 h-4 text-[#1877F2]" />
          <span>Bảng xếp hạng</span>
        </button>
        <button
          type="button"
          onClick={() => navigate('/community')}
          className="shrink-0 inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-full vtop-surface-2 text-[14px] font-semibold cursor-pointer"
        >
          <Compass className="w-4 h-4 text-[#31A24C]" />
          <span>Cộng đồng</span>
        </button>
        <button
          type="button"
          onClick={() => navigate('/creator')}
          className="shrink-0 inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-full vtop-surface-2 text-[14px] font-semibold cursor-pointer"
        >
          <Sparkles className="w-4 h-4 text-[#1877F2]" />
          <span>Nhà sáng tạo</span>
        </button>
      </div>

      {/* Stories Strip */}
      <StoryBar />

      {/* Feed Mode Tabs + Refresh */}
      <div className="flex items-center vtop-surface border-b vtop-border mb-2">
        <div className="flex-1">
          <Tabs
            tabs={[
              { id: 'latest', label: 'Mới nhất' },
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
        <div className="space-y-3 p-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="vtop-surface rounded-xl p-4 space-y-3">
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
        <div className="p-3">
          <ErrorState message={error} onRetry={() => loadFeed(true)} />
        </div>
      ) : posts.length === 0 ? (
        <div className="p-3">
          <EmptyState
            title="Bảng tin đang trống"
            description="Hãy đăng bài viết đầu tiên hoặc kết nối thêm bạn bè trên VTOP."
            action={user && <Button onClick={() => setComposerOpen(true)}>Tạo bài viết</Button>}
          />
        </div>
      ) : (
        <div>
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
            <div className="p-4 flex justify-center">
              <Button variant="secondary" loading={loadingMore} onClick={() => loadFeed(false)}>
                Xem thêm bài viết
              </Button>
            </div>
          )}
        </div>
      )}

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
    </AppShell>
  );
}
