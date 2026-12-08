import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Hash, Trophy } from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { Avatar, EmptyState, LoadingIndicator, Tabs } from '../components/ui';
import { CrownBadge } from '../components/domain/CrownBadge';
import { apiRequest } from '../lib/api';
import { formatCoins } from '../lib/format';
import { useSocket } from '../context/SocketContext';

export function RankingsPage() {
  const navigate = useNavigate();
  const { socket } = useSocket();
  const [period, setPeriod] = useState<'day' | 'week' | 'month'>('week');
  const [tab, setTab] = useState<'streamers' | 'pk' | 'creators' | 'supporters'>('streamers');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiRequest(`/rankings?period=${period}`, { skipDedup: true })
      .then(setData)
      .finally(() => setLoading(false));
  }, [period]);

  // Realtime rankings updates via Socket.IO
  useEffect(() => {
    if (!socket) return;
    let timer: number | null = null;
    const onUpdate = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        apiRequest(`/rankings?period=${period}`, { skipDedup: true })
          .then(setData)
          .catch(() => {});
      }, 250);
    };
    socket.on('rankings:updated', onUpdate);
    return () => {
      if (timer) window.clearTimeout(timer);
      socket.off('rankings:updated', onUpdate);
    };
  }, [socket, period]);

  const list =
    tab === 'streamers'
      ? data?.topStreamers || []
      : tab === 'pk'
        ? data?.topPk || []
        : tab === 'creators'
          ? data?.topCreators || []
          : data?.topSupporters || [];

  return (
    <AppShell>
      <div className="vtop-surface px-4 pt-3 pb-2 flex items-center justify-between">
        <h1 className="text-[22px] font-bold flex items-center gap-2">
          <Trophy className="w-6 h-6 text-[#C88B2B]" /> Bảng xếp hạng
          <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#EAF3E9] text-[#176451] font-extrabold inline-flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[#176451] animate-pulse" /> Realtime
          </span>
        </h1>
        <div className="flex gap-1">
          {(['day', 'week', 'month'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className={`px-2.5 min-h-[34px] rounded-lg text-[13px] font-semibold cursor-pointer ${
                period === p ? 'bg-[#176451] text-white' : 'vtop-surface-2'
              }`}
            >
              {p === 'day' ? 'Ngày' : p === 'week' ? 'Tuần' : 'Tháng'}
            </button>
          ))}
        </div>
      </div>

      <Tabs
        tabs={[
          { id: 'streamers', label: 'Streamer' },
          { id: 'pk', label: 'Top PK' },
          { id: 'creators', label: 'Creator' },
          { id: 'supporters', label: 'Ủng hộ' },
        ]}
        activeId={tab}
        onChange={(id) => setTab(id as any)}
      />

      {loading ? (
        <LoadingIndicator />
      ) : (
        <div className="p-3 space-y-3">
          {list.length === 0 ? (
            <EmptyState title="Chưa có dữ liệu xếp hạng trong kỳ này" description="VTOP chỉ hiển thị số liệu thật từ tương tác và giao dịch hợp lệ." />
          ) : (
            <div className="vtop-surface rounded-2xl border vtop-border divide-y vtop-border">
              {list.map((item: any, idx: number) => (
                <button
                  key={item.user.id}
                  type="button"
                  onClick={() => navigate(`/profile/${item.user.username}`)}
                  className="w-full px-3.5 py-3 flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-7 h-7 rounded-full text-[13px] font-bold flex items-center justify-center shrink-0 ${
                        idx === 0
                          ? 'bg-[#C88B2B] text-black'
                          : idx === 1
                            ? 'bg-[#BCC0C4] text-black'
                            : idx === 2
                              ? 'bg-[#CD7F32] text-white'
                              : 'vtop-surface-2'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <Avatar src={item.user.avatarUrl} name={item.user.displayName} size="sm" verified={item.user.verified} />
                    <div className="min-w-0">
                      <div className="text-[15px] font-bold flex items-center gap-1.5 flex-wrap">
                        <span className="truncate">{item.user.displayName}</span>
                        <CrownBadge
                          rank={idx + 1}
                          crownLevel={item.user.crownLevel}
                          enabled={item.user.crownEnabled}
                          compact
                        />
                      </div>
                      <div className="text-[12px] vtop-muted">@{item.user.username}</div>
                    </div>
                  </div>
                  <div className="text-[14px] font-bold text-[#176451] shrink-0">
                    {tab === 'pk'
                      ? `${item.wins} thắng`
                      : tab === 'creators'
                        ? `${item.followers} theo dõi`
                        : `${formatCoins(item.score)} Coin`}
                  </div>
                </button>
              ))}
            </div>
          )}

          {data?.trendingHashtags?.length > 0 && (
            <div className="vtop-surface rounded-2xl border vtop-border p-4 space-y-2">
              <h2 className="text-[16px] font-bold flex items-center gap-1.5">
                <Hash className="w-4 h-4 text-[#176451]" /> Hashtag xu hướng
              </h2>
              <div className="flex flex-wrap gap-2">
                {data.trendingHashtags.map((h: any) => (
                  <button
                    key={h.tag}
                    type="button"
                    onClick={() => navigate(`/search?q=${encodeURIComponent(h.tag)}`)}
                    className="px-3 py-1.5 rounded-full vtop-surface-2 text-[14px] font-semibold cursor-pointer"
                  >
                    #{h.tag} ({h.count})
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
