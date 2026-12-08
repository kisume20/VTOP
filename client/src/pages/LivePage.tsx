import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CalendarClock, Eye, Radio, Swords, Trophy } from 'lucide-react';
import { LIVE_CATEGORIES, type LiveRoomItem, type PkBattleState } from '@vtop/shared';
import { AppShell } from '../components/layout/AppShell';
import { Avatar, BottomSheet, Button, EmptyState, Input, LoadingIndicator, Switch, Tabs } from '../components/ui';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';

export function LivePage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { socket } = useSocket();
  const { showToast } = useToast();
  const [tab, setTab] = useState<'live' | 'pk'>('live');
  const [category, setCategory] = useState<string>('Tất cả');
  const [rooms, setRooms] = useState<LiveRoomItem[]>([]);
  const [pkHistory, setPkHistory] = useState<PkBattleState[]>([]);
  const [schedules, setSchedules] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [showGoLive, setShowGoLive] = useState(false);
  const [showSchedule, setShowSchedule] = useState(false);
  const [schedTitle, setSchedTitle] = useState('');
  const [schedTime, setSchedTime] = useState('');
  const [title, setTitle] = useState('');
  const [liveCategory, setLiveCategory] = useState<string>(LIVE_CATEGORIES[0]);
  const [followerOnly, setFollowerOnly] = useState(false);
  const [creating, setCreating] = useState(false);

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [liveRes, pkRes, schRes] = await Promise.all([
        apiRequest<{ rooms: LiveRoomItem[] }>(`/live?category=${encodeURIComponent(category)}`, { skipDedup: true }),
        apiRequest<{ battles: PkBattleState[] }>('/pk/history', { skipDedup: true }),
        apiRequest<{ schedules: any[] }>('/engagement/live-schedules', { skipDedup: true }).catch(() => ({ schedules: [] })),
      ]);
      setRooms(liveRes.rooms);
      setPkHistory(pkRes.battles);
      setSchedules(schRes.schedules);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    load(false);
  }, [category]);

  // Realtime LIVE & PK room updates
  useEffect(() => {
    if (!socket) return;
    let timer: number | null = null;
    const onRoomsUpdate = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => load(true), 250);
    };
    socket.on('live:rooms_updated', onRoomsUpdate);
    socket.on('live:schedules_updated', onRoomsUpdate);
    socket.on('rankings:updated', onRoomsUpdate);
    return () => {
      if (timer) window.clearTimeout(timer);
      socket.off('live:rooms_updated', onRoomsUpdate);
      socket.off('live:schedules_updated', onRoomsUpdate);
      socket.off('rankings:updated', onRoomsUpdate);
    };
  }, [socket, category]);

  const startLive = async () => {
    if (!title.trim()) {
      showToast('Vui lòng nhập tiêu đề phòng LIVE', 'error');
      return;
    }
    setCreating(true);
    try {
      const res = await apiRequest<{ room: LiveRoomItem }>('/live', {
        method: 'POST',
        body: JSON.stringify({ title: title.trim(), category: liveCategory, followerOnlyChat: followerOnly }),
      });
      setShowGoLive(false);
      setTitle('');
      navigate(`/live/${res.room.id}`);
    } catch (err: any) {
      showToast(err.message || 'Không thể tạo phòng LIVE', 'error');
    } finally {
      setCreating(false);
    }
  };

  return (
    <AppShell>
      <div className="vtop-surface px-4 pt-3 pb-2 flex items-center justify-between">
        <h1 className="text-[22px] font-bold flex items-center gap-2">
          <Radio className="w-6 h-6 text-[#F0445D]" /> VTOP LIVE
        </h1>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => navigate('/rankings')}>
            <Trophy className="w-4 h-4 text-[#C88B2B]" /> BXH
          </Button>
          {user && (
            <>
              <Button size="sm" variant="secondary" onClick={() => setShowSchedule(true)}>
                <CalendarClock className="w-4 h-4 text-[#176451]" /> Lên lịch
              </Button>
              <Button size="sm" variant="danger" onClick={() => setShowGoLive(true)} data-testid="go-live-btn">
                Phát LIVE
              </Button>
            </>
          )}
        </div>
      </div>

      <Tabs
        tabs={[
          { id: 'live', label: 'Đang phát trực tiếp', count: rooms.length },
          { id: 'pk', label: 'Trận đấu PK', count: pkHistory.length },
        ]}
        activeId={tab}
        onChange={(id) => setTab(id as any)}
      />

      {tab === 'live' && (
        <>
          {schedules.length > 0 && (
            <div className="px-3 pt-3">
              <div className="text-[12.5px] font-extrabold uppercase tracking-wider vtop-muted mb-2 flex items-center gap-1.5">
                <CalendarClock className="w-4 h-4 text-[#176451]" /> Lịch phát LIVE sắp tới
              </div>
              <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
                {schedules.map((s) => (
                  <div
                    key={s.id}
                    className="w-[248px] shrink-0 vtop-elevated rounded-2xl p-3 flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-center gap-2">
                      <Avatar src={s.host.avatarUrl} name={s.host.displayName} size="xs" />
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-bold truncate">{s.title}</div>
                        <div className="text-[11.5px] vtop-muted truncate">
                          {s.host.displayName} · {new Date(s.scheduledAt).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!user) return;
                        const r = await apiRequest<{ reminded: boolean; remindersCount: number }>(
                          `/engagement/live-schedules/${s.id}/remind`,
                          { method: 'POST' },
                        );
                        setSchedules((prev) =>
                          prev.map((x) =>
                            x.id === s.id ? { ...x, remindedByMe: r.reminded, remindersCount: r.remindersCount } : x,
                          ),
                        );
                        showToast(r.reminded ? '🔔 Đã bật nhắc khi Idol lên sóng!' : 'Đã tắt nhắc lịch LIVE', 'success');
                      }}
                      className={`w-full py-1.5 rounded-xl text-[12px] font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition ${
                        s.remindedByMe ? 'bg-[#EAF3E9] text-[#176451]' : 'bg-[#176451] text-white'
                      }`}
                    >
                      <Bell className="w-3.5 h-3.5" />
                      {s.remindedByMe ? `Đã nhắc (${s.remindersCount})` : `Nhắc tôi (${s.remindersCount})`}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="vtop-surface border-b vtop-border px-3 py-2 flex gap-2 overflow-x-auto no-scrollbar">
          {['Tất cả', ...LIVE_CATEGORIES].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`shrink-0 px-3.5 min-h-[38px] rounded-full text-[14px] font-semibold cursor-pointer ${
                category === cat ? 'bg-[#176451] text-white' : 'vtop-surface-2'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
        </>
      )}

      {loading ? (
        <LoadingIndicator />
      ) : tab === 'live' ? (
        rooms.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={<Radio className="w-10 h-10" />}
              title="Hiện chưa có phòng LIVE nào đang phát"
              description="VTOP chỉ hiển thị livestream thật theo thời gian thực. Hãy bắt đầu phòng LIVE của bạn ngay!"
              action={user && <Button variant="danger" onClick={() => setShowGoLive(true)}>Bắt đầu phát LIVE</Button>}
            />
          </div>
        ) : (
          <div className="p-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {rooms.map((room) => (
              <button
                key={room.id}
                type="button"
                onClick={() => navigate(`/live/${room.id}`)}
                className="relative rounded-xl overflow-hidden bg-[#1C1E21] aspect-[3/4] text-left cursor-pointer pressable border vtop-border"
              >
                {room.thumbnailUrl ? (
                  <img src={room.thumbnailUrl} alt={room.title} className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-[#242526]">
                    <Avatar src={room.host.avatarUrl} name={room.host.displayName} size="lg" />
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/30" />
                <div className="absolute top-2 left-2 flex items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded bg-[#F0445D] text-white text-[11px] font-bold">LIVE</span>
                  {room.activePkId && (
                    <span className="px-2 py-0.5 rounded bg-[#176451] text-white text-[11px] font-bold">PK</span>
                  )}
                </div>
                <div className="absolute top-2 right-2 px-2 py-0.5 rounded bg-black/60 text-white text-[12px] inline-flex items-center gap-1">
                  <Eye className="w-3.5 h-3.5" /> {room.viewerCount}
                </div>
                <div className="absolute bottom-2 left-2 right-2 text-white">
                  <div className="text-[14px] font-bold line-clamp-2 leading-snug">{room.title}</div>
                  <div className="text-[12px] text-white/80 truncate mt-0.5">{room.host.displayName} · {room.category}</div>
                </div>
              </button>
            ))}
          </div>
        )
      ) : (
        <div className="p-3 space-y-2.5">
          {pkHistory.length === 0 ? (
            <EmptyState icon={<Swords className="w-10 h-10" />} title="Chưa có trận PK nào" description="Hai streamer đang LIVE có thể mời nhau đấu PK trực tiếp." />
          ) : (
            pkHistory.map((pk) => (
              <div key={pk.id} className="vtop-surface rounded-xl border vtop-border p-3.5 space-y-2">
                <div className="flex items-center justify-between text-[13px] vtop-muted">
                  <span className="font-bold text-[#176451]">PK {pk.mode}</span>
                  <span className="font-semibold">{pk.state}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Avatar src={pk.teamA.host.avatarUrl} name={pk.teamA.host.displayName} size="sm" />
                    <div className="min-w-0">
                      <div className="text-[14px] font-bold truncate">{pk.teamA.host.displayName}</div>
                      <div className="text-[13px] text-[#176451] font-bold">{pk.teamA.score} điểm</div>
                    </div>
                  </div>
                  <Swords className="w-5 h-5 text-[#C88B2B] shrink-0" />
                  <div className="flex items-center gap-2 min-w-0 flex-row-reverse text-right">
                    <Avatar src={pk.teamB.host.avatarUrl} name={pk.teamB.host.displayName} size="sm" />
                    <div className="min-w-0">
                      <div className="text-[14px] font-bold truncate">{pk.teamB.host.displayName}</div>
                      <div className="text-[13px] text-[#F0445D] font-bold">{pk.teamB.score} điểm</div>
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      <BottomSheet open={showGoLive} onClose={() => setShowGoLive(false)} title="Bắt đầu phát trực tiếp (LIVE)">
        <div className="space-y-3.5">
          <Input
            label="Tiêu đề phòng LIVE"
            placeholder="Ví dụ: Giao lưu âm nhạc cuối tuần cùng mọi người!"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <label className="block">
            <span className="block text-[14px] font-semibold mb-1.5">Danh mục</span>
            <select
              value={liveCategory}
              onChange={(e) => setLiveCategory(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-lg vtop-surface-2 text-[15px] outline-none"
            >
              {LIVE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <Switch
            checked={followerOnly}
            onChange={setFollowerOnly}
            label="Chỉ người theo dõi được bình luận"
            description="Hạn chế spam trong phòng LIVE của bạn"
          />
          <Button fullWidth size="lg" variant="danger" onClick={startLive} loading={creating}>
            Bắt đầu LIVE ngay
          </Button>
        </div>
      </BottomSheet>
      <BottomSheet open={showSchedule} onClose={() => setShowSchedule(false)} title="Lên lịch phát LIVE 📅">
        <div className="space-y-3">
          <Input
            label="Tiêu đề buổi LIVE"
            value={schedTitle}
            onChange={(e) => setSchedTitle(e.target.value)}
            placeholder="VD: Đêm nhạc Acoustic & PK giao lưu..."
          />
          <Input
            label="Thời gian dự kiến"
            type="datetime-local"
            value={schedTime}
            onChange={(e) => setSchedTime(e.target.value)}
          />
          <Button
            fullWidth
            onClick={async () => {
              if (!schedTitle.trim()) return;
              const iso = schedTime ? new Date(schedTime).toISOString() : new Date(Date.now() + 3600_000).toISOString();
              await apiRequest('/engagement/live-schedules', {
                method: 'POST',
                body: JSON.stringify({ title: schedTitle.trim(), category: liveCategory, scheduledAt: iso }),
              });
              setShowSchedule(false);
              setSchedTitle('');
              setSchedTime('');
              showToast('📅 Đã tạo lịch phát LIVE!', 'success');
              load(true);
            }}
          >
            Đăng lịch hẹn LIVE
          </Button>
        </div>
      </BottomSheet>
    </AppShell>
  );
}
