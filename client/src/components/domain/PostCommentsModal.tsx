import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Globe, Lock, MessageSquare, Share2, ThumbsUp, Users, X } from 'lucide-react';
import { POST_BG_PRESETS, REACTION_META, type PostItem, type ReactionType } from '@vtop/shared';
import { Avatar } from '../ui';
import { CrownBadge } from './CrownBadge';
import { CommentSection } from './CommentSection';
import { formatRelativeTime } from '../../lib/format';

interface PostCommentsModalProps {
  open: boolean;
  onClose: () => void;
  post: PostItem;
  onReact: (reaction: ReactionType) => void;
  onShare: () => void;
  onOpenLightbox: (url: string) => void;
  onCountChange: (count: number) => void;
}

export function PostCommentsModal({
  open,
  onClose,
  post,
  onReact,
  onShare,
  onOpenLightbox,
  onCountChange,
}: PostCommentsModalProps) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  const bgPreset = POST_BG_PRESETS.find((b) => b.id === post.backgroundPreset);
  const hasColoredBg = Boolean(bgPreset && bgPreset.id !== 'none' && post.media.length === 0 && !post.poll);
  const myMeta = post.myReaction ? REACTION_META[post.myReaction] : null;
  const topReactionEmojis = Object.entries(post.reactionCounts || {})
    .filter(([, cnt]) => cnt > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([key]) => REACTION_META[key as ReactionType]?.emoji)
    .filter(Boolean);

  return createPortal(
    <div
      className="fixed inset-0 z-[90] bg-black/65 backdrop-blur-sm flex items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Bài viết của ${post.author.displayName}`}
        className="w-full max-w-[680px] h-full sm:h-auto sm:max-h-[90dvh] vtop-surface sm:rounded-[24px] border vtop-border shadow-[0_28px_80px_rgba(0,0,0,0.45)] flex flex-col overflow-hidden animate-vtop-pop"
      >
        {/* Facebook-style Centered Header */}
        <div className="relative px-4 py-3.5 border-b vtop-border flex items-center justify-center shrink-0">
          <h2 className="text-[17px] sm:text-[18px] font-extrabold truncate px-10">
            Bài viết của {post.author.displayName}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="absolute right-3 w-9 h-9 rounded-full vtop-surface-2 hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Post + Comments Body */}
        <div className="flex-1 overflow-y-auto px-4 pt-3.5 pb-2 space-y-3.5">
          {/* Author Row */}
          <div className="flex items-center gap-2.5">
            <Avatar src={post.author.avatarUrl} name={post.author.displayName} size="md" verified={post.author.verified} />
            <div className="min-w-0">
              <div className="text-[15px] font-extrabold flex items-center gap-1.5 flex-wrap">
                <span>{post.author.displayName}</span>
                <CrownBadge crownLevel={post.author.crownLevel} enabled={post.author.crownEnabled} compact />
              </div>
              <div className="text-[12.5px] vtop-muted flex items-center gap-1.5">
                <span>{formatRelativeTime(post.createdAt)}</span>
                <span>·</span>
                {post.privacy === 'public' ? (
                  <Globe className="w-3.5 h-3.5" />
                ) : post.privacy === 'friends' ? (
                  <Users className="w-3.5 h-3.5" />
                ) : (
                  <Lock className="w-3.5 h-3.5" />
                )}
              </div>
            </div>
          </div>

          {/* Post Content */}
          {post.content && (
            hasColoredBg ? (
              <div
                className="rounded-2xl min-h-[200px] p-6 flex items-center justify-center text-center text-white text-[22px] font-extrabold leading-snug"
                style={{ backgroundColor: bgPreset?.bg || '#176451' }}
              >
                {post.content}
              </div>
            ) : (
              <p className="text-[15.5px] leading-relaxed whitespace-pre-wrap break-words">{post.content}</p>
            )
          )}

          {/* Post Media */}
          {post.media.length > 0 && (
            <div className={`grid gap-1.5 rounded-2xl overflow-hidden ${post.media.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
              {post.media.map((m) => (
                <div key={m.id} className="bg-black/5 overflow-hidden">
                  {m.type === 'video' ? (
                    <video src={m.url} controls className="w-full max-h-[380px] object-contain bg-black" />
                  ) : (
                    <img
                      src={m.url}
                      alt=""
                      onClick={() => onOpenLightbox(m.url)}
                      className="w-full max-h-[380px] object-cover cursor-pointer hover:brightness-95 transition"
                    />
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Reaction & Counts Summary Bar */}
          <div className="flex items-center justify-between text-[13.5px] vtop-muted pt-1">
            <div className="flex items-center gap-1.5">
              {topReactionEmojis.length > 0 && (
                <span className="inline-flex items-center -space-x-1">
                  {topReactionEmojis.map((em, i) => (
                    <span key={i} className="text-[15px]">{em}</span>
                  ))}
                </span>
              )}
              <span>{post.totalReactions > 0 ? `${post.totalReactions} cảm xúc` : 'Chưa có cảm xúc'}</span>
            </div>
            <div className="flex items-center gap-3">
              <span>{post.commentsCount} bình luận</span>
              <span>{post.sharesCount} lượt chia sẻ</span>
            </div>
          </div>

          {/* 3-Button Facebook Action Row */}
          <div className="grid grid-cols-3 gap-1 py-1 border-y vtop-border">
            <button
              type="button"
              onClick={() => onReact(post.myReaction || 'like')}
              className="flex items-center justify-center gap-1.5 h-10 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-[14.5px] font-bold cursor-pointer"
              style={myMeta ? { color: myMeta.color } : undefined}
            >
              {myMeta ? <span className="text-[17px]">{myMeta.emoji}</span> : <ThumbsUp className="w-4 h-4" />}
              <span>{myMeta ? myMeta.label : 'Thích'}</span>
            </button>
            <div className="flex items-center justify-center gap-1.5 h-10 rounded-xl text-[14.5px] font-bold text-[#176451] dark:text-[#8FE3C4]">
              <MessageSquare className="w-4 h-4" />
              <span>Bình luận</span>
            </div>
            <button
              type="button"
              onClick={onShare}
              className="flex items-center justify-center gap-1.5 h-10 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-[14.5px] font-bold vtop-muted cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
              <span>Chia sẻ</span>
            </button>
          </div>

          {/* Full Threaded Comments Section */}
          <CommentSection postId={post.id} onCountChange={onCountChange} />
        </div>
      </div>
    </div>,
    document.body,
  );
}
