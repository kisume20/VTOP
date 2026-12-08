import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye, Pause, Play, Plus, Send, X } from 'lucide-react';
import type { StoryItem } from '@vtop/shared';
import { Avatar, Button, Input } from '../ui';
import { apiRequest, uploadFiles } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { useToast } from '../../context/ToastContext';
import { formatRelativeTime } from '../../lib/format';

interface AuthorStoryGroup {
  authorId: string;
  author: StoryItem['author'];
  stories: StoryItem[];
  hasUnviewed: boolean;
}

export function StoryBar() {
  const { user } = useAuth();
  const { socket } = useSocket();
  const { showToast } = useToast();
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [activeGroupIdx, setActiveGroupIdx] = useState<number | null>(null);
  const [activeStoryIdx, setActiveStoryIdx] = useState<number>(0);
  const [paused, setPaused] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaType, setMediaType] = useState<'image' | 'video'>('image');
  const [caption, setCaption] = useState('');
  const [textOverlay, setTextOverlay] = useState('');
  const [uploading, setUploading] = useState(false);

  const load = async () => {
    try {
      const res = await apiRequest<{ stories: StoryItem[] }>('/stories', { skipDedup: true });
      setStories(res.stories);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    load();
    const onRefresh = () => load();
    window.addEventListener('vtop:refresh-feed', onRefresh);
    return () => window.removeEventListener('vtop:refresh-feed', onRefresh);
  }, []);

  useEffect(() => {
    if (!socket) return;
    const onStoriesUpdated = () => load();
    socket.on('stories:updated', onStoriesUpdated);
    return () => {
      socket.off('stories:updated', onStoriesUpdated);
    };
  }, [socket]);

  // Group stories by author (Facebook / Instagram style: 1 bubble per user, stories ordered oldest -> newest)
  const storyGroups = useMemo<AuthorStoryGroup[]>(() => {
    const map = new Map<string, AuthorStoryGroup>();
    for (const s of stories) {
      let g = map.get(s.author.id);
      if (!g) {
        g = {
          authorId: s.author.id,
          author: s.author,
          stories: [],
          hasUnviewed: false,
        };
        map.set(s.author.id, g);
      }
      g.stories.push(s);
      if (!s.viewedByMe) g.hasUnviewed = true;
    }
    const groups = Array.from(map.values()).map((g) => ({
      ...g,
      stories: [...g.stories].reverse(),
    }));
    // Put current user's story group first if they have stories
    if (user) {
      groups.sort((a, b) => (a.authorId === user.id ? -1 : b.authorId === user.id ? 1 : 0));
    }
    return groups;
  }, [stories, user]);

  const markViewed = useCallback(
    (story: StoryItem | undefined) => {
      if (!story || !user) return;
      apiRequest(`/stories/${story.id}/view`, { method: 'POST', body: JSON.stringify({}) }).catch(() => {});
      setStories((prev) => prev.map((s) => (s.id === story.id ? { ...s, viewedByMe: true } : s)));
    },
    [user],
  );

  const openGroup = (groupIdx: number) => {
    const group = storyGroups[groupIdx];
    if (!group || group.stories.length === 0) return;
    // Start at first unviewed story of this author, or 0 if all viewed
    const firstUnviewed = group.stories.findIndex((s) => !s.viewedByMe);
    const startIdx = firstUnviewed >= 0 ? firstUnviewed : 0;
    setActiveGroupIdx(groupIdx);
    setActiveStoryIdx(startIdx);
    setPaused(false);
    markViewed(group.stories[startIdx]);
  };

  const closeViewer = useCallback(() => {
    setActiveGroupIdx(null);
    setActiveStoryIdx(0);
    setPaused(false);
  }, []);

  const goNext = useCallback(() => {
    if (activeGroupIdx === null) return;
    const group = storyGroups[activeGroupIdx];
    if (!group) {
      closeViewer();
      return;
    }
    if (activeStoryIdx + 1 < group.stories.length) {
      const nextIdx = activeStoryIdx + 1;
      setActiveStoryIdx(nextIdx);
      markViewed(group.stories[nextIdx]);
    } else if (activeGroupIdx + 1 < storyGroups.length) {
      const nextGroupIdx = activeGroupIdx + 1;
      setActiveGroupIdx(nextGroupIdx);
      setActiveStoryIdx(0);
      markViewed(storyGroups[nextGroupIdx]?.stories[0]);
    } else {
      closeViewer();
    }
  }, [activeGroupIdx, activeStoryIdx, storyGroups, markViewed, closeViewer]);

  const goPrev = useCallback(() => {
    if (activeGroupIdx === null) return;
    if (activeStoryIdx > 0) {
      const prevIdx = activeStoryIdx - 1;
      setActiveStoryIdx(prevIdx);
      markViewed(storyGroups[activeGroupIdx]?.stories[prevIdx]);
    } else if (activeGroupIdx > 0) {
      const prevGroupIdx = activeGroupIdx - 1;
      const prevGroup = storyGroups[prevGroupIdx];
      const lastIdx = Math.max(0, (prevGroup?.stories.length || 1) - 1);
      setActiveGroupIdx(prevGroupIdx);
      setActiveStoryIdx(lastIdx);
      markViewed(prevGroup?.stories[lastIdx]);
    }
  }, [activeGroupIdx, activeStoryIdx, storyGroups, markViewed]);

  const activeGroup = activeGroupIdx !== null ? storyGroups[activeGroupIdx] || null : null;
  const activeStory = activeGroup ? activeGroup.stories[activeStoryIdx] || null : null;
  const canGoPrev = activeGroupIdx !== null && (activeStoryIdx > 0 || activeGroupIdx > 0);
  const canGoNext =
    activeGroupIdx !== null &&
    activeGroup !== null &&
    (activeStoryIdx + 1 < activeGroup.stories.length || activeGroupIdx + 1 < storyGroups.length);

  // Keyboard navigation: Left / Right / Space / Escape
  useEffect(() => {
    if (!activeStory) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') {
        if (e.key === 'Escape') closeViewer();
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      } else if (e.key === ' ') {
        e.preventDefault();
        setPaused((p) => !p);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeViewer();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeStory, goNext, goPrev, closeViewer]);

  // Auto-advance image stories after 6s (unless paused or typing reply)
  useEffect(() => {
    if (!activeStory || paused || replyText.trim().length > 0 || activeStory.mediaType === 'video') return;
    const timer = setTimeout(() => {
      goNext();
    }, 6000);
    return () => clearTimeout(timer);
  }, [activeStory?.id, paused, replyText, goNext]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.length) return;
    setUploading(true);
    try {
      const files = await uploadFiles(e.target.files);
      if (files[0]) {
        setMediaUrl(files[0].url);
        setMediaType(files[0].type === 'video' ? 'video' : 'image');
      }
    } catch (err: any) {
      showToast(err.message || 'Tải lên thất bại', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleCreate = async () => {
    if (!mediaUrl) {
      showToast('Vui lòng chọn ảnh hoặc video', 'error');
      return;
    }
    try {
      await apiRequest('/stories', {
        method: 'POST',
        body: JSON.stringify({ mediaUrl, mediaType, caption, textOverlay }),
      });
      setShowCreate(false);
      setMediaUrl('');
      setCaption('');
      setTextOverlay('');
      await load();
      showToast('Đã đăng Story 24 giờ!', 'success');
    } catch (err: any) {
      showToast(err.message || 'Không thể đăng Story', 'error');
    }
  };

  if (!user && storyGroups.length === 0) return null;

  return (
    <>
      <div className="vtop-elevated rounded-[24px] px-4 py-3.5 mx-3 sm:mx-0">
        <div className="flex gap-4 overflow-x-auto no-scrollbar">
          {user && (
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="flex flex-col items-center gap-1.5 shrink-0 cursor-pointer pressable w-[74px]"
            >
              <div className="w-[68px] h-[68px] rounded-full p-[3px] bg-[#DCE2DC] dark:bg-white/15">
                <div className="w-full h-full rounded-full vtop-surface border-2 border-[var(--vtop-surface)] flex items-center justify-center text-[#176451] dark:text-[#8FE3C4]">
                  <Plus className="w-6 h-6" strokeWidth={2.5} />
                </div>
              </div>
              <span className="text-[12px] font-semibold vtop-muted truncate w-full text-center">Tin của bạn</span>
            </button>
          )}

          {storyGroups.map((group, gIdx) => {
            const cover = group.stories[group.stories.length - 1];
            return (
              <button
                key={group.authorId}
                type="button"
                onClick={() => openGroup(gIdx)}
                className="flex flex-col items-center gap-1.5 shrink-0 cursor-pointer pressable w-[74px] relative"
              >
                <div
                  className="w-[68px] h-[68px] rounded-full p-[3px] relative"
                  style={{
                    background: group.hasUnviewed
                      ? 'linear-gradient(135deg, #D5DF81, #176451)'
                      : '#D2D6D1',
                  }}
                >
                  <div className="w-full h-full rounded-full overflow-hidden border-2 border-white dark:border-[#171E1B] bg-[#EAF3E9]">
                    {cover.mediaType === 'video' ? (
                      <video src={cover.mediaUrl} className="w-full h-full object-cover" muted />
                    ) : (
                      <img src={cover.mediaUrl} alt={group.author.displayName} className="w-full h-full object-cover" loading="lazy" />
                    )}
                  </div>
                  {group.stories.length > 1 && (
                    <span className="absolute -bottom-0.5 -right-0.5 min-w-[20px] h-[20px] px-1 rounded-full bg-[#176451] text-white text-[10px] font-extrabold border-2 border-white dark:border-[#171E1B] flex items-center justify-center">
                      {group.stories.length}
                    </span>
                  )}
                </div>
                <span className="text-[12px] font-semibold truncate w-full text-center">
                  {group.author.displayName.split(' ')[0]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Story Fullscreen Viewer — Grouped by Author with Prev/Next/Pause/Keyboard */}
      {activeGroup && activeStory && (
        <div className="fixed inset-0 z-[80] bg-black/95 backdrop-blur-md flex items-center justify-center">
          {/* Desktop Previous Story Button */}
          <button
            type="button"
            onClick={goPrev}
            disabled={!canGoPrev}
            aria-label="Tin trước"
            className="hidden sm:flex absolute left-4 md:left-8 z-30 w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white items-center justify-center cursor-pointer transition disabled:opacity-25 disabled:cursor-not-allowed"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>

          <div className="w-full max-w-[460px] h-full sm:h-[92vh] sm:rounded-[26px] bg-black overflow-hidden flex flex-col relative shadow-2xl border border-white/10">
            {/* Segmented Progress Bar for CURRENT AUTHOR ONLY */}
            <div className="flex gap-1.5 px-3 pt-3 z-20">
              {activeGroup.stories.map((st, idx) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    setActiveStoryIdx(idx);
                    markViewed(st);
                  }}
                  aria-label={`Tin ${idx + 1}`}
                  className="h-[3.5px] flex-1 rounded-full bg-white/25 overflow-hidden cursor-pointer"
                >
                  <div
                    key={`${st.id}-${activeStoryIdx}-${paused ? 'p' : 'r'}`}
                    className={`h-full bg-white rounded-full ${
                      idx < activeStoryIdx
                        ? 'w-full'
                        : idx === activeStoryIdx
                          ? paused
                            ? 'w-1/2'
                            : 'w-full animate-story-progress'
                          : 'w-0'
                    }`}
                  />
                </button>
              ))}
            </div>

            {/* Header */}
            <div className="flex items-center justify-between px-3 py-3 bg-gradient-to-b from-black/80 to-transparent z-20">
              <div className="flex items-center gap-2.5 text-white min-w-0">
                <Avatar src={activeStory.author.avatarUrl} name={activeStory.author.displayName} size="sm" />
                <div className="min-w-0">
                  <div className="text-[14.5px] font-bold truncate flex items-center gap-1.5">
                    <span>{activeStory.author.displayName}</span>
                    <span className="text-[11px] font-semibold text-white/65">
                      {activeStoryIdx + 1}/{activeGroup.stories.length}
                    </span>
                  </div>
                  <div className="text-[12px] text-white/75">{formatRelativeTime(activeStory.createdAt)}</div>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPaused((p) => !p)}
                  aria-label={paused ? 'Tiếp tục' : 'Tạm dừng'}
                  className="w-9 h-9 rounded-full hover:bg-white/15 text-white flex items-center justify-center cursor-pointer"
                >
                  {paused ? <Play className="w-5 h-5" /> : <Pause className="w-5 h-5" />}
                </button>
                <button
                  type="button"
                  onClick={closeViewer}
                  aria-label="Đóng Story"
                  className="w-9 h-9 rounded-full hover:bg-white/15 text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>
            </div>

            {/* Story Media with Left (Prev) & Right (Next) Tap Zones */}
            <div className="flex-1 flex items-center justify-center relative overflow-hidden select-none">
              {activeStory.mediaType === 'video' ? (
                <video
                  key={activeStory.id}
                  src={activeStory.mediaUrl}
                  autoPlay={!paused}
                  playsInline
                  onEnded={goNext}
                  className="w-full h-full object-contain"
                />
              ) : (
                <img src={activeStory.mediaUrl} alt="" className="w-full h-full object-contain" />
              )}

              {activeStory.textOverlay && (
                <div className="pointer-events-none absolute px-4 py-2 rounded-xl bg-black/60 text-white text-[20px] font-bold text-center">
                  {activeStory.textOverlay}
                </div>
              )}

              {/* Left 35% Tap Zone -> Previous Story */}
              <button
                type="button"
                aria-label="Xem tin trước"
                onClick={goPrev}
                className="absolute inset-y-0 left-0 w-[35%] z-10 cursor-pointer flex items-center justify-start pl-2 group"
              >
                {canGoPrev && (
                  <span className="sm:hidden w-8 h-8 rounded-full bg-black/40 text-white flex items-center justify-center opacity-70 group-active:opacity-100">
                    <ChevronLeft className="w-5 h-5" />
                  </span>
                )}
              </button>

              {/* Right 65% Tap Zone -> Next Story */}
              <button
                type="button"
                aria-label="Xem tin tiếp theo"
                onClick={goNext}
                className="absolute inset-y-0 right-0 w-[65%] z-10 cursor-pointer flex items-center justify-end pr-2 group"
              >
                {canGoNext && (
                  <span className="sm:hidden w-8 h-8 rounded-full bg-black/40 text-white flex items-center justify-center opacity-70 group-active:opacity-100">
                    <ChevronRight className="w-5 h-5" />
                  </span>
                )}
              </button>
            </div>

            {/* Bottom Caption, Reactions & Reply */}
            <div className="p-3 bg-gradient-to-t from-black/90 to-transparent text-white space-y-2 z-20">
              {activeStory.caption && <p className="text-[14.5px]">{activeStory.caption}</p>}
              <div className="flex items-center justify-between text-[13px] text-white/80">
                <span className="inline-flex items-center gap-1">
                  <Eye className="w-4 h-4" /> {activeStory.viewsCount} lượt xem
                </span>
                <div className="flex items-center gap-2">
                  {['❤️', '😆', '😮', '👏'].map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={async () => {
                        await apiRequest(`/stories/${activeStory.id}/view`, {
                          method: 'POST',
                          body: JSON.stringify({ reaction: em }),
                        });
                        showToast(`Đã thả ${em} vào Story`);
                      }}
                      className="text-[20px] hover:scale-125 transition-transform cursor-pointer"
                    >
                      {em}
                    </button>
                  ))}
                </div>
              </div>
              {user && user.id !== activeStory.author.id && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!replyText.trim()) return;
                    await apiRequest(`/stories/${activeStory.id}/reply`, {
                      method: 'POST',
                      body: JSON.stringify({ message: replyText.trim() }),
                    });
                    setReplyText('');
                    showToast('Đã gửi phản hồi Story', 'success');
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Gửi tin nhắn trả lời..."
                    className="flex-1 min-h-[42px] px-4 rounded-full bg-white/15 text-white placeholder:text-white/60 outline-none text-[14.5px]"
                  />
                  <button type="submit" className="w-10 h-10 rounded-full bg-[#176451] text-white flex items-center justify-center cursor-pointer">
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              )}
            </div>
          </div>

          {/* Desktop Next Story Button */}
          <button
            type="button"
            onClick={goNext}
            aria-label="Tin tiếp theo"
            className="hidden sm:flex absolute right-4 md:right-8 z-30 w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white items-center justify-center cursor-pointer transition"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        </div>
      )}

      {/* Facebook / Instagram Style 2-Column Story Creator Studio */}
      {showCreate && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowCreate(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Tạo Tin 24 giờ"
            className="w-full max-w-[780px] vtop-surface rounded-[28px] border vtop-border shadow-[0_28px_80px_rgba(0,0,0,0.45)] overflow-hidden animate-vtop-pop my-auto"
          >
            <div className="px-5 py-3.5 border-b vtop-border flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#176451] to-[#68BD80] text-white flex items-center justify-center font-black text-[15px]">
                  +
                </span>
                <div>
                  <h2 className="text-[17px] font-extrabold leading-tight">Tạo Tin 24 giờ</h2>
                  <p className="text-[12px] vtop-muted">Chia sẻ khoảnh khắc nổi bật hiển thị trên đầu bảng tin</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                aria-label="Đóng"
                className="w-9 h-9 rounded-full vtop-surface-2 hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-[0.95fr_1.05fr]">
              {/* Left: Live 9:16 Phone Story Preview */}
              <div className="bg-[#0E1714] p-5 flex items-center justify-center">
                <div className="relative w-[220px] sm:w-[240px] aspect-[9/16] rounded-[24px] overflow-hidden bg-[radial-gradient(circle_at_top,_#1D4D3E_0%,_#0D1613_80%)] border border-white/15 shadow-2xl flex flex-col justify-between">
                  {mediaUrl ? (
                    mediaType === 'video' ? (
                      <video src={mediaUrl} autoPlay muted loop playsInline className="absolute inset-0 w-full h-full object-cover" />
                    ) : (
                      <img src={mediaUrl} alt="" className="absolute inset-0 w-full h-full object-cover" />
                    )
                  ) : (
                    <label className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center text-white/85 cursor-pointer hover:bg-white/5 transition">
                      <span className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center mb-3">
                        <Plus className="w-6 h-6 text-[#D9E878]" />
                      </span>
                      <span className="text-[13.5px] font-bold">
                        {uploading ? 'Đang tải tệp...' : 'Chọn ảnh hoặc video'}
                      </span>
                      <span className="text-[11px] text-white/60 mt-1">Tỉ lệ dọc 9:16 đẹp nhất</span>
                      <input type="file" accept="image/*,video/*" className="hidden" onChange={handleUpload} />
                    </label>
                  )}

                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/50 via-transparent to-black/65" />

                  {/* Mock Story Header */}
                  <div className="relative z-10 p-3 flex items-center gap-2 text-white">
                    <Avatar src={user?.avatarUrl} name={user?.displayName || 'Bạn'} size="xs" />
                    <div className="min-w-0">
                      <div className="text-[12px] font-bold truncate">{user?.displayName || 'Bạn'}</div>
                      <div className="text-[10px] text-white/70">Vừa xong</div>
                    </div>
                  </div>

                  {/* Live Text Overlay Preview */}
                  {textOverlay.trim() && (
                    <div className="relative z-10 mx-3 px-3 py-1.5 rounded-xl bg-black/60 backdrop-blur-sm text-white text-[14px] font-extrabold text-center shadow-lg">
                      {textOverlay}
                    </div>
                  )}

                  {/* Live Caption Preview */}
                  <div className="relative z-10 p-3 text-white text-[11.5px] line-clamp-2 min-h-[36px]">
                    {caption.trim() || ''}
                  </div>
                </div>
              </div>

              {/* Right: Studio Controls */}
              <div className="p-5 flex flex-col justify-between gap-4">
                <div className="space-y-3.5">
                  <label className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl vtop-surface-2 border border-dashed vtop-border hover:border-[#176451] cursor-pointer transition">
                    <div>
                      <div className="text-[14px] font-bold text-[#176451] dark:text-[#8FE3C4]">
                        {uploading ? 'Đang tải tệp lên...' : mediaUrl ? '✅ Đổi ảnh / video khác' : '📸 Tải ảnh hoặc video từ thiết bị'}
                      </div>
                      <div className="text-[11.5px] vtop-muted">Hỗ trợ JPG, PNG, WebP, MP4, WebM</div>
                    </div>
                    <input type="file" accept="image/*,video/*" className="hidden" onChange={handleUpload} />
                  </label>

                  <div className="space-y-2">
                    <Input
                      label="Chữ nổi trên Tin (hiển thị giữa màn hình)"
                      placeholder="VD: Cuối tuần chill hết nấc ✨"
                      value={textOverlay}
                      onChange={(e) => setTextOverlay(e.target.value)}
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {['🔥 Hot', '✨ Chill', '🎉 Cuối tuần', '☕ Cafe', '🎵 Mood'].map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setTextOverlay((prev) => `${prev.trim()} ${st}`.trim())}
                          className="px-2.5 py-1 rounded-full text-[11.5px] font-bold bg-[#EAF3E9] dark:bg-[#173026] text-[#176451] dark:text-[#8FE3C4] cursor-pointer hover:brightness-95 transition"
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>

                  <Input
                    label="Chú thích (hiển thị phía dưới)"
                    placeholder="Viết vài dòng chia sẻ cùng bạn bè..."
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                  />
                </div>

                <Button fullWidth size="lg" onClick={handleCreate} disabled={uploading}>
                  Chia sẻ lên Tin 24h
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
