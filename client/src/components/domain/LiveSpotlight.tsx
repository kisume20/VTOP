import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, Radio, Swords } from 'lucide-react';
import type { LiveRoomItem } from '@vtop/shared';
import { Avatar, Button } from '../ui';
import { apiRequest } from '../../lib/api';

export function LiveSpotlight() {
  const navigate = useNavigate();
  const [rooms, setRooms] = useState<LiveRoomItem[]>([]);

  useEffect(() => {
    apiRequest<{ rooms: LiveRoomItem[] }>('/live')
      .then((res) => setRooms(res.rooms.slice(0, 4)))
      .catch(() => {});
  }, []);

  return (
    <div className="vtop-surface sm:mt-4 sm:rounded-2xl border-y sm:border vtop-border p-4 overflow-hidden relative">
      <div className="flex items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2">
          <span className="relative flex h-3 w-3">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#F4435E] opacity-75" />
            <span className="relative inline-flex rounded-full h-3 w-3 bg-[#F4435E]" />
          </span>
          <h2 className="text-[16px] font-bold">VTOP LIVE &amp; Đấu PK</h2>
          {rooms.length > 0 && (
            <span className="text-[12px] px-2 py-0.5 rounded-full bg-[#F4435E]/15 text-[#F4435E] font-bold">
              {rooms.length} đang phát
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="danger" onClick={() => navigate('/live')}>
            <Radio className="w-4 h-4" /> Khám phá LIVE
          </Button>
        </div>
      </div>

      {rooms.length > 0 ? (
        <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
          {rooms.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => navigate(`/live/${r.id}`)}
              className="w-[180px] shrink-0 p-3 rounded-xl vtop-surface-2 border vtop-border hover:border-[#F4435E]/60 text-left cursor-pointer pressable transition-colors"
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
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/live')}
            className="flex items-center gap-3 p-3 rounded-xl vtop-surface-2 border vtop-border hover:border-[#F4435E]/50 text-left cursor-pointer pressable"
          >
            <span className="w-11 h-11 rounded-xl bg-[#F4435E]/15 text-[#F4435E] flex items-center justify-center shrink-0">
              <Radio className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <div className="text-[15px] font-bold">Bắt đầu phát LIVE</div>
              <div className="text-[13px] vtop-muted truncate">Giao lưu trực tiếp &amp; nhận quà VTOP</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => navigate('/live')}
            className="flex items-center gap-3 p-3 rounded-xl vtop-surface-2 border vtop-border hover:border-[#2F89FF]/50 text-left cursor-pointer pressable"
          >
            <span className="w-11 h-11 rounded-xl bg-[#2F89FF]/15 text-[#2F89FF] flex items-center justify-center shrink-0">
              <Swords className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <div className="text-[15px] font-bold">Đấu trường PK 1v1</div>
              <div className="text-[13px] vtop-muted truncate">Ghép cặp streamer &amp; đua điểm realtime</div>
            </div>
          </button>
        </div>
      )}
    </div>
  );
}
