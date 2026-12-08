import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  FlipHorizontal2,
  Mic,
  MicOff,
  Radio,
  Sparkles,
  Swords,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import { LIVE_CATEGORIES } from '@vtop/shared';
import { Avatar, Button, Switch } from '../ui';
import { CrownBadge } from './CrownBadge';
import { stopMediaStream } from '../../lib/webrtc';
import { useAuth } from '../../context/AuthContext';

interface GoLiveStudioModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  setTitle: (v: string) => void;
  liveCategory: string;
  setLiveCategory: (v: string) => void;
  followerOnly: boolean;
  setFollowerOnly: (v: boolean) => void;
  creating: boolean;
  onStartLive: () => void;
}

const STUDIO_FILTERS = [
  { id: 'none', label: 'Tự nhiên', css: 'none' },
  { id: 'bright', label: 'Sáng mịn', css: 'brightness(1.08) contrast(1.04) saturate(1.12)' },
  { id: 'warm', label: 'Ấm áp', css: 'sepia(0.16) saturate(1.22) brightness(1.04)' },
  { id: 'cinema', label: 'Điện ảnh', css: 'contrast(1.14) saturate(0.92)' },
] as const;

const QUICK_TAGS = ['#GiaoLưu', '#ÂmNhạc', '#PK', '#TâmSự', '#Gaming'];

const CATEGORY_EMOJI: Record<string, string> = {
  'Trò chuyện': '💬',
  'Âm nhạc': '🎵',
  Gaming: '🎮',
  'Đời sống': '✨',
  'Giáo dục': '📚',
  'Thể thao': '⚽',
  'Ẩm thực': '🍜',
  'Tài năng': '🎤',
};

