import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Globe, Link2, Lock, MessageCircle, Send, Share2, Users, X } from 'lucide-react';
import type { PostItem, PrivacyLevel, UserProfile } from '@vtop/shared';
import { Avatar, Button } from '../ui';
import { CrownBadge } from './CrownBadge';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useChatDock } from '../../context/ChatDockContext';

interface SharePostModalProps {
  open: boolean;
  onClose: () => void;
  post: PostItem;
  onShared: (newSharesCount: number) => void;
}

export function SharePostModal({ open, onClose, post, onShared }: SharePostModalProps) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { openCompose } = useChatDock();
  const [caption, setCaption] = useState('');
  const [privacy, setPrivacy] = useState<PrivacyLevel>('public');
  const [sharing, setSharing] = useState(false);
  const [friends, setFriends] = useState<UserProfile[]>([]);
  const [sentIds, setSentIds] = useState<Set<string>>(new Set());
  const [sendingId, setSendingId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    if (user) {
      apiRequest<{ friends: UserProfile[] }>('/users/friends/list', { skipDedup: true })
        .then((res) => setFriends(res.friends.slice(0, 12)))
        .catch(() => {});
    }
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose, user]);

  if (!open) return null;

  const postUrl = `${window.location.origin}/post/${post.id}`;

  const handleShareToFeed = async () => {
    if (!user) return;
    setSharing(true);
    try {
      await apiRequest('/posts', {
        method: 'POST',
        body: JSON.stringify({
          content: caption.trim() || `Đã chia sẻ bài viết của ${post.author.displayName}`,
          privacy,
          sharedPostId: post.id,
        }),
      });
      const nextCount = post.sharesCount + 1;
      onShared(nextCount);
      setCaption('');
      onClose();
      showToast('Đã chia sẻ bài viết lên Bảng tin của bạn!', 'success');
    } catch (err: any) {
      showToast(err.message || 'Không thể chia sẻ bài viết', 'error');
    } finally {
      setSharing(false);
    }
  };

  const handleSendToFriend = async (friend: UserProfile) => {
    if (sentIds.has(friend.id) || sendingId === friend.id) return;
    setSendingId(friend.id);
    try {
      const conv = await apiRequest<{ conversationId: string }>('/messenger/conversations/direct', {
        method: 'POST',
        body: JSON.stringify({ targetUserId: friend.id }),
      });
      await apiRequest(`/messenger/conversations/${conv.conversationId}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          messageType: 'text',
          content: `📎 Chia sẻ bài viết của ${post.author.displayName}: ${post.content ? `"${post.content.slice(0, 80)}" ` : ''}${postUrl}`,
        }),
      });
      setSentIds((prev) => new Set(prev).add(friend.id));
      showToast(`Đã gửi cho ${friend.displayName} qua Messenger!`, 'success');
    } catch {
      showToast('Không thể gửi tin nhắn lúc này', 'error');
    } finally {
      setSendingId(null);
    }
  };

  const handleCopyLink = () => {
    navigator.clipboard?.writeText(postUrl).catch(() => {});
    showToast('Đã sao chép liên kết bài viết!', 'success');
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[95] bg-black/65 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Chia sẻ bài viết"
        className="w-full max-w-[540px] max-h-[90dvh] vtop-surface rounded-[24px] border vtop-border shadow-[0_28px_80px_rgba(0,0,0,0.45)] flex flex-col overflow-hidden animate-vtop-pop"
      >
        {/* Facebook-style Centered Header */}
        <div className="relative px-4 py-3.5 border-b vtop-border flex items-center justify-center shrink-0">
          <h2 className="text-[18px] font-extrabold">Chia sẻ</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="absolute right-3 w-9 h-9 rounded-full vtop-surface-2 hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-4 space-y-4">
          {/* 1. Share to Feed Section */}
          {user && (
            <div className="space-y-3">
              <div className="flex items-center gap-2.5">
                <Avatar src={user.avatarUrl} name={user.displayName} size="md" isOnline />
                <div className="min-w-0">
                  <div className="text-[15px] font-extrabold flex items-center gap-1.5">
                    <span className="truncate">{user.displayName}</span>
                    {user.crownEnabled && (user.crownLevel ?? 0) > 0 && (
                      <CrownBadge crownLevel={user.crownLevel!} compact />
                    )}
                  </div>
                  <div className="inline-flex items-center gap-1 mt-0.5 px-2.5 py-0.5 rounded-lg vtop-surface-2 text-[12px] font-bold">
                    {privacy === 'public' ? (
                      <Globe className="w-3.5 h-3.5 text-[#176451]" />
                    ) : privacy === 'friends' ? (
                      <Users className="w-3.5 h-3.5 text-[#176451]" />
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-[#176451]" />
                    )}
                    <select
                      aria-label="Quyền riêng tư khi chia sẻ"
                      value={privacy}
                      onChange={(e) => setPrivacy(e.target.value as PrivacyLevel)}
                      className="bg-transparent outline-none cursor-pointer"
                    >
                      <option value="public">Bảng tin · Công khai</option>
                      <option value="friends">Bảng tin · Bạn bè</option>
                      <option value="only_me">Chỉ mình tôi</option>
                    </select>
                  </div>
                </div>
              </div>

              <textarea
                rows={3}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Hãy nói gì đó về nội dung này..."
                className="w-full p-3 rounded-2xl vtop-surface-2 text-[15px] outline-none focus:ring-2 focus:ring-[#176451] resize-none"
              />

              {/* Compact Original Post Preview */}
              <div className="flex items-center gap-3 p-2.5 rounded-2xl border vtop-border vtop-surface-2/60">
                {post.media[0] ? (
                  <img src={post.media[0].thumbnailUrl || post.media[0].url} alt="" className="w-14 h-14 rounded-xl object-cover shrink-0 bg-black/10" />
                ) : (
                  <Avatar src={post.author.avatarUrl} name={post.author.displayName} size="md" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-extrabold truncate">{post.author.displayName}</div>
                  <div className="text-[12.5px] vtop-muted line-clamp-2">{post.content || 'Bài viết có phương tiện đính kèm'}</div>
                </div>
              </div>

              <div className="flex justify-end">
                <Button onClick={handleShareToFeed} loading={sharing} className="!px-6">
                  <Share2 className="w-4 h-4" /> Chia sẻ ngay
                </Button>
              </div>
            </div>
          )}

          {/* 2. Send in VTOP Messenger Row */}
          {friends.length > 0 && (
            <div className="pt-3 border-t vtop-border space-y-2.5">
              <div className="text-[14px] font-extrabold">Gửi bằng Messenger</div>
              <div className="flex items-start gap-3 overflow-x-auto no-scrollbar pb-1">
                {friends.map((f) => {
                  const isSent = sentIds.has(f.id);
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => handleSendToFriend(f)}
                      className="flex flex-col items-center gap-1.5 w-[68px] shrink-0 cursor-pointer group"
                    >
                      <div className="relative">
                        <Avatar src={f.avatarUrl} name={f.displayName} size="md" isOnline={f.isOnline} />
                        {isSent && (
                          <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-[#176451] text-white border-2 border-[var(--vtop-surface)] flex items-center justify-center">
                            <Check className="w-3 h-3" />
                          </span>
                        )}
                      </div>
                      <span className="text-[11.5px] font-semibold truncate w-full text-center group-hover:text-[#176451]">
                        {isSent ? 'Đã gửi' : f.displayName.split(' ')[0]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3. Share To External / Quick Actions */}
          <div className="pt-3 border-t vtop-border space-y-2.5">
            <div className="text-[14px] font-extrabold">Chia sẻ lên</div>
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={handleCopyLink}
                className="flex flex-col items-center gap-1.5 cursor-pointer group"
              >
                <span className="w-12 h-12 rounded-full vtop-surface-2 group-hover:bg-[#EAF3E9] dark:group-hover:bg-[#173026] flex items-center justify-center text-[#176451] dark:text-[#8FE3C4] transition">
                  <Link2 className="w-5 h-5" />
                </span>
                <span className="text-[12px] font-semibold">Sao chép link</span>
              </button>

              {user && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    openCompose();
                  }}
                  className="flex flex-col items-center gap-1.5 cursor-pointer group"
                >
                  <span className="w-12 h-12 rounded-full vtop-surface-2 group-hover:bg-[#EAF3E9] dark:group-hover:bg-[#173026] flex items-center justify-center text-[#176451] dark:text-[#8FE3C4] transition">
                    <MessageCircle className="w-5 h-5" />
                  </span>
                  <span className="text-[12px] font-semibold">Tin nhắn mới</span>
                </button>
              )}

              {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                <button
                  type="button"
                  onClick={() => {
                    navigator.share({ title: `Bài viết của ${post.author.displayName}`, url: postUrl }).catch(() => {});
                  }}
                  className="flex flex-col items-center gap-1.5 cursor-pointer group"
                >
                  <span className="w-12 h-12 rounded-full vtop-surface-2 group-hover:bg-[#EAF3E9] dark:group-hover:bg-[#173026] flex items-center justify-center text-[#176451] dark:text-[#8FE3C4] transition">
                    <Send className="w-5 h-5" />
                  </span>
                  <span className="text-[12px] font-semibold">Khác...</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
