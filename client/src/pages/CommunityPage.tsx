import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Calendar, Flag, Headphones, Mic, MicOff, Plus, Radio, Users, Volume2 } from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { Avatar, BottomSheet, Button, EmptyState, Input, LoadingIndicator, Tabs, TextArea } from '../components/ui';
import { apiRequest } from '../lib/api';
import { getIceConfig, stopMediaStream } from '../lib/webrtc';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';

export function CommunityPage() {
  const { user } = useAuth();
  const { socket } = useSocket();
  const { showToast } = useToast();
  const [tab, setTab] = useState<'voice' | 'groups' | 'pages' | 'events'>('voice');
  const [lounges, setLounges] = useState<any[]>([]);
  const [groups, setGroups] = useState<any[]>([]);
  const [pages, setPages] = useState<any[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [startsAt, setStartsAt] = useState('');

  // WebRTC P2P Mesh Audio State for 24/7 Voice Lounges
  const [activeLoungeId, setActiveLoungeId] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [connectedPeers, setConnectedPeers] = useState<string[]>([]);
  const activeLoungeIdRef = useRef<string | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const peerConnsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const remoteAudiosRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());

  const syncConnectedPeers = useCallback(() => {
    const connected: string[] = [];
    for (const [peerId, pc] of peerConnsRef.current.entries()) {
      if (
        pc.connectionState === 'connected' ||
        pc.iceConnectionState === 'connected' ||
        pc.iceConnectionState === 'completed'
      ) {
        connected.push(peerId);
      }
    }
    setConnectedPeers(connected);
  }, []);

  const closePeer = useCallback(
    (peerId: string) => {
      const pc = peerConnsRef.current.get(peerId);
      if (pc) {
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.onconnectionstatechange = null;
        pc.oniceconnectionstatechange = null;
        pc.close();
        peerConnsRef.current.delete(peerId);
      }
      const audio = remoteAudiosRef.current.get(peerId);
      if (audio) {
        audio.pause();
        audio.srcObject = null;
        audio.remove();
        remoteAudiosRef.current.delete(peerId);
      }
      pendingIceRef.current.delete(peerId);
      syncConnectedPeers();
    },
    [syncConnectedPeers]
  );

  const cleanupAllVoice = useCallback(() => {
    for (const peerId of Array.from(peerConnsRef.current.keys())) {
      closePeer(peerId);
    }
    stopMediaStream(localStreamRef.current);
    localStreamRef.current = null;
    activeLoungeIdRef.current = null;
    setActiveLoungeId(null);
    setIsMuted(false);
    setConnectedPeers([]);
  }, [closePeer]);

  const createPeerConnection = useCallback(
    async (peerId: string, loungeId: string): Promise<RTCPeerConnection> => {
      closePeer(peerId);
      const iceConfig = await getIceConfig();
      const pc = new RTCPeerConnection(iceConfig);
      peerConnsRef.current.set(peerId, pc);

      if (localStreamRef.current && localStreamRef.current.getAudioTracks().length > 0) {
        for (const track of localStreamRef.current.getAudioTracks()) {
          pc.addTrack(track, localStreamRef.current);
        }
      } else {
        pc.addTransceiver('audio', { direction: 'recvonly' });
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate && socket) {
          socket.emit('voice:signal', {
            targetUserId: peerId,
            loungeId,
            type: 'ice',
            data: ev.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (ev) => {
        const stream = ev.streams[0] || new MediaStream([ev.track]);
        let audio = remoteAudiosRef.current.get(peerId);
        if (!audio) {
          audio = document.createElement('audio');
          audio.autoplay = true;
          audio.setAttribute('playsinline', 'true');
          audio.dataset.vtopVoicePeer = peerId;
          audio.style.display = 'none';
          document.body.appendChild(audio);
          remoteAudiosRef.current.set(peerId, audio);
        }
        audio.srcObject = stream;
        audio.play().catch(() => {});
      };

      pc.onconnectionstatechange = () => {
        syncConnectedPeers();
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          closePeer(peerId);
        }
      };

      pc.oniceconnectionstatechange = () => {
        syncConnectedPeers();
      };

      return pc;
    },
    [closePeer, socket, syncConnectedPeers]
  );

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [v, g, p, e] = await Promise.all([
        apiRequest<{ lounges: any[] }>('/engagement/voice-lounges', { skipDedup: true }).catch(() => ({ lounges: [] })),
        apiRequest<{ groups: any[] }>('/community/groups', { skipDedup: true }),
        apiRequest<{ pages: any[] }>('/community/pages', { skipDedup: true }),
        apiRequest<{ events: any[] }>('/community/events', { skipDedup: true }),
      ]);
      setLounges(v.lounges);
      setGroups(g.groups);
      setPages(p.pages);
      setEvents(e.events);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    load(false);
    if (!socket) return;
    const onVoiceUpdate = () => load(true);
    const onCommunityUpdate = () => load(true);

    const onPeerJoined = async (payload: { loungeId: string; userId: string; displayName: string }) => {
      if (!payload?.loungeId || payload.loungeId !== activeLoungeIdRef.current) return;
      if (payload.userId === user?.id) return;
      try {
        const pc = await createPeerConnection(payload.userId, payload.loungeId);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socket.emit('voice:signal', {
          targetUserId: payload.userId,
          loungeId: payload.loungeId,
          type: 'offer',
          data: offer,
        });
      } catch {
        // Ignore transient WebRTC negotiation error
      }
    };

    const onPeerLeft = (payload: { loungeId: string; userId: string }) => {
      if (!payload?.userId) return;
      closePeer(payload.userId);
    };

    const onVoiceSignal = async (payload: {
      fromUserId: string;
      loungeId: string;
      type: 'offer' | 'answer' | 'ice';
      data: any;
    }) => {
      if (!payload?.loungeId || payload.loungeId !== activeLoungeIdRef.current) return;
      if (payload.fromUserId === user?.id) return;
      try {
        if (payload.type === 'offer') {
          const pc = await createPeerConnection(payload.fromUserId, payload.loungeId);
          await pc.setRemoteDescription(new RTCSessionDescription(payload.data));
          const queued = pendingIceRef.current.get(payload.fromUserId) || [];
          for (const c of queued) {
            await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
          }
          pendingIceRef.current.delete(payload.fromUserId);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          socket.emit('voice:signal', {
            targetUserId: payload.fromUserId,
            loungeId: payload.loungeId,
            type: 'answer',
            data: answer,
          });
        } else if (payload.type === 'answer') {
          const pc = peerConnsRef.current.get(payload.fromUserId);
          if (pc && pc.signalingState !== 'stable') {
            await pc.setRemoteDescription(new RTCSessionDescription(payload.data));
            const queued = pendingIceRef.current.get(payload.fromUserId) || [];
            for (const c of queued) {
              await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
            }
            pendingIceRef.current.delete(payload.fromUserId);
          }
        } else if (payload.type === 'ice' && payload.data) {
          const pc = peerConnsRef.current.get(payload.fromUserId);
          if (pc && pc.remoteDescription) {
            await pc.addIceCandidate(new RTCIceCandidate(payload.data)).catch(() => {});
          } else {
            const list = pendingIceRef.current.get(payload.fromUserId) || [];
            list.push(payload.data);
            pendingIceRef.current.set(payload.fromUserId, list);
          }
        }
      } catch {
        // Ignore malformed or out-of-order signaling
      }
    };

    socket.on('voice:lounges_updated', onVoiceUpdate);
    socket.on('community:updated', onCommunityUpdate);
    socket.on('voice:peer_joined', onPeerJoined);
    socket.on('voice:peer_left', onPeerLeft);
    socket.on('voice:signal', onVoiceSignal);
    return () => {
      socket.off('voice:lounges_updated', onVoiceUpdate);
      socket.off('community:updated', onCommunityUpdate);
      socket.off('voice:peer_joined', onPeerJoined);
      socket.off('voice:peer_left', onPeerLeft);
      socket.off('voice:signal', onVoiceSignal);
    };
  }, [socket, user?.id, createPeerConnection, closePeer]);

  // Cleanup WebRTC on unmount
  useEffect(() => {
    return () => {
      if (activeLoungeIdRef.current && socket) {
        socket.emit('voice:leave', { loungeId: activeLoungeIdRef.current });
      }
      cleanupAllVoice();
    };
  }, [cleanupAllVoice, socket]);

  const handleToggleVoiceLounge = async (lounge: any) => {
    if (lounge.joinedByMe || activeLoungeId === lounge.id) {
      if (socket) socket.emit('voice:leave', { loungeId: lounge.id });
      cleanupAllVoice();
      await apiRequest(`/engagement/voice-lounges/${lounge.id}/leave`, { method: 'POST' });
      showToast(`Đã rời ${lounge.name}`, 'success');
      load(true);
      return;
    }

    if (activeLoungeId && socket) {
      socket.emit('voice:leave', { loungeId: activeLoungeId });
    }
    cleanupAllVoice();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      localStreamRef.current = stream;
    } catch {
      showToast('Không truy cập được micro — bạn đang vào chế độ chỉ nghe', 'info');
    }

    await apiRequest(`/engagement/voice-lounges/${lounge.id}/join`, { method: 'POST' });
    activeLoungeIdRef.current = lounge.id;
    setActiveLoungeId(lounge.id);
    setIsMuted(false);
    if (socket) {
      socket.emit('voice:join', { loungeId: lounge.id });
    }
    showToast(`🎧 Đã kết nối phòng thoại ${lounge.name}!`, 'success');
    load(true);
  };

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getAudioTracks()) {
        track.enabled = !nextMuted;
      }
    }
    if (socket && activeLoungeIdRef.current) {
      socket.emit('voice:mute', { loungeId: activeLoungeIdRef.current, isMuted: nextMuted });
    }
  };

  const handleCreate = async () => {
    if (!name.trim()) return;
    if (tab === 'voice') {
      await apiRequest('/engagement/voice-lounges', { method: 'POST', body: JSON.stringify({ name, topic: desc || 'Trò chuyện tự do' }) });
    } else if (tab === 'groups') {
      await apiRequest('/community/groups', { method: 'POST', body: JSON.stringify({ name, description: desc }) });
    } else if (tab === 'pages') {
      await apiRequest('/community/pages', { method: 'POST', body: JSON.stringify({ name, description: desc }) });
    } else {
      await apiRequest('/community/events', {
        method: 'POST',
        body: JSON.stringify({ title: name, description: desc, startsAt: startsAt || new Date(Date.now() + 86400_000).toISOString() }),
      });
    }
    setShowCreate(false);
    setName('');
    setDesc('');
    showToast('Tạo thành công!', 'success');
    load(true);
  };

  return (
    <AppShell>
      <div className="vtop-surface px-4 pt-3 pb-2 flex items-center justify-between">
        <h1 className="text-[22px] font-bold">Cộng đồng</h1>
        {user && (
          <Button size="sm" onClick={() => setShowCreate(true)}>
            <Plus className="w-4 h-4" /> Tạo mới
          </Button>
        )}
      </div>

      <Tabs
        tabs={[
          { id: 'voice', label: '🎧 Phòng Thoại', count: lounges.length },
          { id: 'groups', label: 'Nhóm', count: groups.length },
          { id: 'pages', label: 'Fanpage', count: pages.length },
          { id: 'events', label: 'Sự kiện', count: events.length },
        ]}
        activeId={tab}
        onChange={(id) => setTab(id as any)}
      />

      {loading ? (
        <LoadingIndicator />
      ) : (
        <div className="p-3 space-y-2.5">
          {tab === 'voice' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {lounges.map((l) => {
                const isJoined = Boolean(l.joinedByMe || activeLoungeId === l.id);
                return (
                  <div
                    key={l.id}
                    data-testid={`voice-lounge-${l.id}`}
                    className={`vtop-elevated rounded-[22px] p-4 flex flex-col justify-between gap-3 ${
                      isJoined ? 'ring-2 ring-[#176451]' : ''
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <span className="w-11 h-11 rounded-2xl bg-[#EAF3E9] dark:bg-[#173026] text-[22px] flex items-center justify-center shrink-0">
                        {l.emoji}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-[15.5px] font-extrabold flex items-center gap-1.5">
                          <span className="truncate">{l.name}</span>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EAF3E9] text-[#176451] text-[10.5px] font-bold shrink-0">
                            <Headphones className="w-3 h-3" /> {l.members.length}
                          </span>
                        </div>
                        <div className="text-[12.5px] vtop-muted mt-0.5 line-clamp-2">{l.topic}</div>
                      </div>
                    </div>

                    {/* Seated members in Voice Lounge (Discord-style) */}
                    <div className="flex items-center gap-2 min-h-[34px] flex-wrap">
                      {l.members.length === 0 ? (
                        <span className="text-[12px] vtop-muted">Phòng đang mở 24/7 — vào ngồi nói chuyện ngay!</span>
                      ) : (
                        l.members.map((m: any) => (
                          <span
                            key={m.id}
                            className="inline-flex items-center gap-1.5 pr-2.5 pl-1 py-0.5 rounded-full vtop-surface-2 border vtop-border text-[12px] font-bold"
                          >
                            <Avatar src={m.avatarUrl} name={m.displayName} size="xs" isOnline />
                            <span>{m.displayName.split(' ')[0]}</span>
                            {m.isMuted ? (
                              <MicOff className="w-3 h-3 text-[#F0445D]" />
                            ) : (
                              <Mic className="w-3 h-3 text-[#176451]" />
                            )}
                          </span>
                        ))
                      )}
                    </div>

                    {isJoined && (
                      <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[#EAF3E9] dark:bg-[#173026] text-[12px] font-bold text-[#176451] dark:text-[#68BD80]">
                        {connectedPeers.length > 0 ? (
                          <span data-testid="voice-connected-badge" className="inline-flex items-center gap-1.5">
                            <Volume2 className="w-3.5 h-3.5 animate-pulse" />
                            WebRTC Đã kết nối ({connectedPeers.length} người)
                          </span>
                        ) : (
                          <span data-testid="voice-waiting-badge" className="inline-flex items-center gap-1.5">
                            <Radio className="w-3.5 h-3.5 animate-pulse" />
                            {isMuted ? 'Mic đang tắt' : 'Mic sẵn sàng · Đang chờ người vào'}
                          </span>
                        )}
                      </div>
                    )}

                    {user && (
                      <div className="flex items-center gap-2">
                        {isJoined && (
                          <Button
                            size="sm"
                            variant={isMuted ? 'danger' : 'secondary'}
                            data-testid="voice-mute-btn"
                            onClick={handleToggleMute}
                          >
                            {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                            {isMuted ? 'Bật mic' : 'Tắt mic'}
                          </Button>
                        )}
                        <Button
                          size="sm"
                          fullWidth
                          variant={isJoined ? 'secondary' : 'primary'}
                          onClick={() => handleToggleVoiceLounge(l)}
                        >
                          {isJoined ? 'Rời phòng thoại' : '🎧 Vào phòng thoại'}
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {tab === 'groups' &&
            (groups.length === 0 ? (
              <EmptyState title="Chưa có nhóm nào" />
            ) : (
              groups.map((g) => (
                <div key={g.id} className="vtop-surface rounded-xl border vtop-border p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[16px] font-bold flex items-center gap-1.5">
                        <Users className="w-4 h-4 text-[#176451]" /> {g.name}
                      </div>
                      <div className="text-[13px] vtop-muted">{g.privacy === 'private' ? 'Nhóm riêng tư' : 'Nhóm công khai'} · {g.membersCount} thành viên</div>
                    </div>
                    {user && (
                      <Button
                        size="sm"
                        variant={g.myStatus ? 'secondary' : 'primary'}
                        onClick={async () => {
                          if (g.myStatus) await apiRequest(`/community/groups/${g.id}/leave`, { method: 'DELETE' });
                          else await apiRequest(`/community/groups/${g.id}/join`, { method: 'POST' });
                          load(true);
                        }}
                      >
                        {g.myStatus === 'approved' ? 'Đã tham gia' : g.myStatus === 'pending' ? 'Chờ duyệt' : 'Tham gia'}
                      </Button>
                    )}
                  </div>
                  {g.description && <p className="text-[14px] vtop-muted">{g.description}</p>}
                </div>
              ))
            ))}

          {tab === 'pages' &&
            pages.map((p) => (
              <div key={p.id} className="vtop-surface rounded-xl border vtop-border p-3.5 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[16px] font-bold flex items-center gap-1.5">
                    <Flag className="w-4 h-4 text-[#31A24C]" /> {p.name}
                  </div>
                  <div className="text-[13px] vtop-muted">{p.category} · {p.followersCount} người theo dõi</div>
                  {p.description && <p className="text-[14px] vtop-muted mt-1">{p.description}</p>}
                </div>
                {user && (
                  <Button
                    size="sm"
                    variant={p.isFollowing ? 'secondary' : 'primary'}
                    onClick={async () => {
                      await apiRequest(`/community/pages/${p.id}/follow`, { method: 'POST' });
                      load(true);
                    }}
                  >
                    {p.isFollowing ? 'Đang theo dõi' : 'Theo dõi'}
                  </Button>
                )}
              </div>
            ))}

          {tab === 'events' &&
            events.map((ev) => (
              <div key={ev.id} className="vtop-surface rounded-xl border vtop-border p-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[16px] font-bold flex items-center gap-1.5">
                      <Calendar className="w-4 h-4 text-[#F0445D]" /> {ev.title}
                    </div>
                    <div className="text-[13px] vtop-muted">{ev.startsAt} · {ev.goingCount} người tham gia</div>
                  </div>
                  {user && (
                    <Button
                      size="sm"
                      variant={ev.myRsvp === 'going' ? 'success' : 'primary'}
                      onClick={async () => {
                        await apiRequest(`/community/events/${ev.id}/rsvp`, {
                          method: 'POST',
                          body: JSON.stringify({ status: 'going' }),
                        });
                        showToast('Đã đăng ký tham gia sự kiện!', 'success');
                        load(true);
                      }}
                    >
                      {ev.myRsvp === 'going' ? 'Sẽ tham gia' : 'Tham gia'}
                    </Button>
                  )}
                </div>
                {ev.description && <p className="text-[14px] vtop-muted">{ev.description}</p>}
              </div>
            ))}
        </div>
      )}

      <BottomSheet open={showCreate} onClose={() => setShowCreate(false)} title={`Tạo ${tab === 'groups' ? 'Nhóm' : tab === 'pages' ? 'Trang' : 'Sự kiện'}`}>
        <div className="space-y-3">
          <Input label="Tên / Tiêu đề" value={name} onChange={(e) => setName(e.target.value)} />
          <TextArea label="Mô tả" rows={3} value={desc} onChange={(e) => setDesc(e.target.value)} />
          {tab === 'events' && <Input label="Thời gian diễn ra" type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />}
          <Button fullWidth onClick={handleCreate}>
            Tạo ngay
          </Button>
        </div>
      </BottomSheet>
    </AppShell>
  );
}
