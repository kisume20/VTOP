import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  Bookmark,
  EyeOff,
  Flag,
  Globe,
  Link2,
  Lock,
  MessageCircle,
  MessageSquare,
  MoreHorizontal,
  Pin,
  Share2,
  ThumbsUp,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  POST_BG_PRESETS,
  REACTION_META,
  REACTION_TYPES,
  type PostItem,
  type ReactionType,
  type UserSummary,
} from '@vtop/shared';
import { Avatar, BottomSheet, Button, LoadingIndicator } from '../ui';
import { formatRelativeTime } from '../../lib/format';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useAuthModal } from '../../context/AuthModalContext';
import { useToast } from '../../context/ToastContext';
import { useChatDock } from '../../context/ChatDockContext';
import { PostCommentsModal } from './PostCommentsModal';
import { CrownBadge } from './CrownBadge';
import { UserHoverCard } from './UserHoverCard';
import { MediaLightbox } from './MediaLightbox';
import { useConfirm } from '../../context/ConfirmContext';
import { animateDoubleTapHeart, animatePop, animateReactionBurst, animateReactionPopover } from '../../lib/gsapMotion';

function RichPostText({ text, onHashtag, onMention }: { text: string; onHashtag: (tag: string) => void; onMention: (uname: string) => void }) {
  const parts = text.split(/(#[\p{L}\p{N}_]+|@[a-zA-Z0-9_.-]{2,32})/gu);
  return (
    <>
      {parts.map((part, i) => {
        if (part.startsWith('#') && part.length > 1) {
          return (
            <button
              key={i}
              type="button"
              onClick={() => onHashtag(part.slice(1))}
              className="text-[#176451] dark:text-[#8FE3C4] hover:underline font-bold cursor-pointer"
            >
              {part}
            </button>
          );
        }
        if (part.startsWith('@') && part.length > 2) {
          return (
            <button
              key={i}
              type="button"
              onClick={() => onMention(part.slice(1))}
              className="text-[#176451] dark:text-[#8FE3C4] hover:underline font-bold cursor-pointer"
            >
              {part}
            </button>
          );
        }
        return <React.Fragment key={i}>{part}</React.Fragment>;
      })}
    </>
  );
}

export function PostCard({
  post,
  onUpdated,
  onDeleted,
  onReport,
}: {
  post: PostItem;
  onUpdated?: (p: PostItem) => void;
  onDeleted?: (postId: string) => void;
  onReport?: (targetId: string) => void;
}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { openAuthModal } = useAuthModal();
  const { showToast } = useToast();
  const confirm = useConfirm();
  const { openChatWithUser } = useChatDock();
  const [showReactions, setShowReactions] = useState(false);
  const [showReactorsSheet, setShowReactorsSheet] = useState(false);
  const [reactorsLoading, setReactorsLoading] = useState(false);
  const [reactorsFilter, setReactorsFilter] = useState<'all' | ReactionType>('all');
  const [reactors, setReactors] = useState<Array<{ reaction: ReactionType; createdAt: string; user: UserSummary }>>([]);
  const [showMenu, setShowMenu] = useState(false);

  const openReactors = async () => {
    setShowReactorsSheet(true);
    setReactorsFilter('all');
    setReactorsLoading(true);
    try {
      const res = await apiRequest<{
        reactions: Array<{ reaction: ReactionType; createdAt: string; user: UserSummary }>;
      }>(`/posts/${localPost.id}/reactions`, { skipDedup: true });
      setReactors(res.reactions);
    } catch {
      setReactors([]);
    } finally {
      setReactorsLoading(false);
    }
  };
  const [showComments, setShowComments] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [localPost, setLocalPost] = useState(post);
  const reactionPopoverRef = useRef<HTMLDivElement>(null);
  const hoverTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (showReactions) animateReactionPopover(reactionPopoverRef.current);
  }, [showReactions]);

  const openHoverReactions = () => {
    if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = window.setTimeout(() => setShowReactions(true), 240);
  };
  const closeHoverReactions = () => {
    if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = window.setTimeout(() => setShowReactions(false), 260);
  };

  React.useEffect(() => {
    setLocalPost(post);
  }, [post]);

  const bgPreset = POST_BG_PRESETS.find((b) => b.id === localPost.backgroundPreset);
  const hasColoredBg = bgPreset && bgPreset.id !== 'none' && localPost.media.length === 0 && !localPost.poll;

  const handleReact = async (reaction: ReactionType) => {
    setShowReactions(false);
    if (!user) {
      openAuthModal('login');
      return;
    }
    const prev = localPost;
    const toggled = localPost.myReaction === reaction ? null : reaction;
    setLocalPost({
      ...localPost,
      myReaction: toggled,
      totalReactions: localPost.totalReactions + (toggled ? (localPost.myReaction ? 0 : 1) : -1),
    });
    try {
      const res = await apiRequest<{ post: PostItem }>(`/posts/${localPost.id}/react`, {
        method: 'POST',
        body: JSON.stringify({ reaction }),
      });
      setLocalPost(res.post);
      onUpdated?.(res.post);
    } catch {
      setLocalPost(prev);
      showToast('Không thể cập nhật cảm xúc', 'error');
    }
  };

  const handleVote = async (optionId: string) => {
    if (!user) {
      openAuthModal('login');
      return;
    }
    try {
      const res = await apiRequest<{ post: PostItem }>(`/posts/${localPost.id}/poll/vote`, {
        method: 'POST',
        body: JSON.stringify({ optionId }),
      });
      setLocalPost(res.post);
      onUpdated?.(res.post);
    } catch {
      showToast('Không thể bình chọn', 'error');
    }
  };

  const handleSave = async () => {
    setShowMenu(false);
    try {
      const res = await apiRequest<{ isSaved: boolean }>(`/posts/${localPost.id}/save`, { method: 'POST' });
      setLocalPost((p) => ({ ...p, isSaved: res.isSaved }));
      showToast(res.isSaved ? 'Đã lưu bài viết' : 'Đã bỏ lưu bài viết', 'success');
    } catch {
      showToast('Thao tác thất bại', 'error');
    }
  };

  const handleHide = async () => {
    setShowMenu(false);
    await apiRequest(`/posts/${localPost.id}/hide`, { method: 'POST' });
    onDeleted?.(localPost.id);
    showToast('Đã ẩn bài viết khỏi bảng tin');
  };

  const handlePin = async () => {
    setShowMenu(false);
    const res = await apiRequest<{ post: PostItem }>(`/posts/${localPost.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isPinned: !localPost.isPinned }),
    });
    setLocalPost(res.post);
    onUpdated?.(res.post);
    showToast(res.post.isPinned ? 'Đã ghim bài viết' : 'Đã bỏ ghim');
  };

  const handleDelete = async () => {
    setShowMenu(false);
    const ok = await confirm({
      title: 'Xóa bài viết này?',
      description: 'Bài viết cùng toàn bộ bình luận và cảm xúc sẽ bị xóa khỏi bảng tin. Bạn có chắc chắn muốn tiếp tục?',
      confirmText: 'Xóa bài viết',
      variant: 'danger',
    });
    if (!ok) return;
    await apiRequest(`/posts/${localPost.id}`, { method: 'DELETE' });
    onDeleted?.(localPost.id);
    showToast('Đã xóa bài viết', 'success');
  };

  const handleShare = async () => {
    if (!user) {
      openAuthModal('login');
      return;
    }
    try {
      await apiRequest('/posts', {
        method: 'POST',
        body: JSON.stringify({ content: '', sharedPostId: localPost.id, privacy: 'public' }),
      });
      setLocalPost((p) => ({ ...p, sharesCount: p.sharesCount + 1 }));
      showToast('Đã chia sẻ bài viết lên trang cá nhân', 'success');
    } catch {
      showToast('Không thể chia sẻ bài viết', 'error');
    }
  };

  const PrivacyIcon = localPost.privacy === 'only_me' ? Lock : localPost.privacy === 'friends' ? Users : Globe;
  const myMeta = localPost.myReaction ? REACTION_META[localPost.myReaction] : null;
  const isOwner = user?.id === localPost.author.id;

  return (
    <article className="vtop-elevated vtop-lazy-card sm:rounded-2xl overflow-visible" data-testid="post-card">
      {/* Author Header */}
      <div className="flex items-start justify-between px-3.5 pt-3 pb-2">
        <UserHoverCard user={localPost.author}>
          <button
            type="button"
            onClick={() => navigate(`/profile/${localPost.author.username}`)}
            className="flex items-center gap-2.5 text-left cursor-pointer min-h-[44px]"
          >
            <Avatar
              src={localPost.author.avatarUrl}
              name={localPost.author.displayName}
              isOnline={localPost.author.isOnline}
              verified={localPost.author.verified}
            />
            <div>
              <div className="text-[16px] font-bold leading-snug flex items-center flex-wrap gap-1.5">
                <span>{localPost.author.displayName}</span>
                <CrownBadge crownLevel={localPost.author.crownLevel} enabled={localPost.author.crownEnabled} compact />
                {localPost.author.role === 'creator' && (
                  <span className="text-[11px] px-1.5 py-0.5 rounded bg-[#176451]/15 text-[#176451] font-bold">Creator</span>
                )}
                {(localPost.author.userLevel || 1) >= 2 && (
                  <span className="text-[11px] px-1.5 py-0.5 rounded bg-[#C88B2B]/15 text-[#C88B2B] font-bold">
                    Lv.{localPost.author.userLevel}
                  </span>
                )}
                {localPost.feeling && <span className="font-normal vtop-muted">đang cảm thấy {localPost.feeling}</span>}
                {localPost.location && <span className="font-normal vtop-muted">tại {localPost.location}</span>}
              </div>
              <div className="flex items-center gap-1.5 text-[13px] vtop-muted">
                {localPost.isPinned && <Pin className="w-3.5 h-3.5 text-[#176451]" />}
                <span>{formatRelativeTime(localPost.createdAt)}</span>
                <span>·</span>
                <PrivacyIcon className="w-3.5 h-3.5" />
              </div>
            </div>
          </button>
        </UserHoverCard>

        <button
          type="button"
          onClick={() => setShowMenu(true)}
          aria-label="Tùy chọn bài viết"
          className="touch-target rounded-full vtop-muted hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
        >
          <MoreHorizontal className="w-5 h-5" />
        </button>
      </div>

      {/* Content */}
      {localPost.content && (
        <div
          className={
            hasColoredBg
              ? 'mx-0 px-6 py-12 text-center text-[22px] font-bold leading-snug'
              : 'px-4 pb-3 text-[16px] leading-[1.6] whitespace-pre-wrap break-words'
          }
          style={hasColoredBg ? { backgroundColor: bgPreset.bg, color: bgPreset.text } : undefined}
        >
          {hasColoredBg ? (
            localPost.content
          ) : (
            <RichPostText
              text={localPost.content}
              onHashtag={(tag) => navigate(`/search?q=${encodeURIComponent(tag)}`)}
              onMention={(uname) => navigate(`/profile/${uname}`)}
            />
          )}
        </div>
      )}

      {/* Link preview */}
      {localPost.linkUrl && (
        <a
          href={localPost.linkUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="block mx-3.5 mb-2.5 p-3 rounded-xl vtop-surface-2 border vtop-border"
        >
          <div className="text-[13px] vtop-muted truncate">{localPost.linkUrl}</div>
          {localPost.linkTitle && <div className="text-[15px] font-bold mt-0.5">{localPost.linkTitle}</div>}
          {localPost.linkDescription && <div className="text-[14px] vtop-muted mt-0.5 line-clamp-2">{localPost.linkDescription}</div>}
        </a>
      )}

      {/* Media Gallery (clean rounded framing + click-to-zoom Lightbox) */}
      {localPost.media.length > 0 && (
        <div className="px-4 pb-3">
          <div
            className={`grid gap-1.5 rounded-xl overflow-hidden bg-black/10 ${
              localPost.media.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
            }`}
          >
            {localPost.media.slice(0, 4).map((m, mediaIdx) =>
              m.type === 'video' ? (
                <video
                  key={m.id}
                  src={m.url}
                  controls
                  playsInline
                  preload="metadata"
                  className="w-full max-h-[440px] bg-black rounded-xl"
                />
              ) : (
                <div
                  key={m.id}
                  onDoubleClick={(e) => {
                    animateDoubleTapHeart(e.currentTarget);
                    if (localPost.myReaction !== 'love') handleReact('love');
                  }}
                  className="relative block w-full overflow-hidden cursor-zoom-in group select-none"
                >
                  <img
                    src={m.url}
                    alt="Ảnh bài viết"
                    loading="lazy"
                    decoding="async"
                    onClick={() => setLightboxUrl(String(mediaIdx))}
                    className="w-full max-h-[440px] object-cover transition-transform duration-300 group-hover:scale-[1.015]"
                  />
                </div>
              ),
            )}
          </div>
        </div>
      )}

      {/* Poll */}
      {localPost.poll && (
        <div className="mx-3.5 mb-2.5 p-3.5 rounded-xl vtop-surface-2 border vtop-border">
          <div className="text-[16px] font-bold mb-2.5">{localPost.poll.question}</div>
          <div className="space-y-2">
            {localPost.poll.options.map((opt) => {
              const pct =
                localPost.poll!.totalVotes > 0 ? Math.round((opt.votesCount / localPost.poll!.totalVotes) * 100) : 0;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleVote(opt.id)}
                  className={`relative w-full min-h-[44px] px-3 py-2 rounded-lg border text-left overflow-hidden cursor-pointer ${
                    opt.votedByMe ? 'border-[#176451]' : 'vtop-border'
                  } vtop-surface`}
                >
                  <div
                    className="absolute inset-y-0 left-0 bg-[#176451]/15 transition-all"
                    style={{ width: `${pct}%` }}
                  />
                  <div className="relative flex items-center justify-between text-[15px] font-medium">
                    <span>{opt.text}</span>
                    <span className="text-[13px] vtop-muted">{pct}%</span>
                  </div>
                </button>
              );
            })}
          </div>
          <div className="text-[13px] vtop-muted mt-2">{localPost.poll.totalVotes} lượt bình chọn</div>
        </div>
      )}

      {/* Shared Post Embed */}
      {localPost.sharedPost && (
        <div
          onClick={() => navigate(`/post/${localPost.sharedPost!.id}`)}
          className="mx-3.5 mb-2.5 p-3 rounded-xl border vtop-border vtop-surface-2 cursor-pointer"
        >
          <div className="flex items-center gap-2 mb-1.5">
            <Avatar src={localPost.sharedPost.author.avatarUrl} name={localPost.sharedPost.author.displayName} size="xs" />
            <span className="text-[14px] font-bold">{localPost.sharedPost.author.displayName}</span>
          </div>
          <p className="text-[15px] line-clamp-3">{localPost.sharedPost.content}</p>
        </div>
      )}

      {/* Stats Row */}
      <div className="flex items-center justify-between px-3.5 py-2 text-[14px] vtop-muted">
        <div className="flex items-center gap-1">
          {localPost.totalReactions > 0 && (
            <button
              type="button"
              onClick={openReactors}
              className="inline-flex items-center gap-1.5 hover:underline hover:text-[var(--vtop-text)] cursor-pointer transition-colors"
            >
              <span>
                {REACTION_TYPES.filter((t) => localPost.reactionCounts[t] > 0)
                  .slice(0, 3)
                  .map((t) => REACTION_META[t].emoji)
                  .join('')}
              </span>
              <span className="font-semibold">{localPost.totalReactions}</span>
            </button>
          )}
        </div>
        <div className="flex items-center gap-3">
          {localPost.commentsCount > 0 && (
            <button type="button" onClick={() => setShowComments(true)} className="cursor-pointer">
              {localPost.commentsCount} bình luận
            </button>
          )}
          {localPost.sharesCount > 0 && <span>{localPost.sharesCount} lượt chia sẻ</span>}
        </div>
      </div>

      {/* Action Bar with Floating Hover/Long-press Reaction Popover (clean, zero extra hint lines) */}
      <div className="relative border-t vtop-border px-2 py-1.5">
        {showReactions && (
          <div
            ref={reactionPopoverRef}
            onMouseEnter={() => {
              if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
            }}
            onMouseLeave={closeHoverReactions}
            className="absolute left-3 bottom-full mb-2 z-20 px-2.5 py-1.5 rounded-full vtop-surface border vtop-border shadow-xl flex items-center gap-1"
          >
            {REACTION_TYPES.map((rt) => (
              <button
                key={rt}
                type="button"
                onClick={(e) => {
                  animateReactionBurst(e.currentTarget, REACTION_META[rt].emoji);
                  handleReact(rt);
                }}
                aria-label={REACTION_META[rt].label}
                className="w-10 h-10 rounded-full flex items-center justify-center text-[24px] hover:scale-125 transition-transform cursor-pointer"
              >
                {REACTION_META[rt].emoji}
              </button>
            ))}
          </div>
        )}

        <div className="grid grid-cols-3 gap-1">
          <button
            type="button"
            onMouseEnter={openHoverReactions}
            onMouseLeave={closeHoverReactions}
            onClick={(e) => {
              animatePop(e.currentTarget, 1.12);
              if (!localPost.myReaction) animateReactionBurst(e.currentTarget, '👍');
              handleReact(localPost.myReaction || 'like');
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              setShowReactions((v) => !v);
            }}
            className="flex items-center justify-center gap-1.5 min-h-[42px] rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-[15px] font-semibold cursor-pointer pressable"
            style={myMeta ? { color: myMeta.color } : undefined}
          >
            {myMeta ? <span className="text-[18px]">{myMeta.emoji}</span> : <ThumbsUp className="w-[18px] h-[18px]" />}
            <span>{myMeta ? myMeta.label : 'Thích'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowComments(true)}
            className="flex items-center justify-center gap-1.5 min-h-[42px] rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-[15px] font-semibold vtop-muted cursor-pointer pressable"
          >
            <MessageSquare className="w-[18px] h-[18px]" />
            <span>Bình luận</span>
          </button>

          <button
            type="button"
            onClick={handleShare}
            className="flex items-center justify-center gap-1.5 min-h-[42px] rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-[15px] font-semibold vtop-muted cursor-pointer pressable"
          >
            <Share2 className="w-[18px] h-[18px]" />
            <span>Chia sẻ</span>
          </button>
        </div>
      </div>

      {/* Image Lightbox Modal */}
      {lightboxUrl &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] bg-black/90 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setLightboxUrl(null)}
          >
            <button
              type="button"
              onClick={() => setLightboxUrl(null)}
              aria-label="Đóng ảnh"
              className="fixed top-4 right-4 w-11 h-11 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-6 h-6" />
            </button>
            <img
              src={lightboxUrl}
              alt="Xem ảnh lớn"
              className="max-w-full max-h-[90dvh] rounded-2xl object-contain shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            />
          </div>,
          document.body,
        )}

      {/* Post Menu BottomSheet */}
      <BottomSheet open={showMenu} onClose={() => setShowMenu(false)} title="Tùy chọn bài viết">
        <div className="space-y-1">
          <button
            type="button"
            onClick={handleSave}
            className="w-full flex items-center gap-3 px-3 min-h-[48px] rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-[16px] font-medium cursor-pointer"
          >
            <Bookmark className="w-5 h-5" />
            <span>{localPost.isSaved ? 'Bỏ lưu bài viết' : 'Lưu bài viết'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(`${window.location.origin}/post/${localPost.id}`);
              setShowMenu(false);
              showToast('Đã sao chép liên kết bài viết');
            }}
            className="w-full flex items-center gap-3 px-3 min-h-[48px] rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-[16px] font-medium cursor-pointer"
          >
            <Link2 className="w-5 h-5" />
            <span>Sao chép liên kết</span>
          </button>
          {isOwner && (
            <button
              type="button"
              onClick={handlePin}
              className="w-full flex items-center gap-3 px-3 min-h-[48px] rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-[16px] font-medium cursor-pointer"
            >
              <Pin className="w-5 h-5" />
              <span>{localPost.isPinned ? 'Bỏ ghim bài viết' : 'Ghim lên trang cá nhân'}</span>
            </button>
          )}
          {!isOwner && (
            <button
              type="button"
              onClick={handleHide}
              className="w-full flex items-center gap-3 px-3 min-h-[48px] rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-[16px] font-medium cursor-pointer"
            >
              <EyeOff className="w-5 h-5" />
              <span>Ẩn bài viết này</span>
            </button>
          )}
          {!isOwner && onReport && (
            <button
              type="button"
              onClick={() => {
                setShowMenu(false);
                onReport(localPost.id);
              }}
              className="w-full flex items-center gap-3 px-3 min-h-[48px] rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-[16px] font-medium text-[#F0445D] cursor-pointer"
            >
              <Flag className="w-5 h-5" />
              <span>Báo cáo vi phạm</span>
            </button>
          )}
          {isOwner && (
            <button
              type="button"
              onClick={handleDelete}
              className="w-full flex items-center gap-3 px-3 min-h-[48px] rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-[16px] font-medium text-[#F0445D] cursor-pointer"
            >
              <Trash2 className="w-5 h-5" />
              <span>Xóa bài viết</span>
            </button>
          )}
        </div>
      </BottomSheet>

      {/* Facebook-style Full Post & Comments Modal ("Bài viết của ...") */}
      <PostCommentsModal
        open={showComments}
        onClose={() => setShowComments(false)}
        post={localPost}
        onReact={handleReact}
        onShare={handleShare}
        onOpenLightbox={(url) => setLightboxUrl(url)}
        onCountChange={(count) => setLocalPost((p) => ({ ...p, commentsCount: count }))}
      />

      {/* Reactors Viewer BottomSheet (Who reacted to this post) */}
      <BottomSheet
        open={showReactorsSheet}
        onClose={() => setShowReactorsSheet(false)}
        title={`Cảm xúc (${localPost.totalReactions})`}
      >
        <div className="space-y-3">
          {/* Reaction Type Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            <button
              type="button"
              onClick={() => setReactorsFilter('all')}
              className={`shrink-0 px-3 min-h-[36px] rounded-full text-[13px] font-bold cursor-pointer ${
                reactorsFilter === 'all' ? 'bg-[#176451] text-white' : 'vtop-surface-2'
              }`}
            >
              Tất cả ({reactors.length})
            </button>
            {REACTION_TYPES.filter((t) => reactors.some((r) => r.reaction === t)).map((t) => {
              const cnt = reactors.filter((r) => r.reaction === t).length;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setReactorsFilter(t)}
                  className={`shrink-0 px-3 min-h-[36px] rounded-full text-[13px] font-bold cursor-pointer inline-flex items-center gap-1 ${
                    reactorsFilter === t ? 'bg-[#176451] text-white' : 'vtop-surface-2'
                  }`}
                >
                  <span>{REACTION_META[t].emoji}</span>
                  <span>{cnt}</span>
                </button>
              );
            })}
          </div>

          {reactorsLoading ? (
            <LoadingIndicator />
          ) : (
            <div className="divide-y vtop-border">
              {reactors
                .filter((r) => reactorsFilter === 'all' || r.reaction === reactorsFilter)
                .map((r) => (
                  <div key={`${r.user.id}-${r.reaction}`} className="py-2.5 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setShowReactorsSheet(false);
                        navigate(`/profile/${r.user.username}`);
                      }}
                      className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                    >
                      <div className="relative">
                        <Avatar src={r.user.avatarUrl} name={r.user.displayName} size="md" verified={r.user.verified} />
                        <span className="absolute -bottom-1 -right-1 text-[15px] leading-none bg-[var(--vtop-surface)] rounded-full p-0.5">
                          {REACTION_META[r.reaction].emoji}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <div className="text-[15px] font-bold truncate">{r.user.displayName}</div>
                        <div className="text-[12px] vtop-muted truncate">
                          @{r.user.username} · {REACTION_META[r.reaction].label}
                        </div>
                      </div>
                    </button>

                    {user && user.id !== r.user.id && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setShowReactorsSheet(false);
                          openChatWithUser(r.user.id);
                        }}
                      >
                        <MessageCircle className="w-4 h-4" /> Nhắn tin
                      </Button>
                    )}
                  </div>
                ))}
            </div>
          )}
        </div>
      </BottomSheet>
      {/* Facebook-Style Fullscreen Media Lightbox with ←/→ Keyboard Nav & Download */}
      <MediaLightbox
        items={localPost.media}
        index={lightboxUrl !== null ? Number(lightboxUrl) : null}
        caption={localPost.content}
        authorName={localPost.author.displayName}
        onChangeIndex={(next) => setLightboxUrl(String(next))}
        onClose={() => setLightboxUrl(null)}
      />
    </article>
  );
}
