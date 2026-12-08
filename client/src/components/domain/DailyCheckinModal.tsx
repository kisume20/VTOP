import React, { useEffect, useState } from 'react';
import { CalendarCheck, CheckCircle2, Flame, Gift } from 'lucide-react';
import { Button, LoadingIndicator, Modal } from '../ui';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

interface DailyData {
  checkedInToday: boolean;
  streak: number;
  totalBeans: number;
  totalCheckins: number;
  schedule: Array<{ day: number; coins: number; beans: number; label: string }>;
  quests: Array<{
    key: string;
    title: string;
    emoji: string;
    progress: number;
    target: number;
    rewardCoins: number;
    claimed: boolean;
  }>;
}

export function DailyCheckinModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, updateCoinBalance } = useAuth();
  const { showToast } = useToast();
  const [data, setData] = useState<DailyData | null>(null);
  const [loading, setLoading] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [claimingKey, setClaimingKey] = useState<string | null>(null);

  const load = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const res = await apiRequest<DailyData>('/engagement/daily', { skipDedup: true });
      setData(res);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) load();
  }, [open, user?.id]);

  const handleCheckin = async () => {
    setCheckingIn(true);
    try {
      const res = await apiRequest<{
        streak: number;
        rewardCoins: number;
        rewardBeans: number;
        coinBalance: number;
      }>('/engagement/checkin', { method: 'POST' });
      updateCoinBalance(res.coinBalance);
      showToast(`🎉 Điểm danh Ngày ${res.streak}! +${res.rewardCoins} Coin & +${res.rewardBeans} Đậu`, 'success');
      await load();
    } catch (err: any) {
      showToast(err.message || 'Điểm danh thất bại', 'error');
    } finally {
      setCheckingIn(false);
    }
  };

  const handleClaimQuest = async (questKey: string) => {
    setClaimingKey(questKey);
    try {
      const res = await apiRequest<{ rewardCoins: number; coinBalance: number }>(
        `/engagement/quests/${questKey}/claim`,
        { method: 'POST' },
      );
      updateCoinBalance(res.coinBalance);
      showToast(`🎁 Đã nhận thưởng +${res.rewardCoins} VTOP Coin!`, 'success');
      await load();
    } catch (err: any) {
      showToast(err.message || 'Chưa thể nhận thưởng', 'error');
    } finally {
      setClaimingKey(null);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Điểm danh 7 ngày & Nhiệm vụ ngày">
      {loading || !data ? (
        <LoadingIndicator />
      ) : (
        <div className="space-y-5 max-h-[70vh] overflow-y-auto pr-1">
          {/* 7-Day Streak Header */}
          <div className="p-4 rounded-2xl bg-[#EAF3E9] dark:bg-[#173026] border border-[#176451]/25 flex items-center justify-between gap-3">
            <div>
              <div className="text-[16px] font-extrabold text-[#176451] dark:text-[#8FE3C4] flex items-center gap-1.5">
                <Flame className="w-5 h-5 text-[#C88B2B]" /> Chuỗi {data.streak} / 7 ngày
              </div>
              <div className="text-[12.5px] vtop-muted mt-0.5">
                Đậu tích lũy: <strong>{data.totalBeans} 🫘</strong> · Điểm danh đủ 7 ngày nhận +200 Coin!
              </div>
            </div>
            <Button size="sm" loading={checkingIn} disabled={data.checkedInToday} onClick={handleCheckin}>
              {data.checkedInToday ? 'Đã điểm danh ✓' : 'Điểm danh ngay'}
            </Button>
          </div>

          {/* 7-Day Grid */}
          <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
            {data.schedule.map((item) => {
              const done = item.day <= data.streak;
              const isNext = !data.checkedInToday && item.day === (data.streak >= 7 ? 1 : data.streak + 1);
              return (
                <div
                  key={item.day}
                  className={`p-2 rounded-2xl border text-center flex flex-col items-center justify-center gap-1 ${
                    done
                      ? 'bg-[#176451] text-white border-[#176451]'
                      : isNext
                        ? 'bg-[#FFF4DF] dark:bg-[#3A2E14] border-[#C88B2B] text-[#946414] dark:text-[#F5D77E]'
                        : 'vtop-surface-2 vtop-border'
                  }`}
                >
                  <span className="text-[10.5px] font-bold opacity-85">{item.label}</span>
                  <span className="text-[13px] font-black">+{item.coins}</span>
                  <span className="text-[10px] opacity-80">{done ? '✓ Đã nhận' : 'Coin'}</span>
                </div>
              );
            })}
          </div>

          {/* Daily Quests */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-[14px] font-extrabold">
              <Gift className="w-4 h-4 text-[#176451]" /> Nhiệm vụ hôm nay
            </div>
            {data.quests.map((q) => {
              const ready = q.progress >= q.target && !q.claimed;
              return (
                <div
                  key={q.key}
                  className="p-3 rounded-2xl vtop-surface-2 border vtop-border flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-9 h-9 rounded-xl vtop-surface flex items-center justify-center text-[18px] shrink-0">
                      {q.emoji}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-bold truncate">{q.title}</div>
                      <div className="text-[12px] vtop-muted">
                        Tiến độ: {q.progress}/{q.target} · Thưởng{' '}
                        <strong className="text-[#C88B2B]">+{q.rewardCoins} Coin</strong>
                      </div>
                    </div>
                  </div>
                  {q.claimed ? (
                    <span className="inline-flex items-center gap-1 text-[12px] font-bold text-[#176451] shrink-0">
                      <CheckCircle2 className="w-4 h-4" /> Đã nhận
                    </span>
                  ) : (
                    <Button
                      size="sm"
                      variant={ready ? 'primary' : 'secondary'}
                      disabled={!ready}
                      loading={claimingKey === q.key}
                      onClick={() => handleClaimQuest(q.key)}
                    >
                      {ready ? 'Nhận thưởng' : `${q.progress}/${q.target}`}
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </Modal>
  );
}

export function DailyCheckinButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-[#FFF4DF] dark:bg-[#3A2E14] text-[#946414] dark:text-[#F5D77E] border border-[#E6C77C]/60 text-[13px] font-extrabold cursor-pointer hover:brightness-95 transition pressable"
    >
      <CalendarCheck className="w-4 h-4" />
      <span>Điểm danh &amp; Nhiệm vụ</span>
    </button>
  );
}
