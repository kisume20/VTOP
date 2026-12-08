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
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { GiftItem, LiveRoomItem, PkBattleState, PkMode, UserSummary } from '@vtop/shared';
import { AppShell } from '../components/layout/AppShell';
import { Avatar, BottomSheet, Button, Input, LoadingIndicator } from '../components/ui';
import { PKProgressBar } from '../components/domain/PKProgressBar';
import { CrownBadge } from '../components/domain/CrownBadge';
import { RedEnvelopeBar } from '../components/domain/RedEnvelopeBar';
import { MysteryBoxButton, PkDareWheelModal } from '../components/domain/LiveExtras';
import { GiftPanel } from '../components/domain/GiftPanel';
import { apiRequest, generateIdempotencyKey } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import { getIceConfig, stopMediaStream } from '../lib/webrtc';
import { animateComboPulse, animatePkVictoryFireworks } from '../lib/gsapMotion';
import { formatCompactNumber } from '../lib/format';

interface LiveComment {
  id: string;
  content: string;
  isPinned: boolean;
  user: {
    id: string;
    displayName: string;
    avatarUrl?: string | null;
    userLevel?: number;
    crownLevel?: number;
    crownEnabled?: boolean;
  };
}

interface GiftBanner {
  id: string;
  senderName: string;
  giftIcon: string;
  giftName: string;
  quantity: number;
  isFullscreen: boolean;
}

