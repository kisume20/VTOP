import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Camera,
  CameraOff,
  Eye,
  Gift,
  Heart,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Sparkles,
  Swords,
  Trophy,
  X,
} from 'lucide-react';
import type { GiftItem, LiveRoomItem, PkBattleState } from '@vtop/shared';
import { AppShell } from '../components/layout/AppShell';
import { Avatar, Button, LoadingIndicator } from '../components/ui';
import { PKProgressBar } from '../components/domain/PKProgressBar';
import { GiftPanel } from '../components/domain/GiftPanel';
import { apiRequest, generateIdempotencyKey } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import { stopMediaStream } from '../lib/webrtc';
import { animateComboPulse, animatePkVictoryFireworks } from '../lib/gsapMotion';
import { formatCompactNumber } from '../lib/format';

interface LiveComment {
  id: string;
  content: string;
  isPinned: boolean;
  user: { id: string; displayName: string; avatarUrl?: string | null };
}

interface GiftBanner {
  id: string;
  senderName: string;
  giftIcon: string;
  giftName: string;
  quantity: number;
  isFullscreen: boolean;
}

export function LiveRoomPage() {
  const { roomId } = useParams();
  const navigate = useNavigate();
  const { user, updateCoinBalance } = useAuth();
  const { socket } = useSocket();
  const { showToast } = useToast();

  const [room, setRoom] = useState<LiveRoomItem | null>(null);
  const [comments, setComments] = useState<LiveComment[]>([]);
  const [pk, setPk] = useState<PkBattleState | null>(null);
  const [incomingPkInvite, setIncomingPkInvite] = useState<PkBattleState | null>(null);
  const [loading, setLoading] = useState(true);
  const [chatText, setChatText] = useState('');
  const [giftOpen, setGiftOpen] = useState(false);
  const [hearts, setHearts] = useState<number[]>([]);
  const [giftBanners, setGiftBanners] = useState<GiftBanner[]>([]);
  const [entranceBanner, setEntranceBanner] = useState<string | null>(null);
  const [reduceEffects, setReduceEffects] = useState(false);
  const [showVictoryOverlay, setShowVictoryOverlay] = useState(false);

  // Quick-Gift 1-Tap & Combo Streak state
  const [quickGift, setQuickGift] = useState<GiftItem | null>(null);
  const [comboCount, setComboCount] = useState(0);
  const comboTimerRef = useRef<number | null>(null);
  const comboBadgeRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const isHost = Boolean(user && room && user.id === room.host.id);

  useEffect(() => {
    if (!roomId) return;
    apiRequest<{ room: LiveRoomItem; comments: LiveComment[]; activePk: PkBattleState | null }>(`/live/${roomId}`, {
      skipDedup: true,
    })
      .then((res) => {
        setRoom(res.room);
        setComments(res.comments);
        setPk(res.activePk);
      })
      .catch(() => {
        showToast('Không tìm thấy phòng LIVE', 'error');
        navigate('/live');
      })
      .finally(() => setLoading(false));

    apiRequest<{ gifts: GiftItem[] }>('/gifts/catalog')
      .then((res) => {
        if (res.gifts.length > 0) setQuickGift(res.gifts[0]); // Rose (1 Coin)
      })
      .catch(() => {});
  }, [roomId]);

  useEffect(() => {
    if (!isHost || room?.status !== 'live') return;
    navigator.mediaDevices
      ?.getUserMedia({ video: true, audio: true })
      .then((stream) => {
        streamRef.current = stream;
        if (localVideoRef.current) localVideoRef.current.srcObject = stream;
      })
      .catch(() => {});
    return () => {
      stopMediaStream(streamRef.current);
      streamRef.current = null;
    };
  }, [isHost, room?.status]);

  useEffect(() => {
    if (!socket || !roomId) return;
    socket.emit('live:join', roomId);

    const onViewerCount = (p: { roomId: string; viewerCount: number }) => {
      if (p.roomId === roomId) setRoom((r) => (r ? { ...r, viewerCount: p.viewerCount } : r));
    };
    const onUserJoined = (p: { roomId: string; user: { displayName: string; userLevel: number } }) => {
      if (p.roomId !== roomId) return;
      setEntranceBanner(`✨ ${p.user.displayName} (Lv.${p.user.userLevel}) vừa vào phòng LIVE`);
      setTimeout(() => setEntranceBanner(null), 3000);
    };
    const onComment = (c: LiveComment) => setComments((prev) => [...prev.slice(-60), c]);
    const onHeart = (p: { totalHearts?: number; milestone?: number | null }) => {
      const burstCount = p?.milestone ? 6 : 1;
      for (let i = 0; i < burstCount; i++) {
        const id = Date.now() + Math.random() + i;
        setHearts((prev) => [...prev.slice(-16), id]);
        setTimeout(() => setHearts((prev) => prev.filter((x) => x !== id)), 1600);
      }
      if (p?.milestone) {
        showToast(`❤️ Phòng LIVE vừa đạt mốc ${p.milestone} lượt thả tim cộng đồng!`, 'success');
      }
    };
    const onGift = (ev: any) => {
      const banner: GiftBanner = {
        id: ev.txId || String(Date.now()),
        senderName: ev.sender?.displayName || 'Khán giả',
        giftIcon: ev.gift?.icon || '🎁',
        giftName: ev.gift?.name || 'Quà tặng',
        quantity: ev.quantity || 1,
        isFullscreen: !reduceEffects && ev.gift?.animationType === 'fullscreen',
      };
      setGiftBanners((prev) => [...prev.slice(-2), banner]);
      setTimeout(() => setGiftBanners((prev) => prev.filter((b) => b.id !== banner.id)), 3200);
    };
    const onPkState = (snap: PkBattleState) => {
      setPk(snap);
      if (snap.state === 'COMPLETED') {
        setShowVictoryOverlay(true);
        if (!reduceEffects) animatePkVictoryFireworks(stageRef.current);
      }
    };
    const onPkInvite = (snap: PkBattleState) => setIncomingPkInvite(snap);
    const onEnded = () => {
      setRoom((r) => (r ? { ...r, status: 'ended' } : r));
      showToast('Phòng LIVE đã kết thúc', 'info');
    };

    socket.on('live:viewer_count', onViewerCount);
    socket.on('live:user_joined', onUserJoined);
    socket.on('live:comment', onComment);
    socket.on('live:heart', onHeart);
    socket.on('gift:received', onGift);
    socket.on('pk:state', onPkState);
    socket.on('pk:invite', onPkInvite);
    socket.on('live:ended', onEnded);

    return () => {
      socket.emit('live:leave', roomId);
      socket.off('live:viewer_count', onViewerCount);
      socket.off('live:user_joined', onUserJoined);
      socket.off('live:comment', onComment);
      socket.off('live:heart', onHeart);
      socket.off('gift:received', onGift);
      socket.off('pk:state', onPkState);
      socket.off('pk:invite', onPkInvite);
      socket.off('live:ended', onEnded);
    };
  }, [socket, roomId, reduceEffects]);

  const sendComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim() || !roomId) return;
    try {
      await apiRequest(`/live/${roomId}/comments`, {
        method: 'POST',
        body: JSON.stringify({ content: chatText.trim() }),
      });
      setChatText('');
    } catch (err: any) {
      showToast(err.message || 'Không thể gửi bình luận', 'error');
    }
  };

  const sendHeart = () => {
    if (!roomId) return;
    socket?.emit('live:heart', { roomId, count: 1 });
  };

  // Quick-Gift 1-Tap with Combo Counter
  const sendQuickGiftCombo = async () => {
    if (!quickGift || !room || !user) {
      if (!user) navigate('/auth');
      return;
    }
    try {
      const res = await apiRequest<{ coinBalance: number }>('/gifts/send', {
        method: 'POST',
        body: JSON.stringify({
          idempotencyKey: generateIdempotencyKey('qgift'),
          giftId: quickGift.id,
          recipientId: room.host.id,
          roomId: room.id,
          quantity: 1,
        }),
      });
      updateCoinBalance(res.coinBalance);
      setComboCount((c) => c + 1);
      requestAnimationFrame(() => animateComboPulse(comboBadgeRef.current));
      if (comboTimerRef.current) window.clearTimeout(comboTimerRef.current);
      comboTimerRef.current = window.setTimeout(() => setComboCount(0), 3500);
    } catch (err: any) {
      if (err.code === 'INSUFFICIENT_COINS') {
        showToast('Số dư Coin không đủ. Vui lòng nạp thêm!', 'error');
        navigate('/wallet');
      } else {
        showToast(err.message || 'Gửi quà nhanh thất bại', 'error');
      }
    }
  };

  const invitePkMatchmaking = async () => {
    if (!roomId) return;
    try {
      const res = await apiRequest<{ pk: PkBattleState }>('/pk/invite', {
        method: 'POST',
        body: JSON.stringify({ roomAId: roomId, mode: '1v1', durationSec: 180 }),
      });
      setPk(res.pk);
      setShowVictoryOverlay(false);
      showToast(`Đã gửi lời mời PK đến ${res.pk.teamB.host.displayName}!`, 'success');
    } catch (err: any) {
      showToast(err.message || 'Không thể ghép PK lúc này', 'error');
    }
  };

  const acceptPk = async (pkId: string) => {
    try {
      const res = await apiRequest<{ pk: PkBattleState }>(`/pk/${pkId}/accept`, { method: 'POST' });
      setPk(res.pk);
      setIncomingPkInvite(null);
      setShowVictoryOverlay(false);
      showToast('Trận đấu PK bắt đầu!', 'success');
    } catch (err: any) {
      showToast(err.message || 'Không thể chấp nhận PK', 'error');
    }
  };

  const triggerRematch = async () => {
    if (!pk) return;
    try {
      const res = await apiRequest<{ pk: PkBattleState }>(`/pk/${pk.id}/rematch`, { method: 'POST' });
      setPk(res.pk);
      setShowVictoryOverlay(false);
      showToast('Đã gửi lời mời tái đấu PK!', 'success');
    } catch (err: any) {
      showToast(err.message || 'Không thể mời tái đấu', 'error');
    }
  };

  const endLive = async () => {
    if (!roomId) return;
    await apiRequest(`/live/${roomId}/end`, { method: 'POST' });
    stopMediaStream(streamRef.current);
    navigate('/live');
  };

  if (loading || !room) {
    return (
      <AppShell hideHeader hideBottomNav>
        <LoadingIndicator label="Đang vào phòng LIVE..." />
      </AppShell>
    );
  }

  return (
    <AppShell hideHeader hideBottomNav>
      <div ref={stageRef} className="relative flex-1 bg-[#101218] text-white flex flex-col min-h-[100dvh] overflow-hidden">
        {/* Top Overlay Bar */}
        <div className="z-20 flex items-center justify-between px-3 py-2.5 bg-gradient-to-b from-black/80 to-transparent">
          <div className="flex items-center gap-2 bg-black/50 rounded-full pr-3 pl-1 py-1 border border-white/10">
            <Avatar src={room.host.avatarUrl} name={room.host.displayName} size="sm" verified={room.host.verified} />
            <div className="leading-tight">
              <div className="text-[14px] font-bold">{room.host.displayName}</div>
              <div className="text-[11px] text-white/75 flex items-center gap-1 font-mono-num">
                <Eye className="w-3 h-3 text-[#FFB800]" /> {room.viewerCount} đang xem
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setReduceEffects((v) => !v)}
              className="px-2.5 min-h-[36px] rounded-full bg-black/50 border border-white/10 text-[12px] font-semibold cursor-pointer"
            >
              {reduceEffects ? 'Hiệu ứng: Tắt' : 'Hiệu ứng: Bật'}
            </button>
            {isHost ? (
              <Button size="sm" variant="danger" onClick={endLive}>
                Kết thúc
              </Button>
            ) : (
              <button
                type="button"
                onClick={() => navigate('/live')}
                aria-label="Rời phòng LIVE"
                className="touch-target rounded-full bg-black/50 text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        {/* Incoming PK Invite Banner */}
        {incomingPkInvite && (
          <div className="z-30 mx-3 mb-2 p-3 rounded-xl bg-gradient-to-r from-[#FF2E5B] to-[#FF5744] text-white flex items-center justify-between gap-2 shadow-lg">
            <div className="text-[14px] font-bold">
              ⚔️ {incomingPkInvite.teamA.host.displayName} mời bạn đấu PK ({incomingPkInvite.durationSec}s)
            </div>
            <div className="flex gap-1.5">
              <Button size="sm" variant="success" onClick={() => acceptPk(incomingPkInvite.id)}>
                Nhận
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setIncomingPkInvite(null)}>
                Bỏ qua
              </Button>
            </div>
          </div>
        )}

        {/* Active PK Progress Bar (Lead Change + 30s Rush + Win Streak + Top 3 MVP) */}
        {pk && <PKProgressBar pk={pk} />}

        {/* Video Stage (Single Stream or Split-Screen PK) */}
        <div className={`relative flex-1 grid ${pk ? 'grid-cols-2' : 'grid-cols-1'} bg-[#161922]`}>
          <div className="relative flex flex-col items-center justify-center border-r border-white/10">
            {isHost ? (
              <video ref={localVideoRef} autoPlay muted playsInline className="w-full h-full object-cover" />
            ) : (
              <div className="flex flex-col items-center justify-center p-4 text-center">
                <Avatar src={room.host.avatarUrl} name={room.host.displayName} size="xl" />
                <div className="mt-3 text-[16px] font-bold">{room.title}</div>
                <div className="text-[13px] text-white/70 mt-1">
                  {room.status === 'live' ? 'Đang kết nối luồng WebRTC trực tiếp' : 'Phiên LIVE đã kết thúc'}
                </div>
              </div>
            )}
          </div>

          {pk && (
            <div className="relative flex flex-col items-center justify-center bg-[#23151C] p-4 text-center">
              <Avatar
                src={pk.teamB.host.id === room.host.id ? pk.teamA.host.avatarUrl : pk.teamB.host.avatarUrl}
                name={pk.teamB.host.id === room.host.id ? pk.teamA.host.displayName : pk.teamB.host.displayName}
                size="lg"
              />
              <div className="mt-2 text-[15px] font-bold">
                {pk.teamB.host.id === room.host.id ? pk.teamA.host.displayName : pk.teamB.host.displayName}
              </div>
              <span className="mt-1 px-2 py-0.5 rounded bg-[#FF2E5B] text-[11px] font-bold">ĐỐI THỦ PK</span>
            </div>
          )}

          {/* Gift Animation Banners */}
          <div className="absolute left-3 top-4 z-20 space-y-2 pointer-events-none">
            {giftBanners.map((b) => (
              <div
                key={b.id}
                className="px-3.5 py-2 rounded-full bg-black/80 border border-[#FFB800]/60 flex items-center gap-2 text-white shadow-lg"
              >
                <span className="text-[24px]">{b.giftIcon}</span>
                <div className="text-[13px] leading-tight">
                  <strong>{b.senderName}</strong> tặng <strong>{b.giftName}</strong> ×{b.quantity}
                </div>
              </div>
            ))}
          </div>

          {/* Live Gift Combo Counter Badge */}
          {comboCount > 0 && quickGift && (
            <div
              ref={comboBadgeRef}
              className="absolute right-4 top-6 z-30 px-4 py-2 rounded-2xl bg-gradient-to-r from-[#FF2E5B] to-[#FFB800] text-white font-black text-[18px] shadow-2xl pointer-events-none font-mono-num"
            >
              {quickGift.icon} COMBO ×{comboCount}
            </div>
          )}

          {/* PK Victory / Draw Overlay + 1-Click Rematch */}
          {showVictoryOverlay && pk && pk.state === 'COMPLETED' && (
            <div className="absolute inset-0 z-30 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="w-full max-w-[380px] rounded-2xl bg-[#181B24] border border-[#FFB800]/50 p-5 text-center space-y-4 shadow-2xl">
                <Trophy className="w-12 h-12 text-[#FFB800] mx-auto" />
                <div>
                  <div className="text-[12px] uppercase tracking-widest text-[#FFB800] font-extrabold">Kết quả trận PK</div>
                  <h3 className="text-[22px] font-black mt-1">
                    {pk.winnerTeam === 'DRAW'
                      ? 'Trận đấu Hòa!'
                      : pk.winnerTeam === 'A'
                        ? `${pk.teamA.host.displayName} Chiến Thắng!`
                        : `${pk.teamB.host.displayName} Chiến Thắng!`}
                  </h3>
                </div>
                <div className="grid grid-cols-2 gap-2.5 p-3 rounded-xl bg-black/40 font-mono-num">
                  <div>
                    <div className="text-[12px] text-[#38BDF8] truncate">{pk.teamA.host.displayName}</div>
                    <div className="text-[20px] font-extrabold">{formatCompactNumber(pk.teamA.score)}</div>
                  </div>
                  <div>
                    <div className="text-[12px] text-[#FF5778] truncate">{pk.teamB.host.displayName}</div>
                    <div className="text-[20px] font-extrabold">{formatCompactNumber(pk.teamB.score)}</div>
                  </div>
                </div>
                <div className="flex gap-2">
                  {isHost && (
                    <Button fullWidth variant="primary" onClick={triggerRematch}>
                      <RotateCcw className="w-4 h-4" /> Tái đấu ngay
                    </Button>
                  )}
                  <Button fullWidth variant="secondary" onClick={() => setShowVictoryOverlay(false)}>
                    Đóng
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* Floating Hearts */}
          <div className="absolute right-4 bottom-4 z-20 pointer-events-none">
            {hearts.map((h) => (
              <span key={h} className="absolute right-0 bottom-0 text-[26px] animate-float-heart">
                ❤️
              </span>
            ))}
          </div>
        </div>

        {/* VIP / Viewer Entrance Banner */}
        {entranceBanner && (
          <div className="px-3 py-1.5 bg-gradient-to-r from-[#FF2E5B]/25 via-[#FFB800]/15 to-transparent border-t border-white/10 text-[13px] font-bold flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-[#FFB800] shrink-0" />
            <span className="truncate">{entranceBanner}</span>
          </div>
        )}

        {/* Live Comments Feed */}
        <div className="max-h-[176px] overflow-y-auto px-3 py-2 space-y-1.5 bg-black/65">
          {comments.map((c) => (
            <div key={c.id} className="text-[14px] leading-snug">
              <span className="font-bold text-[#FFB800] mr-1.5">{c.user.displayName}:</span>
              <span className="text-white/95">{c.content}</span>
            </div>
          ))}
        </div>

        {/* Bottom Interactive Controls */}
        <div
          className="z-20 px-3 py-2.5 bg-black/90 border-t border-white/10 flex items-center gap-2"
          style={{ paddingBottom: 'max(10px, var(--safe-bottom))' }}
        >
          <form onSubmit={sendComment} className="flex-1 flex items-center gap-1.5">
            <input
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              placeholder="Bình luận trực tiếp..."
              className="flex-1 min-h-[44px] px-3.5 rounded-full bg-white/12 text-white placeholder:text-white/60 text-[15px] outline-none"
            />
            <button
              type="submit"
              aria-label="Gửi bình luận LIVE"
              className="touch-target rounded-full bg-[#FF2E5B] text-white cursor-pointer"
            >
              <Send className="w-5 h-5" />
            </button>
          </form>

          {isHost ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setMicOn((v) => !v);
                  streamRef.current?.getAudioTracks().forEach((t) => (t.enabled = !micOn));
                }}
                aria-label="Bật/tắt micro"
                className="touch-target rounded-full bg-white/15 text-white cursor-pointer"
              >
                {micOn ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5 text-[#FF2E5B]" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  setCamOn((v) => !v);
                  streamRef.current?.getVideoTracks().forEach((t) => (t.enabled = !camOn));
                }}
                aria-label="Bật/tắt camera"
                className="touch-target rounded-full bg-white/15 text-white cursor-pointer"
              >
                {camOn ? <Camera className="w-5 h-5" /> : <CameraOff className="w-5 h-5 text-[#FF2E5B]" />}
              </button>
              <button
                type="button"
                onClick={invitePkMatchmaking}
                aria-label="Mời đấu PK"
                className="touch-target rounded-full bg-gradient-to-r from-[#FF2E5B] to-[#FFB800] text-white cursor-pointer"
              >
                <Swords className="w-5 h-5" />
              </button>
            </>
          ) : (
            <>
              {quickGift && (
                <button
                  type="button"
                  onClick={sendQuickGiftCombo}
                  aria-label={`Tặng nhanh ${quickGift.name} (${quickGift.coinPrice} Coin)`}
                  title={`Tặng nhanh ${quickGift.name} (${quickGift.coinPrice} Coin)`}
                  className="touch-target rounded-full bg-white/15 hover:bg-[#FF2E5B]/30 text-[22px] cursor-pointer pressable"
                >
                  {quickGift.icon}
                </button>
              )}
              <button
                type="button"
                onClick={() => setGiftOpen(true)}
                aria-label="Tặng quà"
                data-testid="open-gift-panel"
                className="touch-target rounded-full bg-[#FFB800] text-black cursor-pointer pressable"
              >
                <Gift className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={sendHeart}
                aria-label="Thả tim"
                className="touch-target rounded-full bg-[#FF2E5B] text-white cursor-pointer pressable"
              >
                <Heart className="w-5 h-5 fill-white" />
              </button>
            </>
          )}
        </div>
      </div>

      <GiftPanel
        open={giftOpen}
        onClose={() => setGiftOpen(false)}
        recipientId={room.host.id}
        recipientName={room.host.displayName}
        roomId={room.id}
      />
    </AppShell>
  );
}
