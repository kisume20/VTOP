import React, { useState } from 'react';
import { Button, Modal } from '../ui';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

const PK_DARES = [
  '🎤 Hát 1 đoạn nhạc theo yêu cầu fan',
  '💃 Nhảy 15 giây không nhạc',
  '🐱 Vẽ râu mèo lên má',
  '💧 Uống cạn 1 ly nước lọc',
  '🙏 Cảm ơn Top 3 MVP 5 lần liên tiếp',
  '🧧 Thả ngay 1 bao Lì Xì 100 Coin cho phòng',
];

export function PkDareWheelModal({
  open,
  onClose,
  onResult,
}: {
  open: boolean;
  onClose: () => void;
  onResult?: (dare: string) => void;
}) {
  const [spinning, setSpinning] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);

  const spin = () => {
    if (spinning) return;
    setSpinning(true);
    setPicked(null);
    const idx = Math.floor(Math.random() * PK_DARES.length);
    const extraTurns = 1440 + Math.floor(Math.random() * 360);
    setRotation((r) => r + extraTurns);
    window.setTimeout(() => {
      setSpinning(false);
      setPicked(PK_DARES[idx]);
      onResult?.(PK_DARES[idx]);
    }, 2200);
  };

  return (
    <Modal open={open} onClose={onClose} title="Vòng Quay Hình Phạt PK 🎡">
      <div className="space-y-4 text-center">
        <div className="relative w-44 h-44 mx-auto flex items-center justify-center">
          <div className="absolute -top-2 z-10 text-[20px]">▼</div>
          <div
            style={{
              transform: `rotate(${rotation}deg)`,
              transition: spinning ? 'transform 2.2s cubic-bezier(0.16, 1, 0.3, 1)' : undefined,
              background:
                'conic-gradient(#176451 0deg 60deg, #EAF3E9 60deg 120deg, #C88B2B 120deg 180deg, #245D4E 180deg 240deg, #F0445D 240deg 300deg, #D9E878 300deg 360deg)',
            }}
            className="w-40 h-40 rounded-full border-4 border-white shadow-xl flex items-center justify-center"
          >
            <span className="w-12 h-12 rounded-full bg-white text-[#176451] font-display font-black text-[13px] flex items-center justify-center shadow">
              PK
            </span>
          </div>
        </div>

        {picked ? (
          <div className="p-3.5 rounded-2xl bg-[#EAF3E9] dark:bg-[#173026] border border-[#176451]/30 text-[15px] font-extrabold text-[#176451] dark:text-[#8FE3C4] animate-vtop-pop">
            {picked}
          </div>
        ) : (
          <p className="text-[13.5px] vtop-muted">Quay ngẫu nhiên hình phạt vui cho Idol thua trận PK!</p>
        )}

        <Button fullWidth onClick={spin} loading={spinning}>
          {spinning ? 'Đang quay...' : picked ? 'Quay lại lần nữa 🎡' : 'Quay hình phạt ngay!'}
        </Button>
      </div>
    </Modal>
  );
}

export function MysteryBoxButton({
  roomId,
  recipientId,
}: {
  roomId: string;
  recipientId: string;
}) {
  const { user, updateCoinBalance } = useAuth();
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);

  if (!user) return null;

  const openBox = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await apiRequest<{
        multiplier: number;
        pkPoints: number;
        coinBalance: number;
        isJackpot: boolean;
      }>('/engagement/mystery-box', {
        method: 'POST',
        body: JSON.stringify({ roomId, recipientId }),
      });
      updateCoinBalance(res.coinBalance);
      showToast(
        res.isJackpot
          ? `🔥 JACKPOT HỘP MÙ ×${res.multiplier}! +${res.pkPoints} điểm PK!`
          : `🎁 Hộp Mù nổ ×${res.multiplier}! +${res.pkPoints} điểm cho phòng LIVE`,
        'success',
      );
    } catch (err: any) {
      showToast(err.message || 'Không thể mở Hộp Mù', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      disabled={busy}
      onClick={openBox}
      className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#C88B2B] text-white text-[12px] font-extrabold shadow cursor-pointer pressable disabled:opacity-60"
    >
      🎁 Hộp Mù (50)
    </button>
  );
}
