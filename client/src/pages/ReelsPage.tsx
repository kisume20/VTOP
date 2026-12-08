import React, { useEffect, useState } from 'react';
import { Bookmark, Heart, MessageCircle, Plus, Share2, Volume2, VolumeX } from 'lucide-react';
import type { ReelItem } from '@vtop/shared';
import { AppShell } from '../components/layout/AppShell';
import { Avatar, BottomSheet, Button, EmptyState, Input, LoadingIndicator, TextArea } from '../components/ui';
import { apiRequest, uploadFiles } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatCompactNumber } from '../lib/format';

export function ReelsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [reels, setReels] = useState<ReelItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [muted, setMuted] = useState(true);
  const [showUpload, setShowUpload] = useState(false);
  const [videoUrl, setVideoUrl] = useState('');
  const [description, setDescription] = useState('');
  const [musicTitle, setMusicTitle] = useState('');
  const [uploading, setUploading] = useState(false);

  const [commentReelId, setCommentReelId] = useState<string | null>(null);
  const [comments, setComments] = useState<Array<{ id: string; content: string; author: { displayName: string } }>>([]);
  const [commentText, setCommentText] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ reels: ReelItem[] }>('/reels', { skipDedup: true });
      setReels(res.reels);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleVideoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.length) return;
    setUploading(true);
    try {
      const files = await uploadFiles(e.target.files);
      if (files[0]) setVideoUrl(files[0].url);
    } catch (err: any) {
      showToast(err.message || 'Tải video thất bại', 'error');
    } finally {
      setUploading(false);
    }
  };

  const createReel = async () => {
    if (!videoUrl) {
      showToast('Vui lòng tải lên tệp video MP4/WebM', 'error');
      return;
    }
    const res = await apiRequest<{ reel: ReelItem }>('/reels', {
      method: 'POST',
      body: JSON.stringify({ videoUrl, description, musicTitle: musicTitle || null }),
    });
    setReels((prev) => [res.reel, ...prev]);
    setShowUpload(false);
    setVideoUrl('');
    setDescription('');
    setMusicTitle('');
    showToast('Đã đăng Reel thành công!', 'success');
  };

  const toggleLike = async (reelId: string) => {
    const res = await apiRequest<{ isLiked: boolean; likesCount: number }>(`/reels/${reelId}/like`, { method: 'POST' });
    setReels((prev) => prev.map((r) => (r.id === reelId ? { ...r, isLiked: res.isLiked, likesCount: res.likesCount } : r)));
  };

  const toggleSave = async (reelId: string) => {
    const res = await apiRequest<{ isSaved: boolean }>(`/reels/${reelId}/save`, { method: 'POST' });
    setReels((prev) => prev.map((r) => (r.id === reelId ? { ...r, isSaved: res.isSaved } : r)));
    showToast(res.isSaved ? 'Đã lưu video' : 'Đã bỏ lưu');
  };

  const openComments = async (reelId: string) => {
    setCommentReelId(reelId);
    const res = await apiRequest<{ comments: any[] }>(`/reels/${reelId}/comments`, { skipDedup: true });
    setComments(res.comments);
  };

  return (
    <AppShell>
      <div className="vtop-surface border-b vtop-border px-4 py-3 flex items-center justify-between">
        <h1 className="text-[22px] font-bold">Reels</h1>
        {user && (
          <Button size="sm" onClick={() => setShowUpload(true)}>
            <Plus className="w-4 h-4" /> Đăng Reel
          </Button>
        )}
      </div>

      {loading ? (
        <LoadingIndicator />
      ) : reels.length === 0 ? (
        <div className="p-4">
          <EmptyState
            title="Chưa có video Reels nào"
            description="Hãy là nhà sáng tạo đầu tiên tải lên video ngắn dọc trên VTOP!"
            action={user && <Button onClick={() => setShowUpload(true)}>Tải lên Reel ngay</Button>}
          />
        </div>
      ) : (
        <div className="snap-y snap-mandatory overflow-y-auto">
          {reels.map((reel) => (
            <div key={reel.id} className="relative w-full h-[calc(100dvh-176px)] min-h-[460px] bg-black snap-start overflow-hidden border-b border-white/10">
              <video
                src={reel.videoUrl}
                poster={reel.thumbnailUrl || undefined}
                controls={false}
                autoPlay
                loop
                muted={muted}
                playsInline
                onPlay={() => apiRequest(`/reels/${reel.id}/view`, { method: 'POST' }).catch(() => {})}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/20 pointer-events-none" />

              {/* Mute toggle */}
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                aria-label={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
                className="absolute top-3 right-3 touch-target rounded-full bg-black/50 text-white cursor-pointer"
              >
                {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
              </button>

              {/* Right interaction bar */}
              <div className="absolute right-3 bottom-16 flex flex-col items-center gap-4 text-white">
                <button type="button" onClick={() => toggleLike(reel.id)} className="flex flex-col items-center cursor-pointer">
                  <span className="touch-target rounded-full bg-black/45">
                    <Heart className={`w-6 h-6 ${reel.isLiked ? 'fill-[#E41E3F] text-[#E41E3F]' : ''}`} />
                  </span>
                  <span className="text-[12px] font-bold">{formatCompactNumber(reel.likesCount)}</span>
                </button>

                <button type="button" onClick={() => openComments(reel.id)} className="flex flex-col items-center cursor-pointer">
                  <span className="touch-target rounded-full bg-black/45">
                    <MessageCircle className="w-6 h-6" />
                  </span>
                  <span className="text-[12px] font-bold">{formatCompactNumber(reel.commentsCount)}</span>
                </button>

                <button type="button" onClick={() => toggleSave(reel.id)} className="flex flex-col items-center cursor-pointer">
                  <span className="touch-target rounded-full bg-black/45">
                    <Bookmark className={`w-6 h-6 ${reel.isSaved ? 'fill-[#F7B125] text-[#F7B125]' : ''}`} />
                  </span>
                  <span className="text-[12px] font-bold">Lưu</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(window.location.href);
                    showToast('Đã sao chép liên kết Reel');
                  }}
                  className="flex flex-col items-center cursor-pointer"
                >
                  <span className="touch-target rounded-full bg-black/45">
                    <Share2 className="w-6 h-6" />
                  </span>
                  <span className="text-[12px] font-bold">Chia sẻ</span>
                </button>
              </div>

              {/* Bottom caption & creator */}
              <div className="absolute left-3 right-16 bottom-4 text-white space-y-1.5">
                <div className="flex items-center gap-2">
                  <Avatar src={reel.author.avatarUrl} name={reel.author.displayName} size="sm" verified={reel.author.verified} />
                  <span className="text-[15px] font-bold">{reel.author.displayName}</span>
                </div>
                {reel.description && <p className="text-[14px] line-clamp-2">{reel.description}</p>}
                {reel.musicTitle && <div className="text-[13px] text-white/80">🎵 {reel.musicTitle}</div>}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Upload Reel BottomSheet */}
      <BottomSheet open={showUpload} onClose={() => setShowUpload(false)} title="Đăng video ngắn (Reels)">
        <div className="space-y-3">
          <label className="block w-full p-4 rounded-xl border-2 border-dashed vtop-border text-center cursor-pointer">
            <span className="text-[15px] font-semibold text-[#1877F2]">
              {uploading ? 'Đang tải video...' : videoUrl ? 'Đã tải video (chọn tệp khác)' : 'Chọn video MP4 / WebM'}
            </span>
            <input type="file" accept="video/mp4,video/webm" className="hidden" onChange={handleVideoUpload} />
          </label>
          {videoUrl && <video src={videoUrl} controls className="w-full max-h-48 rounded-xl bg-black" />}
          <TextArea label="Mô tả & Hashtag" rows={3} placeholder="Mô tả video... #VTOP #Reels" value={description} onChange={(e) => setDescription(e.target.value)} />
          <Input label="Âm thanh / Nhạc nền" placeholder="Nhạc gốc" value={musicTitle} onChange={(e) => setMusicTitle(e.target.value)} />
          <Button fullWidth onClick={createReel} disabled={!videoUrl || uploading}>
            Đăng Reels
          </Button>
        </div>
      </BottomSheet>

      {/* Reel Comments Sheet */}
      <BottomSheet open={Boolean(commentReelId)} onClose={() => setCommentReelId(null)} title="Bình luận Reels">
        <div className="space-y-3">
          {comments.length === 0 ? (
            <EmptyState title="Chưa có bình luận" />
          ) : (
            comments.map((c) => (
              <div key={c.id} className="p-2.5 rounded-xl vtop-surface-2">
                <div className="text-[14px] font-bold">{c.author.displayName}</div>
                <div className="text-[15px]">{c.content}</div>
              </div>
            ))
          )}
          {user && commentReelId && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!commentText.trim()) return;
                await apiRequest(`/reels/${commentReelId}/comments`, {
                  method: 'POST',
                  body: JSON.stringify({ content: commentText.trim() }),
                });
                setCommentText('');
                openComments(commentReelId);
              }}
              className="flex gap-2 pt-2"
            >
              <input
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Viết bình luận..."
                className="flex-1 min-h-[44px] px-4 rounded-full vtop-surface-2 outline-none text-[15px]"
              />
              <Button type="submit">Gửi</Button>
            </form>
          )}
        </div>
      </BottomSheet>
    </AppShell>
  );
}
