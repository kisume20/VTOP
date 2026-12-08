import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bookmark, Crown, Heart, MessageCircle, Plus, Share2, Trophy, Volume2, VolumeX } from 'lucide-react';
import type { LiveRoomItem, ReelItem } from '@vtop/shared';
import { AppShell } from '../components/layout/AppShell';
import { Avatar, BottomSheet, Button, EmptyState, Input, LoadingIndicator, Modal, TextArea } from '../components/ui';
import { apiRequest, uploadFiles } from '../lib/api';
import { useAuth } from '../context/AuthContext';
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
  const { showToast } = useToast();
  const [vtokTab, setVtokTab] = useState<'foryou' | 'following'>('foryou');
  const [reels, setReels] = useState<ReelItem[]>([]);
  const [liveRooms, setLiveRooms] = useState<LiveRoomItem[]>([]);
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

  const load = async () => {
    setLoading(true);
    try {
      const [rRes, lRes] = await Promise.all([
        apiRequest<{ reels: ReelItem[] }>('/reels', { skipDedup: true }),
        apiRequest<{ rooms: LiveRoomItem[] }>('/live', { skipDedup: true }).catch(() => ({ rooms: [] })),
      ]);
      setReels(rRes.reels);
      setLiveRooms(lRes.rooms);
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
              onClick={() => setCrownOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[#FFF7E4] border border-[#D8BD7D] text-[11.5px] font-extrabold text-[#8A641C] cursor-pointer hover:brightness-95"
            >
              <Crown className="w-3.5 h-3.5" /> ♛ +{crown.level}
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
              <div className="p-[2px] rounded-full bg-gradient-to-tr from-[#F0445D] to-[#FFB800]">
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

              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                aria-label={muted ? 'Bật tiếng' : 'Tắt tiếng'}
                className="absolute top-4 right-4 w-10 h-10 rounded-full bg-black/50 text-white flex items-center justify-center cursor-pointer"
              >
                {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
              </button>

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

              <div className="absolute left-4 right-20 bottom-6 text-white drop-shadow">
                <div className="font-bold text-[15px] flex items-center gap-1.5 flex-wrap">
                  <span>@{reel.author.username}</span>
                  {crown.enabled && (
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-[#FFF1CB] text-[#946414] text-[10px] font-black">
                      ♛ +{crown.level}
                    </span>
                  )}
                </div>
                <p className="text-[14px] mt-1 line-clamp-2">{reel.description}</p>
                {reel.musicTitle && <p className="text-[12px] text-white/80 mt-1">♪ {reel.musicTitle}</p>}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Upload VTOK Modal */}
      <BottomSheet open={showUpload} onClose={() => setShowUpload(false)} title="Đăng video VTOK">
        <div className="space-y-3">
          <label className="block p-4 rounded-2xl border border-dashed vtop-border text-center cursor-pointer vtop-surface-2">
            <span className="text-[14px] font-bold">
              {uploading ? 'Đang tải video lên...' : videoUrl ? '✅ Đã tải video sẵn sàng' : 'Chọn tệp video MP4 / WebM'}
            </span>
            <input type="file" accept="video/*" className="hidden" onChange={handleVideoUpload} />
          </label>
          <TextArea
            label="Mô tả video"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Chia sẻ nội dung video ngắn VTOK của bạn..."
          />
          <Input
            label="Âm thanh / Nhạc nền (tuỳ chọn)"
            value={musicTitle}
            onChange={(e) => setMusicTitle(e.target.value)}
            placeholder="Nhạc nền VTOP..."
          />
          <Button fullWidth onClick={createReel} disabled={uploading}>
            Đăng video VTOK
          </Button>
        </div>
      </BottomSheet>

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

      {/* Crown Enhancement Forge Modal (+0 -> +15, exact rules from DAC_TA_VTOP.md) */}
      <Modal open={crownOpen} onClose={() => setCrownOpen(false)} title="Cường hoá Vương Miện">
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-gradient-to-br from-[#FFF9E8] to-[#F7E9C4] dark:from-[#2C2415] dark:to-[#1E1A10] border border-[#E5D7B7] dark:border-[#4F4023] text-center space-y-2">
            <div className="w-20 h-20 mx-auto rounded-full bg-gradient-to-br from-[#FFE9A7] to-[#C88B2B] flex items-center justify-center text-[42px] text-[#70430D] shadow-lg">
              ♛
            </div>
            <div className="text-[22px] font-display font-black text-[#93651B] dark:text-[#F5D77E]">
              Vương Miện +{crown.level} / +15
            </div>
            <div className="w-full h-2 rounded-full bg-black/10 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#C48A2B] to-[#F5D77E] transition-all"
                style={{ width: `${(crown.level / 15) * 100}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[12px] font-bold text-[#6E5629] dark:text-[#D9C496] pt-1">
              <span>Tỷ lệ thành công: {successRate}%</span>
              <span>Kim cương: {crown.demoDiamonds.toLocaleString('vi-VN')} 💎</span>
            </div>
          </div>

          <div className="flex items-center justify-between p-3 rounded-xl vtop-surface-2">
            <div>
              <div className="text-[13.5px] font-bold">Hiển thị Vương Miện</div>
              <div className="text-[11.5px] vtop-muted">Chỉ áp dụng ở bình luận VTOK và chat LIVE</div>
            </div>
            <button
              type="button"
              onClick={() => saveCrown({ ...crown, enabled: !crown.enabled })}
              className={`px-3.5 py-1.5 rounded-full text-[12px] font-extrabold cursor-pointer ${
                crown.enabled ? 'bg-[#176451] text-white' : 'bg-black/15 vtop-muted'
              }`}
            >
              {crown.enabled ? 'Đang bật' : 'Đang tắt'}
            </button>
          </div>

          {forgeMessage && (
            <div className="p-3 rounded-xl vtop-pill-mint text-[13px] text-center">{forgeMessage}</div>
          )}

          <Button fullWidth onClick={attemptCrownEnhance} disabled={crown.level >= 15}>
            {crown.level >= 15
              ? 'Đã đạt tối đa +15'
              : canFreeAttempt
                ? `Cường hoá MIỄN PHÍ (1 lượt / 24h · ${successRate}%)`
                : `Cường hoá ngay (1.000 💎 · ${successRate}%)`}
          </Button>
          <p className="text-[11.5px] vtop-muted text-center">
            Thất bại không tụt cấp. Tỷ lệ bắt đầu 25%, giảm 1% mỗi cấp (tối thiểu 10%).
          </p>
        </div>
      </Modal>
    </AppShell>
  );
}
