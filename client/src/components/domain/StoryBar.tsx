import React, { useEffect, useState } from 'react';
import { Eye, Plus, Send, X } from 'lucide-react';
import type { StoryItem } from '@vtop/shared';
import { Avatar, BottomSheet, Button, Input } from '../ui';
import { apiRequest, uploadFiles } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatRelativeTime } from '../../lib/format';

export function StoryBar() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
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
  }, []);

  const openStory = (idx: number) => {
    setActiveIndex(idx);
    const s = stories[idx];
    if (s && user) {
      apiRequest(`/stories/${s.id}/view`, { method: 'POST', body: JSON.stringify({}) }).catch(() => {});
    }
  };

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

  const activeStory = activeIndex !== null ? stories[activeIndex] : null;

  if (!user && stories.length === 0) return null;

  return (
    <>
      <div className="vtop-elevated sm:mt-4 sm:rounded-2xl px-3.5 py-3.5 mb-2">
        <div className="flex gap-2.5 overflow-x-auto no-scrollbar">
          {user && (
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="group relative w-[112px] h-[174px] shrink-0 rounded-2xl border vtop-border vtop-surface-2 overflow-hidden flex flex-col cursor-pointer pressable"
            >
              <div className="h-[66%] w-full bg-gradient-to-br from-[#2F89FF]/25 to-[#F4435E]/20 flex items-center justify-center overflow-hidden">
                <Avatar src={user.avatarUrl} name={user.displayName} size="lg" />
              </div>
              <div className="flex-1 w-full vtop-surface flex flex-col items-center justify-end pb-2.5 relative">
                <span className="absolute -top-4 w-8 h-8 rounded-full bg-[#2F89FF] text-white ring-4 ring-[var(--vtop-surface)] flex items-center justify-center group-hover:scale-110 transition-transform">
                  <Plus className="w-5 h-5" />
                </span>
                <span className="text-[12px] font-bold">Tạo tin</span>
              </div>
            </button>
          )}

          {stories.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              onClick={() => openStory(idx)}
              className="group relative w-[112px] h-[174px] shrink-0 rounded-2xl overflow-hidden bg-black cursor-pointer pressable text-left border vtop-border"
            >
              {s.mediaType === 'video' ? (
                <video src={s.mediaUrl} className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105" muted />
              ) : (
                <img
                  src={s.mediaUrl}
                  alt={s.author.displayName}
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                  loading="lazy"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/25" />
              <div className="absolute top-2.5 left-2.5">
                <div
                  className={`p-[2px] rounded-full ${
                    s.viewedByMe
                      ? 'bg-white/35'
                      : 'bg-gradient-to-tr from-[#2F89FF] via-[#60A5FA] to-[#F4435E]'
                  }`}
                >
                  <Avatar src={s.author.avatarUrl} name={s.author.displayName} size="sm" />
                </div>
              </div>
              <div className="absolute bottom-2.5 left-2.5 right-2.5 text-[12px] font-bold text-white truncate">
                {s.author.displayName}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Story Fullscreen Viewer with Auto-Progress Bars */}
      {activeStory && (
        <div className="fixed inset-0 z-[80] bg-black flex flex-col items-center justify-center">
          <div className="w-full max-w-[600px] h-full flex flex-col relative">
            {/* Segmented Story Progress Bar */}
            <div className="flex gap-1.5 px-3 pt-2.5 z-20">
              {stories.map((st, idx) => (
                <div key={st.id} className="h-[3px] flex-1 rounded-full bg-white/25 overflow-hidden">
                  <div
                    key={`${st.id}-${activeIndex}`}
                    className={`h-full bg-white rounded-full ${
                      idx < activeIndex! ? 'w-full' : idx === activeIndex! ? 'w-full animate-story-progress' : 'w-0'
                    }`}
                  />
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between px-3 py-3 bg-gradient-to-b from-black/80 to-transparent z-10">
              <div className="flex items-center gap-2.5 text-white">
                <Avatar src={activeStory.author.avatarUrl} name={activeStory.author.displayName} size="sm" />
                <div>
                  <div className="text-[15px] font-bold">{activeStory.author.displayName}</div>
                  <div className="text-[12px] text-white/75">{formatRelativeTime(activeStory.createdAt)}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveIndex(null)}
                aria-label="Đóng Story"
                className="touch-target text-white cursor-pointer"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div
              className="flex-1 flex items-center justify-center relative overflow-hidden"
              onClick={() => {
                if (activeIndex! + 1 < stories.length) openStory(activeIndex! + 1);
                else setActiveIndex(null);
              }}
            >
              {activeStory.mediaType === 'video' ? (
                <video src={activeStory.mediaUrl} autoPlay playsInline className="w-full h-full object-contain" />
              ) : (
                <img src={activeStory.mediaUrl} alt="" className="w-full h-full object-contain" />
              )}
              {activeStory.textOverlay && (
                <div className="absolute px-4 py-2 rounded-xl bg-black/60 text-white text-[20px] font-bold text-center">
                  {activeStory.textOverlay}
                </div>
              )}
            </div>

            <div className="p-3 bg-gradient-to-t from-black/90 to-transparent text-white space-y-2">
              {activeStory.caption && <p className="text-[15px]">{activeStory.caption}</p>}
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
                      className="text-[20px] cursor-pointer"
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
                    className="flex-1 min-h-[44px] px-4 rounded-full bg-white/15 text-white placeholder:text-white/60 outline-none text-[15px]"
                  />
                  <button type="submit" className="touch-target rounded-full bg-[#1877F2] text-white cursor-pointer">
                    <Send className="w-5 h-5" />
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create Story Sheet */}
      <BottomSheet open={showCreate} onClose={() => setShowCreate(false)} title="Tạo Story 24 giờ">
        <div className="space-y-3">
          <label className="block w-full p-4 rounded-xl border-2 border-dashed vtop-border text-center cursor-pointer">
            <span className="text-[15px] font-semibold text-[#1877F2]">
              {uploading ? 'Đang tải tệp...' : mediaUrl ? 'Đổi ảnh / video khác' : 'Chọn ảnh hoặc video từ thiết bị'}
            </span>
            <input type="file" accept="image/*,video/*" className="hidden" onChange={handleUpload} />
          </label>
          {mediaUrl && (
            <div className="rounded-xl overflow-hidden max-h-[240px] bg-black flex justify-center">
              {mediaType === 'video' ? (
                <video src={mediaUrl} controls className="max-h-[240px]" />
              ) : (
                <img src={mediaUrl} alt="" className="max-h-[240px] object-contain" />
              )}
            </div>
          )}
          <Input label="Chữ hiển thị trên Story" placeholder="Ví dụ: Chào buổi sáng!" value={textOverlay} onChange={(e) => setTextOverlay(e.target.value)} />
          <Input label="Chú thích" placeholder="Viết chú thích..." value={caption} onChange={(e) => setCaption(e.target.value)} />
          <Button fullWidth onClick={handleCreate} disabled={!mediaUrl || uploading}>
            Đăng Story
          </Button>
        </div>
      </BottomSheet>
    </>
  );
}
