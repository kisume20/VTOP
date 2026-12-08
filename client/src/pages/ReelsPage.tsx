import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bookmark, Crown, Eye, EyeOff, Heart, MessageCircle, Plus, Share2, Trophy, Volume2, VolumeX } from 'lucide-react';
import type { LiveRoomItem, ReelItem } from '@vtop/shared';
import { AppShell } from '../components/layout/AppShell';
import { Avatar, BottomSheet, Button, EmptyState, Input, LoadingIndicator, Modal, TextArea } from '../components/ui';
import { CrownBadge, CrownForgeModal } from '../components/domain/CrownBadge';
import { apiRequest, uploadFiles } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import { formatCompactNumber } from '../lib/format';

interface CrownState {
  level: number;
  enabled: boolean;
  lastFreeAt: number;
  demoDiamonds: number;
}

const CROWN_STORAGE_KEY = 'vtop_crown_forge_v1';

function loadCrownState(): CrownState {
  try {
    const raw = localStorage.getItem(CROWN_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return { level: 3, enabled: true, lastFreeAt: 0, demoDiamonds: 12000 };
}

const TOP_IDOLS_THIS_WEEK: Array<[string, number]> = [
  ['Minh Anh Live', 125000],
  ['Quốc Bảo VTOP', 118500],
  ['Kim Anh', 112000],
  ['Tuấn Vũ', 105800],
  ['Lan Anh', 99800],
  ['Nhi Nhi', 94600],
  ['Hoàng Long', 90100],
  ['Bảo Ngọc', 85800],
  ['Gia Huy', 81200],
  ['Mỹ Linh', 77900],
];

const TOP_IDOLS_LAST_WEEK: Array<[string, number]> = [
  ['Kim Anh', 142000],
  ['Minh Anh Live', 136500],
  ['Lan Anh', 129800],
  ['Nhi Nhi', 121000],
  ['Quốc Bảo VTOP', 114500],
  ['Bảo Ngọc', 108200],
  ['Tuấn Vũ', 101900],
  ['Mỹ Linh', 95800],
  ['Gia Huy', 90100],
  ['Hoàng Long', 85600],
];

function getCrownBadgeColor(rank: number): { color: string; bg: string; label: string } {
  if (rank === 1) return { color: '#36D8FF', bg: 'rgba(54,216,255,0.16)', label: 'Vương miện Kim Cương' };
  if (rank === 2) return { color: '#20D88A', bg: 'rgba(32,216,138,0.16)', label: 'Vương miện Xanh Ngọc' };
  if (rank === 3) return { color: '#F5BD38', bg: 'rgba(245,189,56,0.18)', label: 'Vương miện Vàng' };
  return { color: '#FF8FC8', bg: 'rgba(255,143,200,0.16)', label: 'Vương miện Hồng lấp lánh' };
}

export function ReelsPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { socket } = useSocket();
  const { showToast } = useToast();
  const [vtokTab, setVtokTab] = useState<'foryou' | 'following'>('foryou');
  const [reels, setReels] = useState<ReelItem[]>([]);
  const [liveRooms, setLiveRooms] = useState<LiveRoomItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [muted, setMuted] = useState(true);
  const [clearDisplay, setClearDisplay] = useState(false);
  const [showUpload, setShowUpload] = useState(false);
  const [videoUrl, setVideoUrl] = useState('');
  const [description, setDescription] = useState('');
  const [musicTitle, setMusicTitle] = useState('');
  const [uploading, setUploading] = useState(false);

  const [commentReelId, setCommentReelId] = useState<string | null>(null);
  const [comments, setComments] = useState<Array<{ id: string; content: string; author: { displayName: string } }>>([]);
  const [commentText, setCommentText] = useState('');

  // VTOK Modals from VTOP_GUI_BAN: Top 50 Idol Ranking & Crown Enhancement (+0 -> +15)
  const [rankOpen, setRankOpen] = useState(false);
  const [rankPeriod, setRankPeriod] = useState<'current' | 'last'>('current');
  const [crownOpen, setCrownOpen] = useState(false);
  const [crown, setCrown] = useState<CrownState>(loadCrownState);
  const [forgeMessage, setForgeMessage] = useState<string | null>(null);

  const saveCrown = (next: CrownState) => {
    setCrown(next);
    try {
      localStorage.setItem(CROWN_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [rRes, lRes] = await Promise.all([
        apiRequest<{ reels: ReelItem[] }>('/reels', { skipDedup: true }),
        apiRequest<{ rooms: LiveRoomItem[] }>('/live', { skipDedup: true }).catch(() => ({ rooms: [] })),
      ]);
      setReels(rRes.reels);
      setLiveRooms(lRes.rooms);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    load(false);
  }, []);

  useEffect(() => {
    if (!socket) return;
    const onReelsOrLive = () => load(true);
    socket.on('reels:updated', onReelsOrLive);
    socket.on('live:rooms_updated', onReelsOrLive);
    return () => {
      socket.off('reels:updated', onReelsOrLive);
      socket.off('live:rooms_updated', onReelsOrLive);
    };
  }, [socket]);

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
    showToast('Đã đăng video VTOK thành công!', 'success');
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

  // Crown Forge Rules (exact spec from DAC_TA_VTOP.md):
  // Max +15, 1 free / 24h else 1,000 diamonds, 25% base - 1% per level (min 10%), never downgrades on fail
  const canFreeAttempt = Date.now() - crown.lastFreeAt >= 24 * 60 * 60 * 1000;
  const successRate = Math.max(10, 25 - crown.level);

  const attemptCrownEnhance = () => {
    if (crown.level >= 15) {
      setForgeMessage('Vương Miện đã đạt cấp tối đa +15!');
      return;
    }
    if (!canFreeAttempt && crown.demoDiamonds < 1000) {
      setForgeMessage('Bạn cần 1.000 kim cương hoặc chờ lượt miễn phí sau 24 giờ.');
      return;
    }
    const succeeded = Math.random() * 100 < successRate;
    const next: CrownState = {
      ...crown,
      level: succeeded ? crown.level + 1 : crown.level,
      lastFreeAt: canFreeAttempt ? Date.now() : crown.lastFreeAt,
      demoDiamonds: canFreeAttempt ? crown.demoDiamonds : crown.demoDiamonds - 1000,
    };
    saveCrown(next);
    if (succeeded) {
      setForgeMessage(`🎉 Cường hoá thành công! Vương Miện nâng lên ♛ +${next.level}`);
      showToast(`Chúc mừng! Vương Miện đã lên +${next.level}`, 'success');
    } else {
      setForgeMessage(`Chưa thành công (tỷ lệ ${successRate}%). Cấp Vương Miện vẫn giữ nguyên +${next.level}!`);
    }
  };

  const displayedReels =
    vtokTab === 'following' && user ? reels.filter((r) => r.author.id === user.id || r.isLiked) : reels;

  const rankingData = rankPeriod === 'last' ? TOP_IDOLS_LAST_WEEK : TOP_IDOLS_THIS_WEEK;

  return (
    <AppShell>
      {/* VTOK Dark Stage Header (from VTOP_GUI_BAN) */}
      <div className="bg-[#101411] text-white sm:rounded-t-[24px] sm:mt-4 overflow-hidden">
        <div className="px-4 py-3 flex items-center justify-between gap-2 border-b border-white/10 flex-wrap">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setVtokTab('following')}
              className={`text-[14px] pb-1 cursor-pointer transition-colors ${
                vtokTab === 'following'
                  ? 'font-extrabold text-white border-b-2 border-white'
                  : 'text-white/60 hover:text-white font-semibold'
              }`}
            >
              Đang theo dõi
            </button>
            <button
              type="button"
              onClick={() => setVtokTab('foryou')}
              className={`text-[14px] pb-1 cursor-pointer transition-colors ${
                vtokTab === 'foryou'
                  ? 'font-extrabold text-white border-b-2 border-white'
                  : 'text-white/60 hover:text-white font-semibold'
              }`}
            >
              Dành cho bạn
            </button>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setRankOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[#202C25] border border-[#53675C] text-[11.5px] font-extrabold text-white cursor-pointer hover:brightness-110"
            >
              <Trophy className="w-3.5 h-3.5 text-[#F5D77E]" /> BXH Idol
            </button>
            <button
              type="button"
              onClick={() => (user ? setCrownOpen(true) : navigate('/auth'))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[#FFF7E4] border border-[#D8BD7D] text-[11.5px] font-extrabold text-[#8A641C] cursor-pointer hover:brightness-95"
            >
              <Crown className="w-3.5 h-3.5" /> ♛ +{user?.crownLevel ?? crown.level}
            </button>
            {user && (
              <Button size="sm" onClick={() => setShowUpload(true)}>
                <Plus className="w-4 h-4" /> Đăng VTOK
              </Button>
            )}
          </div>
        </div>

        {/* Horizontal LIVE Avatar Strip (from VTOP_GUI_BAN) */}
        <div className="px-4 py-3 flex items-center gap-4 overflow-x-auto no-scrollbar border-b border-white/10">
          <button
            type="button"
            onClick={() => navigate('/live')}
            className="flex flex-col items-center gap-1 shrink-0 cursor-pointer"
          >
            <span className="w-12 h-12 rounded-full bg-[#E5EEE7] text-[#176451] border-2 border-white flex items-center justify-center text-[20px] font-black">
              +
            </span>
            <span className="text-[10.5px] text-white/85 font-semibold">Phát LIVE</span>
          </button>

          {liveRooms.map((room) => (
            <button
              key={room.id}
              type="button"
              onClick={() => navigate(`/live/${room.id}`)}
              className="relative flex flex-col items-center gap-1 shrink-0 cursor-pointer"
            >
              <div className="p-[2px] rounded-full bg-gradient-to-tr from-[#F0445D] to-[#C88B2B]">
                <Avatar src={room.host.avatarUrl} name={room.host.displayName} size="md" />
              </div>
              <span className="absolute top-9 px-1.5 py-[1px] rounded bg-[#F0445D] text-white text-[8.5px] font-black tracking-wider">
                LIVE
              </span>
              <span className="text-[10.5px] text-white/90 font-semibold max-w-[60px] truncate mt-0.5">
                {room.host.displayName.split(' ')[0]}
              </span>
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <LoadingIndicator />
      ) : displayedReels.length === 0 ? (
        <div className="p-4">
          <EmptyState
            title={vtokTab === 'following' ? 'Chưa có video từ người bạn theo dõi' : 'Chưa có video VTOK nào'}
            description="Hãy tải lên video ngắn dọc đầu tiên hoặc chuyển sang tab Dành cho bạn!"
            action={user && <Button onClick={() => setShowUpload(true)}>Tải lên VTOK ngay</Button>}
          />
        </div>
      ) : (
        <div className="snap-y snap-mandatory overflow-y-auto sm:rounded-b-[24px] overflow-hidden">
          {displayedReels.map((reel) => (
            <div
              key={reel.id}
              className="relative w-full h-[calc(100dvh-230px)] min-h-[460px] bg-[#101411] snap-start overflow-hidden border-b border-white/10"
            >
              <video
                src={reel.videoUrl}
                poster={reel.thumbnailUrl || undefined}
                controls={false}
                autoPlay
                loop
                muted={muted}
                playsInline
                className="w-full h-full object-cover"
              />

              <div className="absolute top-4 right-4 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setClearDisplay((v) => !v)}
                  aria-label={clearDisplay ? 'Hiện giao diện' : 'Chế độ Xem Sạch'}
                  title={clearDisplay ? 'Hiện nút & chữ' : 'Chế độ Xem Sạch (ẩn chữ)'}
                  className="w-10 h-10 rounded-full bg-black/50 text-white flex items-center justify-center cursor-pointer"
                >
                  {clearDisplay ? <Eye className="w-5 h-5" /> : <EyeOff className="w-5 h-5" />}
                </button>
                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  aria-label={muted ? 'Bật tiếng' : 'Tắt tiếng'}
                  className="w-10 h-10 rounded-full bg-black/50 text-white flex items-center justify-center cursor-pointer"
                >
                  {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
                </button>
              </div>

              {!clearDisplay && (
              <div className="absolute right-3 bottom-20 flex flex-col items-center gap-4 text-white">
                <button
                  type="button"
                  onClick={() => navigate(`/profile/${reel.author.username}`)}
                  className="cursor-pointer"
                >
                  <Avatar src={reel.author.avatarUrl} name={reel.author.displayName} size="sm" ring />
                </button>
                <button type="button" onClick={() => toggleLike(reel.id)} className="flex flex-col items-center gap-1 cursor-pointer">
                  <span className="w-11 h-11 rounded-full bg-black/45 flex items-center justify-center">
                    <Heart className={`w-6 h-6 ${reel.isLiked ? 'fill-[#F0445D] text-[#F0445D]' : ''}`} />
                  </span>
                  <span className="text-[12px] font-bold">{formatCompactNumber(reel.likesCount)}</span>
                </button>
                <button type="button" onClick={() => openComments(reel.id)} className="flex flex-col items-center gap-1 cursor-pointer">
                  <span className="w-11 h-11 rounded-full bg-black/45 flex items-center justify-center">
                    <MessageCircle className="w-6 h-6" />
                  </span>
                  <span className="text-[12px] font-bold">{formatCompactNumber(reel.commentsCount)}</span>
                </button>
                <button type="button" onClick={() => toggleSave(reel.id)} className="flex flex-col items-center gap-1 cursor-pointer">
                  <span className="w-11 h-11 rounded-full bg-black/45 flex items-center justify-center">
                    <Bookmark className={`w-6 h-6 ${reel.isSaved ? 'fill-[#F5D77E] text-[#F5D77E]' : ''}`} />
                  </span>
                  <span className="text-[12px] font-bold">Lưu</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(window.location.href).catch(() => {});
                    showToast('Đã sao chép liên kết VTOK', 'success');
                  }}
                  className="flex flex-col items-center gap-1 cursor-pointer"
                >
                  <span className="w-11 h-11 rounded-full bg-black/45 flex items-center justify-center">
                    <Share2 className="w-6 h-6" />
                  </span>
                  <span className="text-[12px] font-bold">Chia sẻ</span>
                </button>
              </div>
              )}

              {!clearDisplay && (
              <div className="absolute left-4 right-20 bottom-6 text-white drop-shadow">
                <div className="font-bold text-[15px] flex items-center gap-1.5 flex-wrap">
                  <span>@{reel.author.username}</span>
                  <CrownBadge
                    crownLevel={reel.author.crownLevel}
                    enabled={reel.author.crownEnabled}
                    userLevel={reel.author.userLevel}
                    showLevel
                    compact
                  />
                </div>
                <p className="text-[14px] mt-1 line-clamp-2">{reel.description}</p>
                {reel.musicTitle && <p className="text-[12px] text-white/80 mt-1">♪ {reel.musicTitle}</p>}
              </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* TikTok Studio Style 2-Column Upload VTOK Modal */}
      {showUpload && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowUpload(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="VTOK Studio — Đăng video ngắn"
            className="w-full max-w-[820px] vtop-surface rounded-[28px] border vtop-border shadow-[0_28px_80px_rgba(0,0,0,0.45)] overflow-hidden animate-vtop-pop my-auto"
          >
            <div className="px-5 py-3.5 border-b vtop-border flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl bg-[#176451] text-[#D9E878] flex items-center justify-center font-black text-[15px]">
                  ▶
                </span>
                <div>
                  <h2 className="text-[17px] font-extrabold leading-tight">VTOK Creator Studio</h2>
                  <p className="text-[12px] vtop-muted">Đăng video dọc 9:16 chuẩn TikTok, gắn nhạc & hashtag xu hướng</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowUpload(false)}
                aria-label="Đóng"
                className="w-9 h-9 rounded-full vtop-surface-2 hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-[0.9fr_1.1fr]">
              {/* Left: 9:16 Vertical VTOK Phone Preview */}
              <div className="bg-[#0E1714] p-5 flex items-center justify-center">
                <div className="relative w-[215px] sm:w-[235px] aspect-[9/16] rounded-[24px] overflow-hidden bg-black border border-white/15 shadow-2xl flex flex-col justify-end">
                  {videoUrl ? (
                    <video src={videoUrl} autoPlay muted loop playsInline className="absolute inset-0 w-full h-full object-cover" />
                  ) : (
                    <label className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center text-white/85 cursor-pointer hover:bg-white/5 transition">
                      <span className="w-12 h-12 rounded-2xl bg-[#176451] text-[#D9E878] flex items-center justify-center mb-3">
                        <Plus className="w-6 h-6" />
                      </span>
                      <span className="text-[13.5px] font-bold">
                        {uploading ? 'Đang tải video...' : 'Chọn video MP4 / WebM'}
                      </span>
                      <span className="text-[11px] text-white/60 mt-1">Tối đa 50MB · Tỉ lệ 9:16</span>
                      <input type="file" accept="video/*" className="hidden" onChange={handleVideoUpload} />
                    </label>
                  )}
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/20" />
                  <div className="relative z-10 p-3 text-white space-y-1">
                    <div className="text-[12px] font-extrabold">@{user?.username || 'vtop_creator'}</div>
                    <p className="text-[11.5px] text-white/85 line-clamp-2">
                      {description.trim() || 'Mô tả video VTOK của bạn sẽ hiện ở đây...'}
                    </p>
                    <div className="text-[11px] text-[#D9E878] truncate">
                      ♪ {musicTitle.trim() || 'Âm thanh gốc — VTOK'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Right: Studio Metadata Panel */}
              <div className="p-5 flex flex-col justify-between gap-4">
                <div className="space-y-3.5">
                  <label className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl vtop-surface-2 border border-dashed vtop-border hover:border-[#176451] cursor-pointer transition">
                    <div>
                      <div className="text-[14px] font-bold text-[#176451] dark:text-[#8FE3C4]">
                        {uploading ? 'Đang tải video lên...' : videoUrl ? '✅ Đã tải video — Bấm để đổi' : '🎬 Chọn tệp video MP4 / WebM'}
                      </div>
                      <div className="text-[11.5px] vtop-muted">Tự động phát lặp mượt mà trên trang VTOK</div>
                    </div>
                    <input type="file" accept="video/*" className="hidden" onChange={handleVideoUpload} />
                  </label>

                  <div className="space-y-2">
                    <TextArea
                      label="Mô tả video"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Chia sẻ nội dung video ngắn VTOK của bạn..."
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {['#VTOK', '#XuHướng', '#ÂmNhạc', '#HàiHước', '#VTOP'].map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() =>
                            setDescription((prev) => (prev.includes(tag) ? prev : `${prev.trim()} ${tag}`.trim()))
                          }
                          className="px-2.5 py-0.5 rounded-full text-[11.5px] font-bold bg-[#EAF3E9] dark:bg-[#173026] text-[#176451] dark:text-[#8FE3C4] cursor-pointer hover:brightness-95 transition"
                        >
                          {tag}
                        </button>
                      ))}
                    </div>
                  </div>

                  <Input
                    label="Âm thanh / Nhạc nền (tuỳ chọn)"
                    value={musicTitle}
                    onChange={(e) => setMusicTitle(e.target.value)}
                    placeholder="Nhạc nền VTOP..."
                  />
                </div>

                <Button fullWidth size="lg" onClick={createReel} disabled={uploading}>
                  Đăng video VTOK
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VTOK Comments BottomSheet (shows Lv + ♛ Crown badge, no VIP/Top labels per spec) */}
      <BottomSheet open={Boolean(commentReelId)} onClose={() => setCommentReelId(null)} title="Bình luận VTOK">
        <div className="space-y-3">
          <div className="max-h-[45vh] overflow-y-auto space-y-2.5">
            {comments.length === 0 ? (
              <div className="text-center py-6 text-[14px] vtop-muted">Chưa có bình luận nào.</div>
            ) : (
              comments.map((c) => (
                <div key={c.id} className="p-3 rounded-2xl vtop-surface-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-bold text-[13.5px]">{c.author.displayName}</span>
                    <span className="px-1.5 py-0.5 rounded bg-[#222] text-white text-[10px] font-extrabold">Lv.18</span>
                    {crown.enabled && (
                      <span className="px-1.5 py-0.5 rounded bg-[#FFF1CB] text-[#946414] border border-[#E6C77C] text-[10px] font-black">
                        ♛ +{crown.level}
                      </span>
                    )}
                  </div>
                  <div className="text-[14px] mt-1">{c.content}</div>
                </div>
              ))
            )}
          </div>
          {user && commentReelId && (
            <form
              className="flex gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!commentText.trim()) return;
                const res = await apiRequest<{ comment: any }>(`/reels/${commentReelId}/comments`, {
                  method: 'POST',
                  body: JSON.stringify({ content: commentText.trim() }),
                });
                setComments((prev) => [...prev, res.comment]);
                setCommentText('');
              }}
            >
              <input
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Viết bình luận VTOK..."
                className="flex-1 h-11 px-4 rounded-full vtop-surface-2 text-[14px] outline-none"
              />
              <Button size="sm" type="submit">
                Gửi
              </Button>
            </form>
          )}
        </div>
      </BottomSheet>

      {/* Top 50 Weekly Idol Gift Ranking Modal (exact 4-tier Crown colors from DAC_TA_VTOP.md) */}
      <Modal open={rankOpen} onClose={() => setRankOpen(false)} title="Bảng xếp hạng Idol nhận quà">
        <div className="space-y-3">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setRankPeriod('current')}
              className={`flex-1 py-2 rounded-xl text-[13px] font-bold cursor-pointer ${
                rankPeriod === 'current' ? 'bg-[#176451] text-white' : 'vtop-surface-2 vtop-muted'
              }`}
            >
              Tuần này
            </button>
            <button
              type="button"
              onClick={() => setRankPeriod('last')}
              className={`flex-1 py-2 rounded-xl text-[13px] font-bold cursor-pointer ${
                rankPeriod === 'last' ? 'bg-[#176451] text-white' : 'vtop-surface-2 vtop-muted'
              }`}
            >
              Tuần trước (Vương Miện)
            </button>
          </div>
          <p className="text-[12px] vtop-muted">
            Top 1: Kim Cương · Top 2: Xanh Ngọc · Top 3: Vàng · Top 4–50: Hồng lấp lánh (nằm cạnh tên Idol).
          </p>
          <div className="max-h-[55vh] overflow-y-auto divide-y vtop-border">
            {rankingData.map(([name, amount], i) => {
              const rank = i + 1;
              const badge = getCrownBadgeColor(rank);
              return (
                <div key={name} className="py-2.5 flex items-center gap-3">
                  <span className="w-7 text-center font-extrabold text-[14px]">
                    {rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : rank}
                  </span>
                  <Avatar name={name} size="sm" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-[14px] truncate">{name}</span>
                      {rankPeriod === 'last' && (
                        <span
                          title={badge.label}
                          style={{ color: badge.color, backgroundColor: badge.bg }}
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[11px] font-black"
                        >
                          ♛ Top {rank}
                        </span>
                      )}
                    </div>
                    <div className="text-[11.5px] vtop-muted">Idol LIVE nhận quà · Hạng {rank}</div>
                  </div>
                  <strong className="text-[13px] font-mono-num text-[#C88B2B] shrink-0">
                    {amount.toLocaleString('vi-VN')} 💎
                  </strong>
                </div>
              );
            })}
          </div>
        </div>
      </Modal>

      {/* Server-Backed Crown Enhancement Forge Modal (+0 -> +15) */}
      <CrownForgeModal open={crownOpen} onClose={() => setCrownOpen(false)} />
    </AppShell>
  );
}