export function GoLiveStudioModal({
  open,
  onClose,
  title,
  setTitle,
  liveCategory,
  setLiveCategory,
  followerOnly,
  setFollowerOnly,
  creating,
  onStartLive,
}: GoLiveStudioModalProps) {
  const { user } = useAuth();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const [mode, setMode] = useState<'video' | 'audio' | 'pk'>('video');
  const [camOn, setCamOn] = useState(true);
  const [micOn, setMicOn] = useState(true);
  const [mirrored, setMirrored] = useState(true);
  const [filterId, setFilterId] = useState<(typeof STUDIO_FILTERS)[number]['id']>('none');
  const [hasCamera, setHasCamera] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);

  const stopPreview = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    stopMediaStream(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setHasCamera(false);
    setAudioLevel(0);
  };

  useEffect(() => {
    if (!open) {
      stopPreview();
      return;
    }

    let cancelled = false;
    const startPreview = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: mode !== 'audio',
          audio: true,
        });
        if (cancelled) {
          stopMediaStream(stream);
          return;
        }
        streamRef.current = stream;
        const hasVid = stream.getVideoTracks().length > 0 && mode !== 'audio';
        setHasCamera(hasVid);
        if (videoRef.current && hasVid) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }

        // Live Mic Equalizer via Web Audio API
        if (stream.getAudioTracks().length > 0 && typeof AudioContext !== 'undefined') {
          try {
            const ctx = new AudioContext();
            audioCtxRef.current = ctx;
            const src = ctx.createMediaStreamSource(stream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 64;
            src.connect(analyser);
            const data = new Uint8Array(analyser.frequencyBinCount);
            const tick = () => {
              analyser.getByteFrequencyData(data);
              let sum = 0;
              for (let i = 0; i < data.length; i++) sum += data[i];
              setAudioLevel(Math.min(100, Math.round((sum / data.length) * 1.4)));
              rafRef.current = requestAnimationFrame(tick);
            };
            tick();
          } catch {
            // ignore Web Audio fallback
          }
        }
      } catch {
        setHasCamera(false);
      }
    };

    startPreview();
    return () => {
      cancelled = true;
      stopPreview();
    };
  }, [open, mode]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const toggleCam = () => {
    const next = !camOn;
    setCamOn(next);
    streamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
  };

  const toggleMic = () => {
    const next = !micOn;
    setMicOn(next);
    streamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
  };

  const appendTag = (tag: string) => {
    if (title.includes(tag)) return;
    const next = `${title.trim()} ${tag}`.trim().slice(0, 100);
    setTitle(next);
  };

  const handleGoLive = () => {
    stopPreview();
    onStartLive();
  };

  if (!open) return null;

  const activeFilter = STUDIO_FILTERS.find((f) => f.id === filterId)?.css || 'none';
  const showVideo = hasCamera && camOn && mode !== 'audio';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="VTOP LIVE Studio"
        className="w-full max-w-[880px] vtop-surface rounded-[28px] border vtop-border shadow-[0_28px_80px_rgba(0,0,0,0.45)] overflow-hidden animate-vtop-pop my-auto"
      >
        {/* Top Studio Header */}
        <div className="px-5 py-3.5 border-b vtop-border flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#F0445D] to-[#C81E3A] text-white flex items-center justify-center shadow-sm">
              <Radio className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-[17px] font-extrabold leading-tight">VTOP LIVE Studio</h2>
              <p className="text-[12px] vtop-muted">Kiểm tra camera, micro & thiết lập phòng trước khi lên sóng</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="w-9 h-9 rounded-full vtop-surface-2 hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Split 2-Column Studio Body */}
        <div className="grid grid-cols-1 md:grid-cols-[1.12fr_1fr]">
          {/* LEFT: TikTok-Style Live Camera Preview Stage */}
          <div className="relative bg-[#0E1714] min-h-[300px] md:min-h-[470px] flex flex-col justify-between p-4 overflow-hidden select-none">
            {/* Live Video Feed */}
            <video
              ref={videoRef}
              muted
              autoPlay
              playsInline
              className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
                showVideo ? 'opacity-100' : 'opacity-0 pointer-events-none'
              }`}
              style={{
                transform: mirrored ? 'scaleX(-1)' : 'none',
                filter: activeFilter,
              }}
            />

            {/* Fallback Studio Canvas when Audio LIVE or Camera Off */}
            {!showVideo && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-[radial-gradient(circle_at_center,_#183B30_0%,_#0D1613_72%)] text-white p-6 text-center">
                <div className="relative mb-3">
                  <span className="absolute -inset-3 rounded-full bg-[#176451]/35 animate-ping" />
                  <Avatar src={user?.avatarUrl} name={user?.displayName || 'VTOP'} size="xl" />
                </div>
                <div className="text-[15px] font-extrabold">
                  {mode === 'audio' ? '🎙️ Chế độ Audio LIVE 24/7' : 'Camera đang tắt'}
                </div>
                <div className="text-[12.5px] text-white/65 mt-1 max-w-[240px]">
                  {mode === 'audio'
                    ? 'Người xem sẽ nghe giọng nói của bạn với chất lượng phòng thu.'
                    : 'Bật camera bên dưới hoặc phát LIVE bằng giọng nói.'}
                </div>
              </div>
            )}

            {/* Subtle top/bottom vignette for readable overlays */}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/55 via-transparent to-black/75" />

            {/* Top Overlay: TikTok-style Live Host Pill + Audio Level Meter */}
            <div className="relative z-10 flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 bg-black/45 backdrop-blur-md border border-white/15 rounded-full pl-1.5 pr-3 py-1 text-white max-w-[75%]">
                <Avatar src={user?.avatarUrl} name={user?.displayName || 'VTOP'} size="xs" />
                <div className="min-w-0">
                  <div className="text-[12px] font-bold truncate flex items-center gap-1">
                    <span>{user?.displayName || 'Bạn'}</span>
                    {user?.crownEnabled && (user?.crownLevel ?? 0) > 0 && (
                      <CrownBadge crownLevel={user.crownLevel!} compact />
                    )}
                  </div>
                  <div className="text-[10.5px] text-white/75 truncate">
                    {title.trim() || 'Chưa nhập tiêu đề LIVE...'}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/45 backdrop-blur-md border border-white/15 text-white text-[11px] font-bold">
                <span className="w-2 h-2 rounded-full bg-[#F0445D] animate-pulse" />
                <span>PREVIEW</span>
                {/* Live 4-bar mic equalizer */}
                <span className="flex items-end gap-[2px] h-3 ml-1">
                  {[0.35, 0.7, 1, 0.55].map((mult, idx) => (
                    <span
                      key={idx}
                      className="w-[2.5px] rounded-full bg-[#68BD80] transition-all duration-75"
                      style={{
                        height: micOn ? `${Math.max(20, Math.min(100, audioLevel * mult + 18))}%` : '18%',
                        opacity: micOn ? 1 : 0.35,
                      }}
                    />
                  ))}
                </span>
              </div>
            </div>

            {/* Bottom Overlay: Filter Chips + Camera/Mic/Mirror Dock */}
            <div className="relative z-10 space-y-2.5">
              {showVideo && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-white/80 shrink-0 mr-1">
                    <Sparkles className="w-3.5 h-3.5 text-[#D9E878]" /> Làm đẹp:
                  </span>
                  {STUDIO_FILTERS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFilterId(f.id)}
                      className={`px-2.5 py-1 rounded-full text-[11.5px] font-bold cursor-pointer transition shrink-0 ${
                        filterId === f.id
                          ? 'bg-[#D9E878] text-[#12261E]'
                          : 'bg-black/45 text-white/90 hover:bg-black/65 border border-white/15'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={toggleCam}
                  disabled={mode === 'audio'}
                  className={`h-10 px-3.5 rounded-full backdrop-blur-md text-[12.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition border ${
                    camOn && mode !== 'audio'
                      ? 'bg-white/15 text-white border-white/20 hover:bg-white/25'
                      : 'bg-[#F0445D]/90 text-white border-[#F0445D]'
                  } disabled:opacity-40`}
                >
                  {camOn && mode !== 'audio' ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
                  <span>{camOn && mode !== 'audio' ? 'Camera' : 'Đã tắt cam'}</span>
                </button>
                <button
                  type="button"
                  onClick={toggleMic}
                  className={`h-10 px-3.5 rounded-full backdrop-blur-md text-[12.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition border ${
                    micOn
                      ? 'bg-white/15 text-white border-white/20 hover:bg-white/25'
                      : 'bg-[#F0445D]/90 text-white border-[#F0445D]'
                  }`}
                >
                  {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                  <span>{micOn ? 'Micro' : 'Tắt mic'}</span>
                </button>
                {showVideo && (
                  <button
                    type="button"
                    onClick={() => setMirrored((m) => !m)}
                    title="Lật gương camera"
                    className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 text-white flex items-center justify-center cursor-pointer transition"
                  >
                    <FlipHorizontal2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* RIGHT: Facebook Live Producer × TikTok Setup Panel */}
          <div className="p-5 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              {/* Broadcast Mode Tabs */}
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl vtop-surface-2">
                {[
                  { id: 'video', label: 'Video LIVE', icon: Video },
                  { id: 'audio', label: 'Audio LIVE', icon: Mic },
                  { id: 'pk', label: 'LIVE & PK', icon: Swords },
                ].map((m) => {
                  const Icon = m.icon;
                  const active = mode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMode(m.id as any)}
                      className={`h-9 rounded-xl text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition ${
                        active
                          ? 'bg-[#176451] text-white shadow-sm'
                          : 'vtop-muted hover:text-[var(--vtop-text)]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Title Input + Quick Topic Hashtags */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[13.5px] font-bold">Tiêu đề phòng LIVE</label>
                  <span className="text-[11.5px] vtop-muted">{title.length}/100</span>
                </div>
                <input
                  type="text"
                  maxLength={100}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ví dụ: Giao lưu âm nhạc cuối tuần cùng mọi người!"
                  className="w-full min-h-[44px] px-3.5 rounded-xl vtop-surface-2 border border-transparent focus:border-[#176451] text-[14.5px] outline-none transition-colors"
                />
                <div className="flex items-center gap-1.5 flex-wrap">
                  {QUICK_TAGS.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => appendTag(tag)}
                      className="px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold bg-[#EAF3E9] dark:bg-[#173026] text-[#176451] dark:text-[#8FE3C4] hover:brightness-95 cursor-pointer transition"
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              </div>

              {/* Visual Category Pills */}
              <div className="space-y-2">
                <div className="text-[13.5px] font-bold">Chủ đề phát sóng</div>
                <div className="flex flex-wrap gap-1.5">
                  {LIVE_CATEGORIES.map((c) => {
                    const active = liveCategory === c;
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setLiveCategory(c)}
                        className={`px-3 py-1.5 rounded-xl text-[12.5px] font-bold cursor-pointer transition inline-flex items-center gap-1 ${
                          active
                            ? 'bg-[#176451] text-white shadow-sm'
                            : 'vtop-surface-2 hover:bg-black/5 dark:hover:bg-white/10'
                        }`}
                      >
                        <span>{CATEGORY_EMOJI[c] || '🎯'}</span>
                        <span>{c}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Audience & Moderation Settings */}
              <div className="p-3 rounded-2xl vtop-surface-2 space-y-2.5">
                <Switch
                  checked={followerOnly}
                  onChange={setFollowerOnly}
                  label="Chỉ người theo dõi được bình luận"
                  description="Hạn chế spam trong phòng LIVE của bạn"
                />
                <div className="flex items-center gap-2 text-[12px] text-[#176451] dark:text-[#8FE3C4] font-semibold pt-1 border-t vtop-border">
                  <Bell className="w-3.5 h-3.5 shrink-0" />
                  <span>Người theo dõi sẽ nhận thông báo tức thì khi bạn lên sóng</span>
                </div>
              </div>
            </div>

            {/* Go LIVE CTA */}
            <Button
              fullWidth
              size="lg"
              variant="danger"
              onClick={handleGoLive}
              loading={creating}
              className="!h-12 !rounded-2xl !text-[15px] !font-extrabold !bg-gradient-to-r !from-[#F0445D] !to-[#D92D47] shadow-[0_10px_28px_rgba(240,68,93,0.35)]"
            >
              <Radio className="w-4 h-4" />
              Bắt đầu LIVE ngay
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
