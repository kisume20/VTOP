import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Coins, Send } from 'lucide-react';
import type { GiftItem } from '@vtop/shared';
import { BottomSheet, Button } from '../ui';
import { apiRequest, generateIdempotencyKey } from '../../lib/api';
import { formatCoins } from '../../lib/format';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

export function GiftPanel({
  open,
  onClose,
  recipientId,
  recipientName,
  roomId,
}: {
  open: boolean;
  onClose: () => void;
  recipientId: string;
  recipientName: string;
  roomId?: string;
}) {
  const navigate = useNavigate();
  const { user, updateCoinBalance } = useAuth();
  const { showToast } = useToast();
  const [gifts, setGifts] = useState<GiftItem[]>([]);
  const [selected, setSelected] = useState<GiftItem | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!open) return;
    apiRequest<{ gifts: GiftItem[] }>('/gifts/catalog').then((res) => {
      setGifts(res.gifts);
      if (!selected && res.gifts.length > 0) setSelected(res.gifts[0]);
    });
  }, [open]);

  const handleSend = async (confirmLargeTx = false) => {
    if (!selected || !user) return;
    setSending(true);
    try {
      const res = await apiRequest<{ coinBalance: number; totalCoins: number }>('/gifts/send', {
        method: 'POST',
        body: JSON.stringify({
          idempotencyKey: generateIdempotencyKey('gift'),
          giftId: selected.id,
          recipientId,
          roomId: roomId || null,
          quantity,
          confirmLargeTx,
        }),
      });
      updateCoinBalance(res.coinBalance);
      showToast(`Đã tặng ${quantity}x ${selected.name} cho ${recipientName}!`, 'success');
    } catch (err: any) {
      if (err.code === 'CONFIRM_LARGE_TX') {
        if (window.confirm(err.message)) {
          await handleSend(true);
        }
      } else if (err.code === 'INSUFFICIENT_COINS') {
        showToast('Số dư Coin không đủ. Đang chuyển đến ví nạp Coin...', 'error');
        onClose();
        navigate('/wallet');
      } else {
        showToast(err.message || 'Không thể gửi quà', 'error');
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose} title={`Tặng quà cho ${recipientName}`}>
      <div className="space-y-4">
        <div className="flex items-center justify-between px-3 py-2 rounded-xl vtop-surface-2">
          <div className="flex items-center gap-2 font-bold text-[15px]">
            <Coins className="w-5 h-5 text-[#C88B2B]" />
            <span>{formatCoins(user?.coinBalance || 0)} VTOP Coin</span>
          </div>
          <Button size="sm" variant="secondary" onClick={() => { onClose(); navigate('/wallet'); }}>
            Nạp thêm
          </Button>
        </div>

        <div className="grid grid-cols-4 gap-2">
          {gifts.map((g) => {
            const active = selected?.id === g.id;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => setSelected(g)}
                className={`flex flex-col items-center justify-center p-2.5 rounded-xl border transition-colors cursor-pointer ${
                  active ? 'border-[#176451] bg-[#176451]/10' : 'vtop-border vtop-surface-2'
                }`}
              >
                <span className="text-[28px] leading-none mb-1">{g.icon}</span>
                <span className="text-[12px] font-semibold truncate w-full text-center">{g.name}</span>
                <span className="text-[12px] text-[#C88B2B] font-bold">{formatCoins(g.coinPrice)}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t vtop-border">
          <div className="flex items-center gap-1.5">
            {[1, 5, 10, 50].map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => setQuantity(q)}
                className={`min-w-[40px] min-h-[40px] px-2 rounded-lg text-[14px] font-bold cursor-pointer ${
                  quantity === q ? 'bg-[#176451] text-white' : 'vtop-surface-2'
                }`}
              >
                x{q}
              </button>
            ))}
          </div>

          <Button onClick={() => handleSend(false)} loading={sending} disabled={!selected}>
            <Send className="w-4 h-4" />
            <span>Gửi ({formatCoins((selected?.coinPrice || 0) * quantity)})</span>
          </Button>
        </div>
      </div>
    </BottomSheet>
  );
}
