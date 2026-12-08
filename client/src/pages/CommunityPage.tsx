import React, { useEffect, useState } from 'react';
import { Calendar, Flag, Headphones, Mic, Plus, Users } from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { Avatar, BottomSheet, Button, EmptyState, Input, LoadingIndicator, Tabs, TextArea } from '../components/ui';
import { apiRequest } from '../lib/api';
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
    socket.on('voice:lounges_updated', onVoiceUpdate);
    return () => {
      socket.off('voice:lounges_updated', onVoiceUpdate);
    };
  }, [socket]);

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
    load();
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
              {lounges.map((l) => (
                <div
                  key={l.id}
                  className={`vtop-elevated rounded-[22px] p-4 flex flex-col justify-between gap-3 ${
                    l.joinedByMe ? 'ring-2 ring-[#176451]' : ''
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
                          <Mic className="w-3 h-3 text-[#176451]" />
                        </span>
                      ))
                    )}
                  </div>

                  {user && (
                    <Button
                      size="sm"
                      fullWidth
                      variant={l.joinedByMe ? 'secondary' : 'primary'}
                      onClick={async () => {
                        await apiRequest(`/engagement/voice-lounges/${l.id}/${l.joinedByMe ? 'leave' : 'join'}`, {
                          method: 'POST',
                        });
                        showToast(l.joinedByMe ? `Đã rời ${l.name}` : `🎧 Đã vào phòng thoại ${l.name}!`, 'success');
                        load(true);
                      }}
                    >
                      {l.joinedByMe ? 'Rời phòng thoại' : '🎧 Vào phòng thoại'}
                    </Button>
                  )}
                </div>
              ))}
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
                          load();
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
                      load();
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
                        load();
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
