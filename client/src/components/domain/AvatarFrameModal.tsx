import React, { useEffect, useState } from 'react';
import { Check, Sparkles } from 'lucide-react';
import { Button, LoadingIndicator, Modal } from '../ui';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

export const FRAME_STYLES: Record<string, string> = {
  none: 'ring-4 ring-[var(--vtop-surface)]',
  emerald: 'ring-4 ring-[#176451] shadow-[0_0_16px_rgba(23,100,81,0.45)]',
  gold: 'ring-4 ring-[#C88B2B] shadow-[0_0_18px_rgba(200,139,43,0.55)]',
  pink: 'ring-4 ring-[#FF8FC8] shadow-[0_0_18px_rgba(255,143,200,0.55)]',
  diamond: 'ring-4 ring-[#36D8FF] shadow-[0_0_20px_rgba(54,216,255,0.65)]',
};

export function AvatarFrameModal({
  open,
  onClose,
  onEquipped,
}: {
  open: boolean;
  onClose: () => void;
  onEquipped?: (frameId: string) => void;
}) {
  const { updateCoinBalance } = useAuth();
  const { showToast } = useToast();
  const [currentFrame, setCurrentFrame] = useState('none');
  const [frames, setFrames] = useState<Array<{ id: string; name: string; price: number }>>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    apiRequest<{ currentFrame: string; frames: Array<{ id: string; name: string; price: number }> }>('/engagement/frames', {
      skipDedup: true,
    })
      .then((res) => {
        setCurrentFrame(res.currentFrame);
        setFrames(res.frames);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [open]);

  const equip = async (frameId: string) => {
    setBusyId(frameId);
    try {
      const res = await apiRequest<{ frameId: string; coinBalance: number; charged: number }>('/engagement/frames/equip', {
        method: 'POST',
        body: JSON.stringify({ frameId }),
      });
      setCurrentFrame(res.frameId);
      updateCoinBalance(res.coinBalance);
      onEquipped?.(res.frameId);
      showToast('✨ Đã trang bị khung Avatar mới!', 'success');
    } catch (err: any) {
      showToast(err.message || 'Không thể trang bị khung Avatar', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Cửa hàng Khung Avatar ✨">
      {loading ? (
        <LoadingIndicator />
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {frames.map((f) => {
            const active = currentFrame === f.id;
            return (
              <div
                key={f.id}
                className={`p-3.5 rounded-2xl border flex flex-col items-center gap-2.5 text-center transition ${
                  active ? 'bg-[#EAF3E9] dark:bg-[#173026] border-[#176451]' : 'vtop-surface-2 vtop-border'
                }`}
              >
                <div
                  className={`w-14 h-14 rounded-full bg-gradient-to-br from-[#E9A16D] to-[#AD5571] text-white font-bold flex items-center justify-center ${
                    FRAME_STYLES[f.id] || FRAME_STYLES.none
                  }`}
                >
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-[13.5px] font-extrabold">{f.name}</div>
                  <div className="text-[12px] vtop-muted">
                    {f.price === 0 ? 'Miễn phí' : `${f.price} Coin`}
                  </div>
                </div>
                <Button
                  size="sm"
                  fullWidth
                  variant={active ? 'secondary' : 'primary'}
                  disabled={active}
                  loading={busyId === f.id}
                  onClick={() => equip(f.id)}
                >
                  {active ? (
                    <>
                      <Check className="w-3.5 h-3.5" /> Đang dùng
                    </>
                  ) : f.price === 0 ? (
                    'Trang bị'
                  ) : (
                    `Mua · ${f.price}`
                  )}
                </Button>
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