function RemoteVideoTile({ stream }: { stream?: MediaStream }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current && stream) {
      ref.current.srcObject = stream;
    }
  }, [stream]);
  if (!stream) return null;
  return <video ref={ref} autoPlay playsInline className="w-full h-full object-cover" />;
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
  const [incomingCoHostInvite, setIncomingCoHostInvite] = useState<{ roomId: string; roomTitle: string; host: UserSummary } | null>(null);
  const [coHostRequests, setCoHostRequests] = useState<UserSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [chatText, setChatText] = useState('');
  const [giftOpen, setGiftOpen] = useState(false);
  const [showDareWheel, setShowDareWheel] = useState(false);
  const [giftTarget, setGiftTarget] = useState<{ id: string; name: string } | null>(null);
  const [hearts, setHearts] = useState<number[]>([]);
  const [giftBanners, setGiftBanners] = useState<GiftBanner[]>([]);
  const [entranceBanner, setEntranceBanner] = useState<string | null>(null);
  const [reduceEffects, setReduceEffects] = useState(false);
  const [showVictoryOverlay, setShowVictoryOverlay] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Multi-Guest Sheet & Invite Search
  const [guestsSheetOpen, setGuestsSheetOpen] = useState(false);
  const [inviteQuery, setInviteQuery] = useState('');
  const [inviteResults, setInviteResults] = useState<UserSummary[]>([]);

  // Multi-PK Setup Sheet
  const [pkSheetOpen, setPkSheetOpen] = useState(false);
  const [pkMode, setPkMode] = useState<PkMode>('1v1');
  const [pkDuration, setPkDuration] = useState(180);
  const [otherLiveRooms, setOtherLiveRooms] = useState<LiveRoomItem[]>([]);

  // Quick-Gift 1-Tap & Combo Streak
  const [quickGift, setQuickGift] = useState<GiftItem | null>(null);
  const [comboCount, setComboCount] = useState(0);
  const comboTimerRef = useRef<number | null>(null);
  const comboBadgeRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  // WebRTC Media & PeerConnections
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());

  const isHost = Boolean(user && room && user.id === room.host.id);
  const isCoHost = Boolean(user && room && room.coHosts.some((c) => c.id === user.id));
  const isBroadcaster = isHost || isCoHost;

  useEffect(() => {
    if (!roomId) return;
    apiRequest<{ room: LiveRoomItem; comments: LiveComment[]; activePk: PkBattleState | null }>(`/live/${roomId}`, {
      skipDedup: true,
    })
      .then((res) => {
        setRoom(res.room);
        setComments(res.comments);
        setPk(res.activePk);
        setGiftTarget({ id: res.room.host.id, name: res.room.host.displayName });
      })
      .catch(() => {
        showToast('Không tìm thấy phòng LIVE', 'error');
        navigate('/live');
      })
      .finally(() => setLoading(false));

    apiRequest<{ gifts: GiftItem[] }>('/gifts/catalog')
      .then((res) => {
        if (res.gifts.length > 0) setQuickGift(res.gifts[0]);
      })
      .catch(() => {});
  }, [roomId]);

  // Acquire local Camera & Mic when user is Host OR Co-Host on stage
  useEffect(() => {
    if (!isBroadcaster || room?.status !== 'live' || !roomId) {
      stopMediaStream(streamRef.current);
      streamRef.current = null;
      return;
    }
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Cần truy cập qua HTTPS để trình duyệt cấp quyền Camera & Micro.');
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ video: true, audio: true })
      .then((stream) => {
        streamRef.current = stream;
        if (localVideoRef.current) localVideoRef.current.srcObject = stream;
        socket?.emit('live:broadcaster_ready', { roomId });
      })
      .catch(() => {
        setCameraError('Không thể mở Camera/Micro (hãy cấp quyền hoặc mở qua HTTPS).');
      });
    return () => {
      stopMediaStream(streamRef.current);
      streamRef.current = null;
    };
  }, [isBroadcaster, room?.status, roomId, socket]);

  // Cleanup all RTCPeerConnections on unmount
  useEffect(() => {
    return () => {
      pcsRef.current.forEach((pc) => pc.close());
      pcsRef.current.clear();
    };
  }, []);

  // Socket.IO realtime events + WebRTC Multi-Peer Signaling
  useEffect(() => {
    if (!socket || !roomId) return;
    socket.emit('live:join', roomId);

    const createOfferForViewer = async (viewerId: string) => {
      if (!streamRef.current) return;
      const cfg = await getIceConfig();
      const existing = pcsRef.current.get(`out:${viewerId}`);
      existing?.close();

      const pc = new RTCPeerConnection(cfg);
      pcsRef.current.set(`out:${viewerId}`, pc);
      streamRef.current.getTracks().forEach((track) => pc.addTrack(track, streamRef.current!));
      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          socket.emit('webrtc:ice-candidate', { targetUserId: viewerId, candidate: ev.candidate, roomId });
        }
      };
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      socket.emit('webrtc:offer', { targetUserId: viewerId, sdp: offer, roomId });
    };

    const onViewerReady = (p: { roomId: string; viewerId: string }) => {
      if (p.roomId === roomId && streamRef.current) {
        createOfferForViewer(p.viewerId).catch(() => {});
      }
    };

    const onBroadcasterReady = (p: { roomId: string; broadcasterId: string }) => {
      if (p.roomId === roomId && p.broadcasterId !== user?.id) {
        socket.emit('live:request_stream', { roomId, broadcasterId: p.broadcasterId });
      }
    };

    const onOffer = async (p: { fromUserId: string; sdp: RTCSessionDescriptionInit; roomId?: string }) => {
      if (p.roomId !== roomId) return;
      const cfg = await getIceConfig();
      const existing = pcsRef.current.get(`in:${p.fromUserId}`);
      existing?.close();
      const pc = new RTCPeerConnection(cfg);
      pcsRef.current.set(`in:${p.fromUserId}`, pc);

      pc.ontrack = (ev) => {
        if (ev.streams[0]) {
          setRemoteStreams((prev) => ({ ...prev, [p.fromUserId]: ev.streams[0] }));
        }
      };
      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          socket.emit('webrtc:ice-candidate', { targetUserId: p.fromUserId, candidate: ev.candidate, roomId });
        }
      };
      await pc.setRemoteDescription(new RTCSessionDescription(p.sdp));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      socket.emit('webrtc:answer', { targetUserId: p.fromUserId, sdp: answer, roomId });
    };

    const onAnswer = async (p: { fromUserId: string; sdp: RTCSessionDescriptionInit; roomId?: string }) => {
      if (p.roomId !== roomId) return;
      const pc = pcsRef.current.get(`out:${p.fromUserId}`);
      if (pc) await pc.setRemoteDescription(new RTCSessionDescription(p.sdp)).catch(() => {});
    };

    const onIce = async (p: { fromUserId: string; candidate: RTCIceCandidateInit; roomId?: string }) => {
      if (p.roomId !== roomId || !p.candidate) return;
      const pc = pcsRef.current.get(`out:${p.fromUserId}`) || pcsRef.current.get(`in:${p.fromUserId}`);
      if (pc) await pc.addIceCandidate(new RTCIceCandidate(p.candidate)).catch(() => {});
    };

    const onViewerCount = (p: { roomId: string; viewerCount: number }) => {
      if (p.roomId === roomId) setRoom((r) => (r ? { ...r, viewerCount: p.viewerCount } : r));
    };
    const onUserJoined = (p: { roomId: string; user: { displayName: string; userLevel: number } }) => {
      if (p.roomId !== roomId) return;
      setEntranceBanner(`✨ ${p.user.displayName} (Lv.${p.user.userLevel}) vừa vào phòng LIVE`);
      setTimeout(() => setEntranceBanner(null), 3000);
    };
    const onCoHostRequest = (p: { roomId: string; user: UserSummary }) => {
      if (p.roomId !== roomId) return;
      setCoHostRequests((prev) => (prev.some((u) => u.id === p.user.id) ? prev : [...prev, p.user]));
      showToast(`🎤 ${p.user.displayName} xin lên sóng LIVE!`, 'info');
    };
    const onCoHostInvite = (p: { roomId: string; roomTitle: string; host: UserSummary }) => {
      if (p.roomId === roomId) setIncomingCoHostInvite(p);
    };
    const onCoHostsUpdated = (p: { roomId: string; coHosts: UserSummary[] }) => {
      if (p.roomId === roomId) {
        setRoom((r) => (r ? { ...r, coHosts: p.coHosts } : r));
      }
    };
    const onComment = (c: LiveComment) => setComments((prev) => [...prev.slice(-60), c]);
    const onHeart = (p: { milestone?: number | null }) => {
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

    socket.on('live:viewer_ready', onViewerReady);
    socket.on('live:broadcaster_ready', onBroadcasterReady);
    socket.on('webrtc:offer', onOffer);
    socket.on('webrtc:answer', onAnswer);
    socket.on('webrtc:ice-candidate', onIce);
    socket.on('live:viewer_count', onViewerCount);
    socket.on('live:user_joined', onUserJoined);
    socket.on('live:cohost_request', onCoHostRequest);
    socket.on('live:cohost_invite', onCoHostInvite);
    socket.on('live:cohosts_updated', onCoHostsUpdated);
    socket.on('live:comment', onComment);
    socket.on('live:heart', onHeart);
    socket.on('gift:received', onGift);
    socket.on('pk:state', onPkState);
    socket.on('pk:invite', onPkInvite);
    socket.on('live:ended', onEnded);

    return () => {
      socket.emit('live:leave', roomId);
      socket.off('live:viewer_ready', onViewerReady);
      socket.off('live:broadcaster_ready', onBroadcasterReady);
      socket.off('webrtc:offer', onOffer);
      socket.off('webrtc:answer', onAnswer);
      socket.off('webrtc:ice-candidate', onIce);
      socket.off('live:viewer_count', onViewerCount);
      socket.off('live:user_joined', onUserJoined);
      socket.off('live:cohost_request', onCoHostRequest);
      socket.off('live:cohost_invite', onCoHostInvite);
      socket.off('live:cohosts_updated', onCoHostsUpdated);
      socket.off('live:comment', onComment);
      socket.off('live:heart', onHeart);
      socket.off('gift:received', onGift);
      socket.off('pk:state', onPkState);
      socket.off('pk:invite', onPkInvite);
      socket.off('live:ended', onEnded);
    };
  }, [socket, roomId, reduceEffects, user?.id]);

  // Search users to invite onto LIVE stage
  useEffect(() => {
    if (!guestsSheetOpen || !inviteQuery.trim()) {
      setInviteResults([]);
      return;
    }
    const t = setTimeout(() => {
      apiRequest<{ users: UserSummary[] }>(`/search?q=${encodeURIComponent(inviteQuery.trim())}`)
        .then((res) => setInviteResults(res.users.filter((u) => u.id !== user?.id)))
        .catch(() => {});
    }, 240);
    return () => clearTimeout(t);
  }, [inviteQuery, guestsSheetOpen]);

  const openPkSheet = async () => {
    setPkSheetOpen(true);
    try {
      const res = await apiRequest<{ rooms: LiveRoomItem[] }>('/live', { skipDedup: true });
      setOtherLiveRooms(res.rooms.filter((r) => r.id !== roomId));
    } catch {
      setOtherLiveRooms([]);
    }
  };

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

  const sendQuickGiftCombo = async () => {
    if (!quickGift || !room || !user) {
      if (!user) navigate('/auth');
      return;
    }
    const targetId = giftTarget?.id || room.host.id;
    try {
      const res = await apiRequest<{ coinBalance: number }>('/gifts/send', {
        method: 'POST',
        body: JSON.stringify({
          idempotencyKey: generateIdempotencyKey('qgift'),
          giftId: quickGift.id,
          recipientId: targetId,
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

  const startCrossRoomPk = async (roomBId?: string) => {
    if (!roomId) return;
    try {
      const res = await apiRequest<{ pk: PkBattleState }>('/pk/invite', {
        method: 'POST',
        body: JSON.stringify({ roomAId: roomId, roomBId, mode: pkMode, durationSec: pkDuration }),
      });
      setPk(res.pk);
      setPkSheetOpen(false);
      setShowVictoryOverlay(false);
      showToast(`Đã gửi lời mời PK (${pkMode}) tới ${res.pk.teamB.host.displayName}!`, 'success');
    } catch (err: any) {
      showToast(err.message || 'Không thể ghép PK lúc này', 'error');
    }
  };

  const startInRoomPk = async (opponentUserId: string) => {
    if (!roomId) return;
    try {
      const res = await apiRequest<{ pk: PkBattleState }>('/pk/in-room', {
        method: 'POST',
        body: JSON.stringify({ roomId, opponentUserId, mode: pkMode, durationSec: pkDuration }),
      });
      setPk(res.pk);
      setPkSheetOpen(false);
      setShowVictoryOverlay(false);
      showToast('Trận đấu PK trong phòng đã bắt đầu!', 'success');
    } catch (err: any) {
      showToast(err.message || 'Không thể mở PK trong phòng', 'error');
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

  const requestJoinStage = async () => {
    if (!roomId || !user) {
      navigate('/auth');
      return;
    }
    try {
      await apiRequest(`/live/${roomId}/cohost/request`, { method: 'POST' });
      showToast('Đã gửi yêu cầu lên sóng LIVE tới chủ phòng!', 'success');
    } catch (err: any) {
      showToast(err.message || 'Gửi yêu cầu thất bại', 'error');
    }
  };

  const approveGuest = async (targetUserId: string) => {
    if (!roomId) return;
    try {
      const res = await apiRequest<{ coHosts: UserSummary[] }>(`/live/${roomId}/cohost/accept`, {
        method: 'POST',
        body: JSON.stringify({ targetUserId }),
      });
      setRoom((r) => (r ? { ...r, coHosts: res.coHosts } : r));
      setCoHostRequests((prev) => prev.filter((u) => u.id !== targetUserId));
      showToast('Đã mời khách lên sóng LIVE!', 'success');
    } catch (err: any) {
      showToast(err.message || 'Không thể duyệt khách', 'error');
    }
  };

  const inviteUserToStage = async (targetUserId: string) => {
    if (!roomId) return;
    try {
      await apiRequest(`/live/${roomId}/cohost/invite`, {
        method: 'POST',
        body: JSON.stringify({ targetUserId }),
      });
      showToast('Đã gửi lời mời lên sóng!', 'success');
    } catch (err: any) {
      showToast(err.message || 'Mời thất bại', 'error');
    }
  };

  const removeGuest = async (targetUserId: string) => {
    if (!roomId) return;
    try {
      const res = await apiRequest<{ coHosts: UserSummary[] }>(`/live/${roomId}/cohost/${targetUserId}`, {
        method: 'DELETE',
      });
      setRoom((r) => (r ? { ...r, coHosts: res.coHosts } : r));
      showToast('Đã cập nhật danh sách khách mời');
    } catch {
      showToast('Thao tác thất bại', 'error');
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
        <PkDareWheelModal
        open={showDareWheel}
        onClose={() => setShowDareWheel(false)}
        onResult={(dare) => {
          if (room && user) {
            apiRequest(`/live/${room.id}/comments`, {
              method: 'POST',
              body: JSON.stringify({ content: `🎡 Kết quả Vòng Quay Hình Phạt PK: ${dare}` }),
            }).catch(() => {});
          }
        }}
      />
    </AppShell>
    );
  }

  // Build Multi-Tile Stage list (Host + Active Co-Hosts + Cross-Room PK Opponent)
  const stageParticipants: Array<{ user: UserSummary; badge: string; isSelf: boolean }> = [
    { user: room.host, badge: 'HOST', isSelf: user?.id === room.host.id },
    ...room.coHosts.map((ch) => ({ user: ch, badge: 'KHÁCH MỜI', isSelf: user?.id === ch.id })),
  ];
  if (pk) {
    const opp = pk.teamB.host.id === room.host.id ? pk.teamA.host : pk.teamB.host;
    if (!stageParticipants.some((p) => p.user.id === opp.id)) {
      stageParticipants.push({ user: opp, badge: 'ĐỐI THỦ PK', isSelf: user?.id === opp.id });
    }
  }

  const gridCols = stageParticipants.length === 1 ? 'grid-cols-1' : 'grid-cols-2';

  return (
    <AppShell hideHeader hideBottomNav>
      <div ref={stageRef} className="relative flex-1 bg-[#101218] text-white flex flex-col min-h-[100dvh] overflow-hidden">
        {/* Top Overlay Bar */}
        <div className="z-20 flex items-center justify-between px-3 py-2.5 bg-gradient-to-b from-black/85 to-transparent">
          <div className="flex items-center gap-2 bg-black/55 rounded-full pr-3 pl-1 py-1 border border-white/10">
            <Avatar src={room.host.avatarUrl} name={room.host.displayName} size="sm" verified={room.host.verified} />
            <div className="leading-tight">
              <div className="text-[14px] font-bold">{room.host.displayName}</div>
              <div className="text-[11px] text-white/75 flex items-center gap-1.5 font-mono-num">
                <span className="inline-flex items-center gap-1">
                  <Eye className="w-3 h-3 text-[#C88B2B]" /> {room.viewerCount}
                </span>
                {room.coHosts.length > 0 && (
                  <span className="text-[#68BD80]">· {stageParticipants.length} trên sóng</span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {isCoHost && !isHost && (
              <Button size="sm" variant="secondary" onClick={() => removeGuest(user!.id)}>
                Xuống ghế
              </Button>
            )}
            <button
              type="button"
              onClick={() => setReduceEffects((v) => !v)}
              className="px-2.5 min-h-[36px] rounded-full bg-black/55 border border-white/10 text-[12px] font-semibold cursor-pointer"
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
                className="touch-target rounded-full bg-black/55 text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        {/* Camera HTTP Notice if needed */}
        {cameraError && isBroadcaster && (
          <div className="z-20 mx-3 mb-2 px-3 py-1.5 rounded-lg bg-[#C88B2B]/20 border border-[#C88B2B]/40 text-[#C88B2B] text-[12px] font-semibold">
            ⚠️ {cameraError}
          </div>
        )}

        {/* Incoming PK Invite Banner */}
        {incomingPkInvite && (
          <div className="z-30 mx-3 mb-2 p-3 rounded-xl bg-gradient-to-r from-[#F0445D] to-[#1D7861] text-white flex items-center justify-between gap-2 shadow-lg">
            <div className="text-[14px] font-bold">
              ⚔️ {incomingPkInvite.teamA.host.displayName} mời bạn đấu PK ({incomingPkInvite.mode}, {incomingPkInvite.durationSec}s)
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

        {/* Incoming Host Invite to Join Stage */}
        {incomingCoHostInvite && (
          <div className="z-30 mx-3 mb-2 p-3 rounded-xl bg-[#181B24] border border-[#68BD80]/60 text-white flex items-center justify-between gap-2 shadow-xl">
            <div className="text-[14px] font-bold">
              🎤 {incomingCoHostInvite.host.displayName} mời bạn lên sóng LIVE cùng!
            </div>
            <div className="flex gap-1.5">
              <Button
                size="sm"
                variant="success"
                onClick={async () => {
                  await apiRequest(`/live/${roomId}/cohost/accept`, { method: 'POST', body: JSON.stringify({}) });
                  setIncomingCoHostInvite(null);
                  showToast('Bạn đã lên sóng LIVE!', 'success');
                }}
              >
                Lên sóng
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setIncomingCoHostInvite(null)}>
                Từ chối
              </Button>
            </div>
          </div>
        )}

        {/* Active PK Progress Bar */}
        {pk && <PKProgressBar pk={pk} />}

        {/* TikTok Multi-Guest / Multi-PK Video Grid (1 to 4 Live Tiles) */}
        <div className={`relative flex-1 grid ${gridCols} gap-[2px] bg-black`}>
          {stageParticipants.map((p) => {
            const remote = remoteStreams[p.user.id];
            const isSelectedGiftTarget = giftTarget?.id === p.user.id;
            return (
              <div
                key={p.user.id}
                onClick={() => {
                  if (user?.id !== p.user.id) setGiftTarget({ id: p.user.id, name: p.user.displayName });
                }}
                className={`relative flex flex-col items-center justify-center bg-[#181B24] overflow-hidden cursor-pointer ${
                  isSelectedGiftTarget && stageParticipants.length > 1 ? 'ring-2 ring-inset ring-[#C88B2B]' : ''
                }`}
              >
                {p.isSelf ? (
                  <video ref={localVideoRef} autoPlay muted playsInline className="w-full h-full object-cover" />
                ) : remote ? (
                  <RemoteVideoTile stream={remote} />
                ) : (
                  <div className="flex flex-col items-center justify-center p-4 text-center">
                    <Avatar src={p.user.avatarUrl} name={p.user.displayName} size={stageParticipants.length > 2 ? 'lg' : 'xl'} />
                    <div className="mt-2.5 text-[15px] font-bold">{p.user.displayName}</div>
                    <div className="text-[12px] text-white/65 mt-0.5">
                      {room.status === 'live' ? 'Đang chờ luồng WebRTC...' : 'Đã kết thúc'}
                    </div>
                  </div>
                )}

                {/* Tile Overlay Name & Role */}
                <div className="absolute left-2 bottom-2 flex items-center gap-1.5 px-2 py-1 rounded-lg bg-black/65 backdrop-blur-xs text-[12px] font-bold">
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] ${
                      p.badge === 'HOST'
                        ? 'bg-[#F0445D] text-white'
                        : p.badge === 'ĐỐI THỦ PK'
                          ? 'bg-[#38BDF8] text-black'
                          : 'bg-[#68BD80] text-black'
                    }`}
                  >
                    {p.badge}
                  </span>
                  <span className="truncate max-w-[110px]">{p.user.displayName}</span>
                </div>

                {/* Host remove guest button */}
                {isHost && p.badge === 'KHÁCH MỜI' && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeGuest(p.user.id);
                    }}
                    aria-label="Mời xuống ghế"
                    className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/70 text-[#F0445D] flex items-center justify-center cursor-pointer"
                  >
                    <UserMinus className="w-4 h-4" />
                  </button>
                )}
              </div>
            );
          })}

          {/* Gift Animation Banners */}
          <div className="absolute left-3 top-4 z-20 space-y-2 pointer-events-none">
            {giftBanners.map((b) => (
              <div
                key={b.id}
                className="px-3.5 py-2 rounded-full bg-black/80 border border-[#C88B2B]/60 flex items-center gap-2 text-white shadow-lg"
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
              className="absolute right-4 top-6 z-30 px-4 py-2 rounded-2xl bg-gradient-to-r from-[#F0445D] to-[#C88B2B] text-white font-black text-[18px] shadow-2xl pointer-events-none font-mono-num"
            >
              {quickGift.icon} COMBO ×{comboCount}
            </div>
          )}

          {/* PK Victory / Draw Overlay */}
          {showVictoryOverlay && pk && pk.state === 'COMPLETED' && (
            <div className="absolute inset-0 z-30 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="w-full max-w-[380px] rounded-2xl bg-[#181B24] border border-[#C88B2B]/50 p-5 text-center space-y-4 shadow-2xl">
                <Trophy className="w-12 h-12 text-[#C88B2B] mx-auto" />
                <div>
                  <div className="text-[12px] uppercase tracking-widest text-[#C88B2B] font-extrabold">Kết quả trận PK</div>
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

        {/* VIP Entrance Banner */}
        {entranceBanner && (
          <div className="px-3 py-1.5 bg-gradient-to-r from-[#F0445D]/25 via-[#C88B2B]/15 to-transparent border-t border-white/10 text-[13px] font-bold flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-[#C88B2B] shrink-0" />
            <span className="truncate">{entranceBanner}</span>
          </div>
        )}

        {/* Live Red Envelope + Mystery Box + PK Dare Wheel Bar */}
        {room && (
          <div className="px-3 py-1.5 bg-black/55 border-t border-white/10 flex items-center gap-2 overflow-x-auto no-scrollbar">
            <RedEnvelopeBar scopeType="live" scopeId={room.id} compact />
            <MysteryBoxButton roomId={room.id} recipientId={room.host.id} />
            <button
              type="button"
              onClick={() => setShowDareWheel(true)}
              className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#176451] text-white text-[12px] font-extrabold shadow cursor-pointer pressable"
            >
              🎡 Hình phạt PK
            </button>
          </div>
        )}

        {/* Live Comments Feed (shows Lv + Crown badge next to username, no VIP/Top spam) */}
        <div className="max-h-[168px] overflow-y-auto px-3 py-2 space-y-1.5 bg-black/65">
          {comments.map((c) => (
            <div key={c.id} className="text-[14px] leading-snug flex items-center flex-wrap gap-1">
              <CrownBadge
                userLevel={c.user.userLevel || 1}
                showLevel
                crownLevel={c.user.crownLevel}
                enabled={c.user.crownEnabled}
                compact
              />
              <span className="font-bold text-[#F5D77E] mr-1">{c.user.displayName}:</span>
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
              className="touch-target rounded-full bg-[#F0445D] text-white cursor-pointer"
            >
              <Send className="w-5 h-5" />
            </button>
          </form>

          {isBroadcaster && (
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
                {micOn ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5 text-[#F0445D]" />}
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
                {camOn ? <Camera className="w-5 h-5" /> : <CameraOff className="w-5 h-5 text-[#F0445D]" />}
              </button>
            </>
          )}

          {isHost ? (
            <>
              <button
                type="button"
                onClick={() => setGuestsSheetOpen(true)}
                aria-label="Khách mời lên LIVE"
                className="relative touch-target rounded-full bg-white/15 text-white cursor-pointer"
              >
                <Users className="w-5 h-5" />
                {coHostRequests.length > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 w-5 h-5 rounded-full bg-[#68BD80] text-black text-[11px] font-black flex items-center justify-center">
                    {coHostRequests.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={openPkSheet}
                aria-label="Mở đấu PK"
                className="touch-target rounded-full bg-gradient-to-r from-[#F0445D] to-[#C88B2B] text-white cursor-pointer"
              >
                <Swords className="w-5 h-5" />
              </button>
            </>
          ) : (
            <>
              {!isCoHost && (
                <button
                  type="button"
                  onClick={requestJoinStage}
                  aria-label="Xin lên sóng LIVE"
                  title="Xin lên sóng LIVE cùng Host"
                  className="touch-target rounded-full bg-[#68BD80]/20 border border-[#68BD80]/50 text-[#68BD80] cursor-pointer pressable"
                >
                  <UserPlus className="w-5 h-5" />
                </button>
              )}
              {quickGift && (
                <button
                  type="button"
                  onClick={sendQuickGiftCombo}
                  aria-label={`Tặng nhanh ${quickGift.name}`}
                  className="touch-target rounded-full bg-white/15 hover:bg-[#F0445D]/30 text-[22px] cursor-pointer pressable"
                >
                  {quickGift.icon}
                </button>
              )}
              <button
                type="button"
                onClick={() => setGiftOpen(true)}
                aria-label="Tặng quà"
                data-testid="open-gift-panel"
                className="touch-target rounded-full bg-[#C88B2B] text-black cursor-pointer pressable"
              >
                <Gift className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={sendHeart}
                aria-label="Thả tim"
                className="touch-target rounded-full bg-[#F0445D] text-white cursor-pointer pressable"
              >
                <Heart className="w-5 h-5 fill-white" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Multi-Guest Management Sheet (Host: Approve requests, Invite users, Remove guests) */}
      <BottomSheet open={guestsSheetOpen} onClose={() => setGuestsSheetOpen(false)} title="Khách mời lên sóng LIVE (Tối đa 4 người)">
        <div className="space-y-4">
          {coHostRequests.length > 0 && (
            <div className="space-y-2">
              <div className="text-[14px] font-bold text-[#68BD80]">Yêu cầu xin lên sóng ({coHostRequests.length})</div>
              {coHostRequests.map((u) => (
                <div key={u.id} className="flex items-center justify-between p-2.5 rounded-xl vtop-surface-2">
                  <div className="flex items-center gap-2.5">
                    <Avatar src={u.avatarUrl} name={u.displayName} size="sm" />
                    <span className="text-[15px] font-bold">{u.displayName}</span>
                  </div>
                  <div className="flex gap-1.5">
                    <Button size="sm" variant="success" onClick={() => approveGuest(u.id)}>
                      Duyệt
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setCoHostRequests((prev) => prev.filter((x) => x.id !== u.id))}
                    >
                      Bỏ qua
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {room.coHosts.length > 0 && (
            <div className="space-y-2">
              <div className="text-[14px] font-bold">Đang trên sóng ({room.coHosts.length}/3)</div>
              {room.coHosts.map((c) => (
                <div key={c.id} className="flex items-center justify-between p-2.5 rounded-xl vtop-surface-2">
                  <div className="flex items-center gap-2.5">
                    <Avatar src={c.avatarUrl} name={c.displayName} size="sm" />
                    <span className="text-[15px] font-bold">{c.displayName}</span>
                  </div>
                  <Button size="sm" variant="danger" onClick={() => removeGuest(c.id)}>
                    Mời xuống
                  </Button>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-2">
            <Input
              label="Mời người dùng lên LIVE"
              placeholder="Nhập tên hoặc @username để mời..."
              value={inviteQuery}
              onChange={(e) => setInviteQuery(e.target.value)}
            />
            {inviteResults.map((u) => (
              <div key={u.id} className="flex items-center justify-between p-2.5 rounded-xl vtop-surface-2">
                <div className="flex items-center gap-2.5">
                  <Avatar src={u.avatarUrl} name={u.displayName} size="sm" />
                  <div>
                    <div className="text-[14px] font-bold">{u.displayName}</div>
                    <div className="text-[12px] vtop-muted">@{u.username}</div>
                  </div>
                </div>
                <Button size="sm" onClick={() => inviteUserToStage(u.id)}>
                  Mời lên LIVE
                </Button>
              </div>
            ))}
          </div>
        </div>
      </BottomSheet>

      {/* Multi-PK Setup Sheet (1v1, 2v2 Team, or In-Room Multi-Guest PK) */}
      <BottomSheet open={pkSheetOpen} onClose={() => setPkSheetOpen(false)} title="Thiết lập trận đấu PK">
        <div className="space-y-4">
          <div>
            <div className="text-[14px] font-bold mb-2">Chế độ PK</div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['1v1', 'PK 1v1'],
                  ['2v2', 'PK 2v2'],
                  ['team', 'PK Đội / Phòng'],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPkMode(m)}
                  className={`min-h-[44px] rounded-xl font-bold text-[14px] border cursor-pointer ${
                    pkMode === m ? 'border-[#F0445D] bg-[#F0445D]/15 text-[#F0445D]' : 'vtop-border vtop-surface-2'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-[14px] font-bold mb-2">Thời lượng</div>
            <div className="grid grid-cols-3 gap-2">
              {[
                [60, '1 phút'],
                [180, '3 phút'],
                [300, '5 phút'],
              ].map(([sec, label]) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setPkDuration(Number(sec))}
                  className={`min-h-[42px] rounded-xl font-bold text-[14px] border cursor-pointer ${
                    pkDuration === sec ? 'border-[#C88B2B] bg-[#C88B2B]/15 text-[#C88B2B]' : 'vtop-border vtop-surface-2'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Option A: In-Room PK with Co-Hosts on stage */}
          {room.coHosts.length > 0 && (
            <div className="space-y-2">
              <div className="text-[14px] font-bold text-[#68BD80]">PK ngay với khách mời trong phòng</div>
              {room.coHosts.map((ch) => (
                <div key={ch.id} className="flex items-center justify-between p-2.5 rounded-xl vtop-surface-2">
                  <div className="flex items-center gap-2.5">
                    <Avatar src={ch.avatarUrl} name={ch.displayName} size="sm" />
                    <span className="text-[14px] font-bold">{ch.displayName}</span>
                  </div>
                  <Button size="sm" variant="primary" onClick={() => startInRoomPk(ch.id)}>
                    Đấu PK ngay
                  </Button>
                </div>
              ))}
            </div>
          )}

          {/* Option B: Cross-Room PK with other live streamers */}
          <div className="space-y-2">
            <div className="text-[14px] font-bold">Ghép PK với Streamer đang LIVE khác</div>
            <Button fullWidth variant="primary" onClick={() => startCrossRoomPk()}>
              <Swords className="w-4 h-4" /> Ghép ngẫu nhiên (Matchmaking)
            </Button>
            {otherLiveRooms.map((r) => (
              <div key={r.id} className="flex items-center justify-between p-2.5 rounded-xl vtop-surface-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar src={r.host.avatarUrl} name={r.host.displayName} size="sm" />
                  <div className="min-w-0">
                    <div className="text-[14px] font-bold truncate">{r.host.displayName}</div>
                    <div className="text-[12px] vtop-muted truncate">{r.title}</div>
                  </div>
                </div>
                <Button size="sm" variant="secondary" onClick={() => startCrossRoomPk(r.id)}>
                  Mời PK
                </Button>
              </div>
            ))}
          </div>
        </div>
      </BottomSheet>

      <GiftPanel
        open={giftOpen}
        onClose={() => setGiftOpen(false)}
        recipientId={giftTarget?.id || room.host.id}
        recipientName={giftTarget?.name || room.host.displayName}
        roomId={room.id}
      />
      <PkDareWheelModal
        open={showDareWheel}
        onClose={() => setShowDareWheel(false)}
        onResult={(dare) => {
          if (room && user) {
            apiRequest(`/live/${room.id}/comments`, {
              method: 'POST',
              body: JSON.stringify({ content: `🎡 Kết quả Vòng Quay Hình Phạt PK: ${dare}` }),
            }).catch(() => {});
          }
        }}
      />
    </AppShell>
  );
}
