import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, CornerDownRight, History, Pencil, Send, Smile, Trash2 } from 'lucide-react';
import type { CommentItem } from '@vtop/shared';
import { Avatar, Button, EmptyState, LoadingIndicator, Modal } from '../ui';
import { CrownBadge } from './CrownBadge';
import { UserHoverCard } from './UserHoverCard';
import { useConfirm } from '../../context/ConfirmContext';
import { apiRequest } from '../../lib/api';
import { formatRelativeTime } from '../../lib/format';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { useToast } from '../../context/ToastContext';

interface CommentHistoryPayload {
  commentId: string;
  currentContent: string;
  createdAt: string;
  updatedAt: string;
  edits: Array<{ id: string; content: string; editedAt: string }>;
}

export function CommentSection({
  postId,
  onCountChange,
}: {
  postId: string;
  onCountChange?: (count: number) => void;
}) {
  const { user } = useAuth();
  const { socket } = useSocket();
  const { showToast } = useToast();
  const confirm = useConfirm();
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<{ id: string; name: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sortMode, setSortMode] = useState<'relevant' | 'newest' | 'oldest'>('relevant');
  const [expandedReplies, setExpandedReplies] = useState<Set<string>>(new Set());
  const [showEmojiQuick, setShowEmojiQuick] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Edit history modal state
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyData, setHistoryData] = useState<CommentHistoryPayload | null>(null);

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
    if (!socket) return;
    const onCommentUpdate = (p: { postId: string }) => {
      if (p.postId === postId) load();
    };
    socket.on('post:comment_updated', onCommentUpdate);
    return () => {
      socket.off('post:comment_updated', onCommentUpdate);
    };
  }, [postId, socket]);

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

  const startEdit = (c: CommentItem) => {
    setEditingId(c.id);
    setEditText(c.content);
  };

  const saveEdit = async (commentId: string) => {
    if (!editText.trim()) return;
    setSavingEdit(true);
    try {
      await apiRequest(`/posts/comments/${commentId}`, {
        method: 'PATCH',
        body: JSON.stringify({ content: editText.trim() }),
      });
      setEditingId(null);
      setEditText('');
      await load();
      showToast('Đã cập nhật bình luận', 'success');
    } catch (err: any) {
      showToast(err.message || 'Không thể sửa bình luận', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (commentId: string) => {
    const ok = await confirm({
      title: 'Xóa bình luận?',
      description: 'Bình luận này sẽ bị xóa vĩnh viễn và không thể khôi phục.',
      confirmText: 'Xóa bình luận',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await apiRequest(`/posts/comments/${commentId}`, { method: 'DELETE' });
      await load();
      showToast('Đã xóa bình luận', 'success');
    } catch {
      showToast('Không thể xóa bình luận', 'error');
    }
  };

  const openHistory = async (commentId: string) => {
    setHistoryOpen(true);
    setHistoryLoading(true);
    setHistoryData(null);
    try {
      const res = await apiRequest<CommentHistoryPayload>(`/posts/comments/${commentId}/history`, { skipDedup: true });
      setHistoryData(res);
    } catch {
      showToast('Không thể tải lịch sử chỉnh sửa', 'error');
      setHistoryOpen(false);
    } finally {
      setHistoryLoading(false);
    }
  };

  const renderCommentNode = (c: CommentItem, isReply = false) => {
    const canEdit = user?.id === c.author.id;
    const canDelete =
      user?.id === c.author.id || ['moderator', 'admin', 'super_admin'].includes(user?.role || '');
    const isEditing = editingId === c.id;

    return (
      <div className="flex items-start gap-2.5">
        <UserHoverCard user={c.author}>
          <Avatar src={c.author.avatarUrl} name={c.author.displayName} size={isReply ? 'xs' : 'sm'} isOnline={c.author.isOnline} />
        </UserHoverCard>
        <div className="flex-1 min-w-0">
          {isEditing ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveEdit(c.id);
              }}
              className="space-y-2"
            >
              <input
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setEditingId(null);
                    setEditText('');
                  }
                }}
                autoFocus
                className="w-full min-h-[40px] px-3.5 rounded-2xl vtop-surface-2 border border-[#176451] text-[14.5px] outline-none"
              />
              <div className="flex items-center gap-2">
                <Button size="sm" type="submit" loading={savingEdit} disabled={!editText.trim()}>
                  Lưu
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setEditText('');
                  }}
                >
                  Hủy
                </Button>
              </div>
            </form>
          ) : (
            <div className={`inline-block max-w-full rounded-2xl vtop-surface-2 ${isReply ? 'px-3 py-1.5' : 'px-3.5 py-2'}`}>
              <div className="text-[14px] font-bold flex items-center gap-1.5 flex-wrap">
                <span>{c.author.displayName}</span>
                <CrownBadge crownLevel={c.author.crownLevel} enabled={c.author.crownEnabled} compact />
              </div>
              <div className="text-[15px] break-words">{c.content}</div>
            </div>
          )}

          {!isEditing && (
            <div className="flex items-center flex-wrap gap-3 px-2 mt-1 text-[12.5px] vtop-muted">
              <span>{formatRelativeTime(c.createdAt)}</span>
              {c.isEdited && (
                <button
                  type="button"
                  onClick={() => openHistory(c.id)}
                  className="inline-flex items-center gap-1 font-semibold text-[#176451] hover:underline cursor-pointer"
                  title="Xem lịch sử chỉnh sửa"
                >
                  <History className="w-3 h-3" />
                  Đã chỉnh sửa
                </button>
              )}
              {user && !isReply && (
                <button
                  type="button"
                  onClick={() => setReplyTo({ id: c.id, name: c.author.displayName })}
                  className="font-semibold hover:underline cursor-pointer"
                >
                  Trả lời
                </button>
              )}
              {canEdit && (
                <button
                  type="button"
                  onClick={() => startEdit(c)}
                  className="inline-flex items-center gap-0.5 font-semibold hover:text-[#176451] cursor-pointer"
                >
                  <Pencil className="w-3 h-3" /> Sửa
                </button>
              )}
              {canDelete && (
                <button
                  type="button"
                  onClick={() => handleDelete(c.id)}
                  className="inline-flex items-center gap-0.5 font-semibold text-[#F0445D] hover:underline cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" /> Xóa
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  const sortedComments = useMemo(() => {
    const list = [...comments];
    if (sortMode === 'newest') {
      return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
    if (sortMode === 'oldest') {
      return list.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    }
    // 'relevant': comments with more replies first, then newest
    return list.sort((a, b) => {
      const diff = (b.replies?.length || 0) - (a.replies?.length || 0);
      if (diff !== 0) return diff;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [comments, sortMode]);

  const toggleReplies = (commentId: string) => {
    setExpandedReplies((prev) => {
      const next = new Set(prev);
      if (next.has(commentId)) next.delete(commentId);
      else next.add(commentId);
      return next;
    });
  };

  if (loading) return <LoadingIndicator />;

  return (
    <div className="space-y-3.5">
      {/* Facebook-style Sort Dropdown */}
      {comments.length > 0 && (
        <div className="flex items-center justify-between px-0.5">
          <div className="inline-flex items-center gap-1 text-[13.5px] font-bold vtop-muted">
            <select
              aria-label="Sắp xếp bình luận"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as any)}
              className="bg-transparent outline-none cursor-pointer font-bold hover:text-[var(--vtop-text)]"
            >
              <option value="relevant">Phù hợp nhất</option>
              <option value="newest">Mới nhất</option>
              <option value="oldest">Cũ nhất</option>
            </select>
          </div>
          <span className="text-[12px] vtop-muted">{comments.length} bình luận gốc</span>
        </div>
      )}

      {sortedComments.length === 0 ? (
        <EmptyState title="Chưa có bình luận nào" description="Hãy là người đầu tiên bình luận về bài viết này." />
      ) : (
        <div className="space-y-3">
          {sortedComments.map((c) => {
            const replies = c.replies || [];
            const isExpanded = expandedReplies.has(c.id);
            return (
              <div key={c.id} className="space-y-1.5">
                {renderCommentNode(c, false)}

                {/* Collapsible Facebook-style Nested Replies */}
                {replies.length > 0 && (
                  <div className="pl-11">
                    {!isExpanded ? (
                      <button
                        type="button"
                        onClick={() => toggleReplies(c.id)}
                        className="inline-flex items-center gap-1.5 text-[13px] font-bold vtop-muted hover:text-[#176451] cursor-pointer py-0.5"
                      >
                        <CornerDownRight className="w-3.5 h-3.5" />
                        <span>Xem {replies.length} câu trả lời</span>
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <div className="space-y-2 border-l-2 vtop-border pl-3 mt-1">
                        {replies.map((r) => (
                          <div key={r.id}>{renderCommentNode(r, true)}</div>
                        ))}
                        <button
                          type="button"
                          onClick={() => toggleReplies(c.id)}
                          className="inline-flex items-center gap-1 text-[12.5px] font-bold vtop-muted hover:text-[#176451] cursor-pointer"
                        >
                          <ChevronUp className="w-3.5 h-3.5" />
                          <span>Ẩn câu trả lời</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {user && (
        <form onSubmit={handleSubmit} className="sticky bottom-0 pt-2.5 pb-1 vtop-surface border-t vtop-border z-10">
          {replyTo && (
            <div className="flex items-center justify-between text-[12.5px] vtop-muted mb-1.5 px-2 py-1 rounded-xl bg-[#EAF3E9] dark:bg-[#173026]">
              <span>
                Đang trả lời <strong className="text-[#176451] dark:text-[#8FE3C4]">{replyTo.name}</strong>
              </span>
              <button type="button" onClick={() => setReplyTo(null)} className="text-[#176451] font-bold cursor-pointer">
                Hủy
              </button>
            </div>
          )}
          {showEmojiQuick && (
            <div className="flex items-center gap-1.5 mb-2 px-1">
              {['❤️', '😂', '😮', '👏', '🔥', '👍', '🎉', '😍'].map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setText((prev) => `${prev}${em}`)}
                  className="w-8 h-8 rounded-full vtop-surface-2 hover:scale-115 transition-transform text-[17px] cursor-pointer"
                >
                  {em}
                </button>
              ))}
            </div>
          )}
          <div className="flex items-start gap-2.5">
            <Avatar src={user.avatarUrl} name={user.displayName} size="sm" isOnline />
            <div className="flex-1 rounded-[20px] vtop-surface-2 px-3.5 py-2 focus-within:ring-2 focus-within:ring-[#176451] transition">
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={replyTo ? `Trả lời ${replyTo.name}...` : 'Viết bình luận công khai...'}
                className="w-full bg-transparent text-[14.5px] outline-none"
              />
              <div className="flex items-center justify-between mt-1.5 pt-1 border-t border-black/5 dark:border-white/5">
                <button
                  type="button"
                  onClick={() => setShowEmojiQuick((v) => !v)}
                  title="Chèn biểu cảm"
                  className="w-7 h-7 rounded-full hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center vtop-muted cursor-pointer"
                >
                  <Smile className="w-4 h-4" />
                </button>
                <button
                  type="submit"
                  disabled={submitting || !text.trim()}
                  aria-label="Gửi bình luận"
                  className="w-8 h-8 rounded-full bg-[#176451] text-white disabled:opacity-35 flex items-center justify-center cursor-pointer transition"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* Comment Edit History Modal */}
      <Modal open={historyOpen} onClose={() => setHistoryOpen(false)} title="Lịch sử chỉnh sửa bình luận">
        {historyLoading ? (
          <LoadingIndicator />
        ) : !historyData ? (
          <div className="text-center py-6 text-[14px] vtop-muted">Không có lịch sử chỉnh sửa.</div>
        ) : (
          <div className="space-y-3 max-h-[55vh] overflow-y-auto">
            <div className="p-3 rounded-2xl bg-[#EAF3E9] dark:bg-[#173026] border border-[#176451]/25">
              <div className="text-[11.5px] font-extrabold text-[#176451] dark:text-[#8FE3C4] mb-1">
                Phiên bản hiện tại · {formatRelativeTime(historyData.updatedAt)}
              </div>
              <div className="text-[14.5px] break-words">{historyData.currentContent}</div>
            </div>

            {historyData.edits.map((ed, idx) => (
              <div key={ed.id} className="p-3 rounded-2xl vtop-surface-2 border vtop-border">
                <div className="text-[11.5px] font-semibold vtop-muted mb-1">
                  {idx === historyData.edits.length - 1 ? 'Bản gốc' : `Bản trước đó`} · {formatRelativeTime(ed.editedAt)}
                </div>
                <div className="text-[14px] break-words">{ed.content}</div>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
