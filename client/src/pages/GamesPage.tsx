import React, { useState } from 'react';
import { AppShell } from '../components/layout/AppShell';
import { Button } from '../components/ui';
import { useToast } from '../context/ToastContext';

const STORAGE_KEY = 'vtop_games_state_v1';

interface GameState {
  beans: number;
  farmCrops: number;
  mergeScore: number;
  mergeTile: number;
  candyScore: number;
  petHappiness: number;
  petLevel: number;
}

function loadGames(): GameState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return {
    beans: 120,
    farmCrops: 3,
    mergeScore: 0,
    mergeTile: 2,
    candyScore: 0,
    petHappiness: 82,
    petLevel: 4,
  };
}

export function GamesPage() {
  const { showToast } = useToast();
  const [state, setState] = useState<GameState>(loadGames);

  const update = (fn: (prev: GameState) => GameState) => {
    setState((prev) => {
      const next = fn(prev);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const harvestFarm = () => {
    update((s) => ({ ...s, beans: s.beans + 10, farmCrops: s.farmCrops + 1 }));
    showToast('🌱 Thu hoạch thành công! +10 Đậu VTOP', 'success');
  };

  const playMerge = () => {
    const nextTile = state.mergeTile >= 2048 ? 2 : state.mergeTile * 2;
    update((s) => ({
      ...s,
      mergeTile: nextTile,
      mergeScore: s.mergeScore + nextTile,
      beans: s.beans + 5,
    }));
    showToast(`🧩 Ghép thành công ô số ${nextTile}! +5 Đậu`, 'success');
  };

  const playCandy = () => {
    const pts = 30 + Math.floor(Math.random() * 40);
    update((s) => ({ ...s, candyScore: s.candyScore + pts, beans: s.beans + 8 }));
    showToast(`🍬 Combo kẹo ngọt +${pts} điểm! +8 Đậu`, 'success');
  };

  const feedPet = () => {
    update((s) => {
      const happy = Math.min(100, s.petHappiness + 9);
      const levelUp = happy === 100 && s.petHappiness < 100;
      return {
        ...s,
        petHappiness: levelUp ? 60 : happy,
        petLevel: levelUp ? s.petLevel + 1 : s.petLevel,
        beans: s.beans + 6,
      };
    });
    showToast('🐱 Mèo VTOP vui lắm! +6 Đậu', 'success');
  };

  return (
    <AppShell>
      <div className="px-4 py-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-[26px] font-extrabold">Giải trí VTOP</h1>
            <p className="text-[14px] vtop-muted">Trò chơi thư giãn và khu vườn mini của bạn.</p>
          </div>
          <div className="px-4 py-2 rounded-2xl vtop-pill-mint text-[14px] font-extrabold">
            🫘 Đậu VTOP: {state.beans.toLocaleString('vi-VN')}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* 1. Nông trại VTOP */}
          <div className="vtop-elevated rounded-[26px] p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="h-[140px] rounded-[20px] bg-[#E7F1E4] dark:bg-[#193026] flex items-center justify-center text-[52px] tracking-widest">
                🌱 🥕 🌻
              </div>
              <h2 className="text-[19px] font-extrabold mt-4">Nông trại VTOP</h2>
              <p className="text-[13.5px] vtop-muted mt-1">
                Trồng cây, chăm sóc khu vườn xanh và thu hoạch Đậu mỗi ngày. Đã thu hoạch {state.farmCrops} vụ.
              </p>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[13.5px] font-bold">Đậu: {state.beans}</span>
              <Button size="sm" onClick={harvestFarm}>
                Thu hoạch +10
              </Button>
            </div>
          </div>

          {/* 2. Ghép số */}
          <div className="vtop-elevated rounded-[26px] p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="h-[140px] rounded-[20px] bg-[#EAF2FF] dark:bg-[#192538] flex flex-col items-center justify-center gap-1">
                <span className="text-[42px] leading-none">🧩 🔢</span>
                <span className="px-3 py-1 rounded-xl bg-[#176451] text-[#D9E878] font-display font-black text-[18px]">
                  Ô hiện tại: {state.mergeTile}
                </span>
              </div>
              <h2 className="text-[19px] font-extrabold mt-4">Ghép số</h2>
              <p className="text-[13.5px] vtop-muted mt-1">
                Trò chơi ghép ô số giải trí nhanh. Tổng điểm: {state.mergeScore.toLocaleString('vi-VN')}.
              </p>
            </div>
            <Button fullWidth size="sm" onClick={playMerge}>
              Ghép ô tiếp theo
            </Button>
          </div>

          {/* 3. Kẹo vui */}
          <div className="vtop-elevated rounded-[26px] p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="h-[140px] rounded-[20px] bg-[#FFEEF2] dark:bg-[#321922] flex items-center justify-center text-[52px] tracking-widest">
                🍬 🍭 🍩
              </div>
              <h2 className="text-[19px] font-extrabold mt-4">Kẹo vui</h2>
              <p className="text-[13.5px] vtop-muted mt-1">
                Mini game ghép kẹo đầy màu sắc. Kỷ lục hiện tại: {state.candyScore.toLocaleString('vi-VN')} điểm.
              </p>
            </div>
            <Button fullWidth size="sm" onClick={playCandy}>
              Chơi ngay
            </Button>
          </div>

          {/* 4. Thú cưng */}
          <div className="vtop-elevated rounded-[26px] p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="h-[140px] rounded-[20px] bg-[#FFF4DF] dark:bg-[#2F2617] flex flex-col items-center justify-center gap-2">
                <span className="text-[50px] leading-none">🐱 🥣</span>
                <span className="text-[12px] font-extrabold text-[#956314] dark:text-[#F6C86B]">
                  Lv.{state.petLevel} · Vui vẻ {state.petHappiness}%
                </span>
              </div>
              <h2 className="text-[19px] font-extrabold mt-4">Thú cưng VTOP</h2>
              <p className="text-[13.5px] vtop-muted mt-1">
                Cho thú cưng ăn, chơi đùa và cùng nhau lên cấp mỗi ngày.
              </p>
            </div>
            <Button fullWidth size="sm" onClick={feedPet}>
              Chăm sóc thú cưng
            </Button>
          </div>
        </div>

        <p className="text-[12.5px] vtop-muted text-center">
          Đậu VTOP dùng cho vật phẩm và tính năng trong game giải trí, không quy đổi hoặc rút thành tiền mặt.
        </p>
      </div>
    </AppShell>
  );
}
