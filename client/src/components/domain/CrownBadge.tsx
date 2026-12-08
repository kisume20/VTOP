import React, { useState } from 'react';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Button, Modal } from '../ui';

export type WeeklyCrownTier = 1 | 2 | 3 | 'pink';

const WEEKLY_PALETTE: Record<
  WeeklyCrownTier,
  { main: string; light: string; dark: string; gem: string; label: string; bg: string; text: string }
> = {
  1: {
    main: '#8EEAFF',
    light: '#FFFFFF',
    dark: '#1598D2',
    gem: '#36D8FF',
    label: 'Vương miện Kim Cương · Top 1',
    bg: 'rgba(54, 216, 255, 0.16)',
    text: '#0C7AA8',
  },
  2: {
    main: '#75F0B0',
    light: '#EAFFF3',
    dark: '#07965B',
    gem: '#20D88A',
    label: 'Vương miện Xanh Ngọc · Top 2',
    bg: 'rgba(32, 216, 138, 0.16)',
    text: '#087A4B',
  },
  3: {
    main: '#F5BD38',
    light: '#FFF2C0',
    dark: '#A96A00',
    gem: '#FFE27B',
    label: 'Vương miện Vàng · Top 3',
    bg: 'rgba(245, 189, 56, 0.2)',
    text: '#946414',
  },
  pink: {
    main: '#FF8FC8',
    light: '#FFF0F8',
    dark: '#C52B83',
    gem: '#FFB9E0',
    label: 'Vương miện Hồng lấp lánh · Top 4–50',
    bg: 'rgba(255, 143, 200, 0.18)',
    text: '#B02373',
  },
};

