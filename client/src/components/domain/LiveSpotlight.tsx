import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, Flame, Radio, Swords } from 'lucide-react';
import type { LiveRoomItem } from '@vtop/shared';
import { Avatar, Button } from '../ui';
import { apiRequest } from '../../lib/api';
import { useSocket } from '../../context/SocketContext';

export function LiveSpotlight() {
  const navigate = useNavigate();
  const { socket } = useSocket();
  const [rooms, setRooms] = useState<LiveRoomItem[]>([]);

  useEffect(() => {
    const fetchRooms = () => {
      apiRequest<{ rooms: LiveRoomItem[] }>('/live', { skipDedup: true })
        .then((res) => setRooms(res.rooms.slice(0, 4)))
        .catch(() => {});
    };
    fetchRooms();
    if (!socket) return;
    socket.on('live:rooms_updated', fetchRooms);
    return () => {
      socket.off('live:rooms_updated', fetchRooms);
    };
  }, [socket]);

  return (
    <div className="vtop-elevated rounded-[24px] p-4 sm:p-5 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#EAF3E9] dark:bg-[#1E3A2F] text-[#176451] dark:text-[#8FE3C4] text-[12px] font-extrabold">
            <span className="w-2 h-2 rounded-full bg-[#176451] dark:bg-[#8FE3C4] animate-pulse" />
            VTOP LIVE &amp; PK
          </span>
          <h2 className="text-[16px] font-extrabold tracking-tight">Sân khấu trực tiếp</h2>
        </div>

        <Button size="sm" variant="primary" onClick={() => navigate('/live')}>
          <Radio className="w-4 h-4" /> Phát LIVE
        </Button>
      </div>

      {rooms.length > 0 ? (
        <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
          {rooms.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => navigate(`/live/${r.id}`)}
              className="w-[210px] shrink-0 p-3 rounded-[18px] vtop-surface-2 border vtop-border hover:border-[#176451]/50 text-left cursor-pointer pressable transition-colors"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="px-2 py-0.5 rounded-md bg-[#F0445D] text-white text-[10.5px] font-extrabold">
                  LIVE
                </span>
                <span className="text-[12px] font-mono-num vtop-muted inline-flex items-center gap-1">
                  <Eye className="w-3.5 h-3.5 text-[#176451]" /> {r.viewerCount}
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
        <div className="rounded-[18px] vtop-surface-2 border vtop-border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex items-center -space-x-2 shrink-0">
              <Avatar name="Minh Anh" size="md" ring />
              <span className="z-10 w-8 h-8 rounded-full bg-[#176451] text-[#D9E878] text-[11px] font-black flex items-center justify-center shadow ring-2 ring-[var(--vtop-surface)]">
                VS
              </span>
              <Avatar name="Quốc Bảo" size="md" />
            </div>
            <div className="min-w-0">
              <div className="text-[15px] font-extrabold tracking-tight flex items-center gap-1.5">
                <Flame className="w-4 h-4 text-[#C88B2B]" /> Đấu trường PK 1v1 thời gian thực
              </div>
              <div className="text-[13px] vtop-muted mt-0.5">
                Ghép cặp Idol trực tiếp · Cổ vũ bằng quà tặng VTOP Coin
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button size="sm" variant="secondary" onClick={() => navigate('/reels')}>
              VTOK
            </Button>
            <Button size="sm" variant="primary" onClick={() => navigate('/live')}>
              <Swords className="w-4 h-4" /> Vào phòng PK
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
