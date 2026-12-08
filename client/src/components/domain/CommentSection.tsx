import React, { useEffect, useState } from 'react';
import { Send, Trash2 } from 'lucide-react';
import type { CommentItem } from '@vtop/shared';
import { Avatar, EmptyState, LoadingIndicator } from '../ui';
import { apiRequest } from '../../lib/api';
import { formatRelativeTime } from '../../lib/format';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

export function CommentSection({
  postId,
  onCountChange,
}: {
  postId: string;
  onCountChange?: (count: number) => void;
}) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<{ id: string; name: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const load = async () => {
    try {
      const res = await apiRequest<{ comments: CommentItem[] }>(`/posts/${postId}/comments`, { skipDedup: true });
      setComments(res.comments);
      const total = res.comments.reduce((acc, c) => acc + 1 + (c.replies?.length || 0), 0);
      onCountChange?.(total);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [postId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || !user) return;
    setSubmitting(true);
    try {
      await apiRequest(`/posts/${postId}/comments`, {
        method: 'POST',
        body: JSON.stringify({ content: text.trim(), parentId: replyTo?.id || null }),
      });
      setText('');
      setReplyTo(null);
      await load();
    } catch (err: any) {
      showToast(err.message || 'Không thể gửi bình luận', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (commentId: string) => {
    try {
      await apiRequest(`/posts/comments/${commentId}`, { method: 'DELETE' });
      await load();
    } catch {
      showToast('Không thể xóa bình luận', 'error');
    }
  };

  if (loading) return <LoadingIndicator />;

  return (
    <div className="space-y-4">
      {comments.length === 0 ? (
        <EmptyState title="Chưa có bình luận nào" description="Hãy là người đầu tiên bình luận về bài viết này." />
      ) : (
        <div className="space-y-3">
          {comments.map((c) => (
            <div key={c.id} className="space-y-2">
              <div className="flex items-start gap-2.5">
                <Avatar src={c.author.avatarUrl} name={c.author.displayName} size="sm" />
                <div className="flex-1 min-w-0">
                  <div className="inline-block max-w-full px-3.5 py-2 rounded-2xl vtop-surface-2">
                    <div className="text-[14px] font-bold">{c.author.displayName}</div>
                    <div className="text-[15px] break-words">{c.content}</div>
                  </div>
                  <div className="flex items-center gap-3 px-2 mt-1 text-[13px] vtop-muted">
                    <span>{formatRelativeTime(c.createdAt)}</span>
                    {user && (
                      <button
                        type="button"
                        onClick={() => setReplyTo({ id: c.id, name: c.author.displayName })}
                        className="font-semibold cursor-pointer"
                      >
                        Trả lời
                      </button>
                    )}
                    {user?.id === c.author.id && (
                      <button type="button" onClick={() => handleDelete(c.id)} className="text-[#E41E3F] cursor-pointer">
                        <Trash2 className="w-3.5 h-3.5 inline" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Nested replies */}
              {c.replies && c.replies.length > 0 && (
                <div className="pl-10 space-y-2">
                  {c.replies.map((r) => (
                    <div key={r.id} className="flex items-start gap-2">
                      <Avatar src={r.author.avatarUrl} name={r.author.displayName} size="xs" />
                      <div className="flex-1 min-w-0">
                        <div className="inline-block max-w-full px-3 py-1.5 rounded-2xl vtop-surface-2">
                          <div className="text-[14px] font-bold">{r.author.displayName}</div>
                          <div className="text-[15px] break-words">{r.content}</div>
                        </div>
                        <div className="text-[12px] vtop-muted px-2 mt-0.5">{formatRelativeTime(r.createdAt)}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {user && (
        <form onSubmit={handleSubmit} className="sticky bottom-0 pt-2 vtop-surface border-t vtop-border">
          {replyTo && (
            <div className="flex items-center justify-between text-[13px] vtop-muted mb-1.5 px-1">
              <span>Đang trả lời {replyTo.name}</span>
              <button type="button" onClick={() => setReplyTo(null)} className="text-[#1877F2] font-semibold cursor-pointer">
                Hủy
              </button>
            </div>
          )}
          <div className="flex items-center gap-2">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Viết bình luận..."
              className="flex-1 min-h-[44px] px-4 rounded-full vtop-surface-2 text-[15px] outline-none focus:ring-2 focus:ring-[#1877F2]"
            />
            <button
              type="submit"
              disabled={submitting || !text.trim()}
              aria-label="Gửi bình luận"
              className="touch-target rounded-full bg-[#1877F2] text-white disabled:opacity-40 cursor-pointer"
            >
              <Send className="w-5 h-5" />
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