export function CrownSvg({
  tier = 3,
  size = 16,
}: {
  tier?: WeeklyCrownTier;
  size?: number;
}) {
  const p = WEEKLY_PALETTE[tier];
  const uid = `cr_${String(tier)}_${size}`;
  return (
    <svg
      width={size}
      height={Math.round(size * 0.82)}
      viewBox="0 0 42 34"
      aria-hidden="true"
      className="inline-block shrink-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.22)]"
    >
      <defs>
        <linearGradient id={`${uid}_m`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={p.light} />
          <stop offset="45%" stopColor={p.main} />
          <stop offset="100%" stopColor={p.dark} />
        </linearGradient>
      </defs>
      <path
        d="M5 25 2.5 9 12 16 21 3 30 16 39.5 9 37 25Q21 31 5 25Z"
        fill={`url(#${uid}_m)`}
        stroke={p.light}
        strokeWidth="1.2"
      />
      <path d="M7 27Q21 32 35 27L34 31Q21 35 8 31Z" fill={p.dark} stroke={p.light} strokeWidth="0.8" />
      <path d="M21 8 25 14 21 19 17 14Z" fill={p.gem} stroke="#fff" strokeWidth="0.7" />
      <circle cx="12" cy="19" r="2" fill={p.light} />
      <circle cx="30" cy="19" r="2" fill={p.light} />
    </svg>
  );
}

/**
 * Displays a user's enhanced Crown (`♛ +N`) or Weekly Rank Crown right next to their name.
 * Never overlays the avatar, per VTOP spec.
 */
export function CrownBadge({
  crownLevel = 0,
  enabled = true,
  rank,
  userLevel,
  showLevel = false,
  compact = false,
}: {
  crownLevel?: number;
  enabled?: boolean;
  rank?: number;
  userLevel?: number;
  showLevel?: boolean;
  compact?: boolean;
}) {
  const showRankCrown = typeof rank === 'number' && rank >= 1 && rank <= 50;
  const showUserCrown = enabled && crownLevel > 0;

  if (!showRankCrown && !showUserCrown && !showLevel) return null;

  const rankTier: WeeklyCrownTier = rank === 1 ? 1 : rank === 2 ? 2 : rank === 3 ? 3 : 'pink';
  const userTier: WeeklyCrownTier = crownLevel >= 12 ? 1 : crownLevel >= 8 ? 2 : crownLevel >= 4 ? 3 : 'pink';

  return (
    <span className="inline-flex items-center gap-1 align-middle shrink-0">
      {showLevel && typeof userLevel === 'number' && (
        <span
          className={`inline-flex items-center rounded-md bg-[#202522] text-white font-extrabold leading-none ${
            compact ? 'px-1.5 py-[2px] text-[9.5px]' : 'px-1.5 py-[3px] text-[10px]'
          }`}
        >
          Lv.{userLevel}
        </span>
      )}

      {showRankCrown && (
        <span
          title={WEEKLY_PALETTE[rankTier].label}
          style={{ backgroundColor: WEEKLY_PALETTE[rankTier].bg, color: WEEKLY_PALETTE[rankTier].text }}
          className={`inline-flex items-center gap-1 rounded-lg font-black leading-none border border-current/20 ${
            compact ? 'px-1.5 py-[2px] text-[10px]' : 'px-2 py-[3px] text-[11px]'
          }`}
        >
          <CrownSvg tier={rankTier} size={compact ? 13 : 15} />
          <span>Top {rank}</span>
        </span>
      )}

      {showUserCrown && (
        <span
          title={`Vương Miện cường hoá +${crownLevel}`}
          className={`vtop-crown-glow inline-flex items-center gap-0.5 rounded-lg bg-[#FFF1CB] dark:bg-[#3A2E14] text-[#946414] dark:text-[#F5D77E] border border-[#E6C77C] dark:border-[#6B5320] font-black leading-none ${
            compact ? 'px-1.5 py-[2px] text-[10px]' : 'px-1.5 py-[3px] text-[11px]'
          }`}
        >
          <CrownSvg tier={userTier} size={compact ? 13 : 14} />
          <span>+{crownLevel}</span>
        </span>
      )}
    </span>
  );
}

/**
 * Interactive Server-Backed Crown Enhancement Modal (+0 -> +15)
 */
export function CrownForgeModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, refreshMe, updateCoinBalance } = useAuth();
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!user) return null;

  const level = user.crownLevel ?? 0;
  const enabled = user.crownEnabled !== false;
  const lastFreeMs = user.crownLastFreeAt ? new Date(user.crownLastFreeAt).getTime() : 0;
  const canFree = !lastFreeMs || Date.now() - lastFreeMs >= 24 * 60 * 60 * 1000;
  const successRate = Math.max(10, 25 - level);
  const tier: WeeklyCrownTier = level >= 12 ? 1 : level >= 8 ? 2 : level >= 4 ? 3 : 'pink';

  const handleEnhance = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{
        succeeded: boolean;
        crownLevel: number;
        successRate: number;
        coinBalance: number;
      }>('/users/me/crown/enhance', { method: 'POST' });
      updateCoinBalance(res.coinBalance);
      await refreshMe();
      if (res.succeeded) {
        setFeedback(`🎉 Cường hoá thành công! Vương Miện nâng lên ♛ +${res.crownLevel}`);
        showToast(`Chúc mừng! Vương Miện đã lên +${res.crownLevel}`, 'success');
      } else {
        setFeedback(`Chưa thành công (tỷ lệ ${res.successRate}%). Cấp Vương Miện vẫn giữ nguyên +${res.crownLevel}!`);
      }
    } catch (err: any) {
      setFeedback(err.message || 'Không thể cường hoá lúc này');
      showToast(err.message || 'Cường hoá thất bại', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleToggle = async () => {
    try {
      await apiRequest('/users/me/crown/toggle', {
        method: 'PATCH',
        body: JSON.stringify({ enabled: !enabled }),
      });
      await refreshMe();
      showToast(!enabled ? 'Đã bật hiển thị Vương Miện' : 'Đã ẩn Vương Miện ở VTOK & LIVE', 'success');
    } catch {
      showToast('Không thể cập nhật trạng thái Vương Miện', 'error');
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Cường hoá Vương Miện">
      <div className="space-y-4">
        <div className="p-4 rounded-2xl bg-gradient-to-br from-[#FFF9E8] to-[#F7E9C4] dark:from-[#2C2415] dark:to-[#1E1A10] border border-[#E5D7B7] dark:border-[#4F4023] text-center space-y-2.5">
          <div className="w-20 h-20 mx-auto rounded-full bg-white/80 dark:bg-black/25 flex items-center justify-center shadow-inner">
            <CrownSvg tier={tier} size={48} />
          </div>
          <div className="text-[22px] font-display font-black text-[#93651B] dark:text-[#F5D77E]">
            Vương Miện +{level} / +15
          </div>
          <div className="w-full h-2 rounded-full bg-black/10 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[#C48A2B] to-[#F5D77E] transition-all"
              style={{ width: `${(level / 15) * 100}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[12px] font-bold text-[#6E5629] dark:text-[#D9C496] pt-1">
            <span>Tỷ lệ thành công: {successRate}%</span>
            <span>Số dư: {user.coinBalance.toLocaleString('vi-VN')} Coin</span>
          </div>
        </div>

        <div className="flex items-center justify-between p-3 rounded-xl vtop-surface-2">
          <div>
            <div className="text-[13.5px] font-bold">Hiển thị Vương Miện</div>
            <div className="text-[11.5px] vtop-muted">Áp dụng cho bình luận VTOK, chat LIVE và hồ sơ</div>
          </div>
          <button
            type="button"
            onClick={handleToggle}
            className={`px-3.5 py-1.5 rounded-full text-[12px] font-extrabold cursor-pointer ${
              enabled ? 'bg-[#176451] text-white' : 'bg-black/15 vtop-muted'
            }`}
          >
            {enabled ? 'Đang bật' : 'Đang tắt'}
          </button>
        </div>

        {feedback && <div className="p-3 rounded-xl vtop-pill-mint text-[13px] text-center">{feedback}</div>}

        <Button fullWidth loading={busy} onClick={handleEnhance} disabled={level >= 15}>
          {level >= 15
            ? 'Đã đạt cấp tối đa +15'
            : canFree
              ? `Cường hoá MIỄN PHÍ (1 lượt / 24h · ${successRate}%)`
              : `Cường hoá ngay (1.000 Coin · ${successRate}%)`}
        </Button>
        <p className="text-[11.5px] vtop-muted text-center">
          Thất bại không tụt cấp. Tỷ lệ bắt đầu 25%, giảm 1% mỗi cấp (tối thiểu 10%).
        </p>
      </div>
    </Modal>
  );
}
