import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, Flame, Radio, Swords } from 'lucide-react';
import type { LiveRoomItem } from '@vtop/shared';
import { Avatar, Button } from '../ui';
import { apiRequest } from '../../lib/api';
import { handleSpotlightMove } from '../../lib/gsapMotion';

export function LiveSpotlight() {
  const navigate = useNavigate();
  const [rooms, setRooms] = useState<LiveRoomItem[]>([]);

  useEffect(() => {
    apiRequest<{ rooms: LiveRoomItem[] }>('/live')
      .then((res) => setRooms(res.rooms.slice(0, 4)))
      .catch(() => {});
  }, []);

  return (
    <div
      onMouseMove={handleSpotlightMove}
      className="vtop-elevated vtop-spotlight sm:mt-4 sm:rounded-2xl p-4 overflow-hidden relative"
      style={{
        backgroundImage:
          'radial-gradient(ellipse 80% 90% at 95% 0%, rgba(244, 67, 94, 0.14), transparent 60%), radial-gradient(ellipse 60% 80% at 5% 100%, rgba(47, 137, 255, 0.12), transparent 60%)',
      }}
    >
      <div className="flex items-center justify-between gap-3 mb-3.5">
        <div className="flex items-center gap-2">
          <span className="relative flex h-3 w-3">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#F4435E] opacity-75" />
            <span className="relative inline-flex rounded-full h-3 w-3 bg-[#F4435E]" />
          </span>
          <h2 className="text-[16px] font-bold tracking-tight">Sân khấu VTOP LIVE &amp; PK</h2>
          {rooms.length > 0 && (
            <span className="text-[12px] px-2 py-0.5 rounded-full bg-[#F4435E]/15 text-[#F4435E] font-bold">
              {rooms.length} đang phát
            </span>
          )}
        </div>
        <Button size="sm" variant="danger" onClick={() => navigate('/live')}>
          <Radio className="w-4 h-4" /> Phát LIVE
        </Button>
      </div>

      {rooms.length > 0 ? (
        <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
          {rooms.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => navigate(`/live/${r.id}`)}
              className="w-[196px] shrink-0 p-3 rounded-xl vtop-surface-2 border vtop-border hover:border-[#F4435E]/60 text-left cursor-pointer pressable transition-colors"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="px-2 py-0.5 rounded bg-[#F4435E] text-white text-[11px] font-bold">LIVE</span>
                <span className="text-[12px] vtop-muted inline-flex items-center gap-1">
                  <Eye className="w-3.5 h-3.5" /> {r.viewerCount}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Avatar src={r.host.avatarUrl} name={r.host.displayName} size="sm" />
                <div className="min-w-0">
                  <div className="text-[14px] font-bold truncate">{r.host.displayName}</div>
                  <div className="text-[12px] vtop-muted truncate">{r.title}</div>
                </div>
              </div>
            </button>
          ))}
        </div>
      ) : (
        /* Flagship PK VS Stage Preview Card */
        <div className="rounded-xl vtop-surface-2/80 border vtop-border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex items-center -space-x-2 shrink-0">
              <div className="p-[2px] rounded-full bg-[#2F89FF]">
                <Avatar name="Minh Anh" size="md" />
              </div>
              <span className="z-10 w-7 h-7 rounded-full bg-gradient-to-br from-[#F7B731] to-[#F4435E] text-white text-[11px] font-extrabold flex items-center justify-center shadow-md ring-2 ring-[var(--vtop-surface)]">
                VS
              </span>
              <div className="p-[2px] rounded-full bg-[#F4435E]">
                <Avatar name="Quốc Bảo" size="md" />
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-[14px] font-bold flex items-center gap-1.5">
                <Flame className="w-4 h-4 text-[#F7B731]" /> Đấu trường PK 1v1 trực tiếp
              </div>
              <div className="text-[13px] vtop-muted">
                Ghép cặp streamer realtime, đua điểm bằng quà tặng VTOP Coin
              </div>
            </div>
          </div>

          <Button size="sm" variant="primary" onClick={() => navigate('/live')} className="shrink-0">
            <Swords className="w-4 h-4" /> Vào đấu trường
          </Button>
        </div>
      )}
    </div>
  );
}
