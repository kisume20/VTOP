import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, Flame, Radio, Sparkles, Swords, Zap } from 'lucide-react';
import type { LiveRoomItem } from '@vtop/shared';
import { Avatar, Button } from '../ui';
import { apiRequest } from '../../lib/api';
import {
  handle3DTiltLeave,
  handle3DTiltMove,
  handleMagneticLeave,
  handleMagneticMove,
} from '../../lib/gsapMotion';

const TICKER_ITEMS = [
  '🔴 LIVE 20:00 — Đêm Nhạc Acoustic Minh Anh × Quốc Bảo',
  '⚔️ ĐẤU TRƯỜNG PK 1v1 — Đua điểm trực tiếp bằng quà tặng VTOP Coin',
  '🎁 QUÀ MỚI — Rồng Thần & Du Thuyền toàn màn hình 60 FPS',
  '🔥 REELS XU HƯỚNG — #VTOPLIVE #Acoustic #PKBattle #CongDongVTOP',
];

export function LiveSpotlight() {
  const navigate = useNavigate();
  const [rooms, setRooms] = useState<LiveRoomItem[]>([]);

  useEffect(() => {
    apiRequest<{ rooms: LiveRoomItem[] }>('/live')
      .then((res) => setRooms(res.rooms.slice(0, 4)))
      .catch(() => {});
  }, []);

  return (
    <div className="space-y-3 sm:mt-4">
      {/* Signature 3D-Tilt VTOP Live Entertainment Stage */}
      <div
        onMouseMove={(e) => handle3DTiltMove(e, 3.2)}
        onMouseLeave={handle3DTiltLeave}
        className="vtop-elevated vtop-spotlight sm:rounded-2xl p-5 overflow-hidden relative"
        style={{
          backgroundImage:
            'linear-gradient(125deg, rgba(255, 46, 91, 0.18) 0%, rgba(17, 19, 24, 0.96) 46%, rgba(255, 184, 0, 0.14) 100%)',
        }}
      >
        {/* Top Row: Live Equalizer + Stage Title + Magnetic CTA */}
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex items-end gap-[3px] h-4 px-2 py-1 rounded-md bg-[#FF2E5B]/15 border border-[#FF2E5B]/30">
              <span className="vtop-eq-bar h-3" />
              <span className="vtop-eq-bar h-3" />
              <span className="vtop-eq-bar h-3" />
              <span className="vtop-eq-bar h-3" />
            </div>
            <div>
              <h2 className="text-[17px] font-extrabold tracking-tight flex items-center gap-1.5">
                <span>VTOP ARENA</span>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#FF2E5B] text-white font-bold tracking-wide">
                  LIVE &amp; PK
                </span>
              </h2>
            </div>
          </div>

          <div onMouseMove={handleMagneticMove} onMouseLeave={handleMagneticLeave}>
            <Button size="sm" variant="primary" onClick={() => navigate('/live')}>
              <Radio className="w-4 h-4" /> Phát LIVE
            </Button>
          </div>
        </div>

        {rooms.length > 0 ? (
          <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
            {rooms.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => navigate(`/live/${r.id}`)}
                className="w-[205px] shrink-0 p-3 rounded-xl bg-black/40 border border-white/10 hover:border-[#FF2E5B]/60 text-left cursor-pointer pressable transition-colors"
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="px-2 py-0.5 rounded bg-[#FF2E5B] text-white text-[11px] font-bold">LIVE</span>
                  <span className="text-[12px] font-mono-num text-white/80 inline-flex items-center gap-1">
                    <Eye className="w-3.5 h-3.5 text-[#FFB800]" /> {r.viewerCount}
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
          /* Signature Split PK Arena Showcase */
          <div className="rounded-xl bg-black/35 border border-white/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="flex items-center -space-x-2.5 shrink-0">
                <div className="p-[2px] rounded-full bg-gradient-to-tr from-[#00C2FF] to-[#38BDF8] shadow-[0_0_16px_rgba(0,194,255,0.45)]">
                  <Avatar name="Minh Anh" size="md" />
                </div>
                <span className="z-10 w-8 h-8 rounded-full bg-gradient-to-br from-[#FFB800] via-[#FF5744] to-[#FF2E5B] text-white text-[11px] font-black flex items-center justify-center shadow-lg ring-2 ring-[#111318]">
                  <Zap className="w-4 h-4 fill-white" />
                </span>
                <div className="p-[2px] rounded-full bg-gradient-to-tr from-[#FF2E5B] to-[#FFB800] shadow-[0_0_16px_rgba(255,46,91,0.45)]">
                  <Avatar name="Quốc Bảo" size="md" />
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[15px] font-extrabold tracking-tight flex items-center gap-1.5">
                  <Flame className="w-4 h-4 text-[#FFB800]" /> Đấu trường PK 1v1 thời gian thực
                </div>
                <div className="text-[13px] vtop-muted mt-0.5">
                  Ghép cặp streamer trực tiếp · Đua điểm bằng quà tặng VTOP Coin
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0" onMouseMove={handleMagneticMove} onMouseLeave={handleMagneticLeave}>
              <Button size="sm" variant="secondary" onClick={() => navigate('/reels')}>
                <Sparkles className="w-4 h-4 text-[#FFB800]" /> Reels
              </Button>
              <Button size="sm" variant="primary" onClick={() => navigate('/live')}>
                <Swords className="w-4 h-4" /> Vào PK
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Slim Kinetic Live Activity Ticker */}
      <div className="vtop-elevated sm:rounded-xl overflow-hidden py-2 px-3">
        <div className="vtop-marquee gap-8 text-[13px] font-semibold vtop-muted">
          {[...TICKER_ITEMS, ...TICKER_ITEMS].map((item, i) => (
            <button
              key={i}
              type="button"
              onClick={() => navigate('/live')}
              className="shrink-0 hover:text-[var(--vtop-text)] transition-colors cursor-pointer"
            >
              {item}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
