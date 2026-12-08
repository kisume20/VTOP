import React, { useEffect, useState } from 'react';
import { Gift, Sparkles } from 'lucide-react';
import type { UserSummary } from '@vtop/shared';
import { Avatar, Button, Modal } from '../ui';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { useToast } from '../../context/ToastContext';

interface RedEnvelopeItem {
  id: string;
  scopeType: 'feed' | 'live';
  scopeId: string | null;
  totalCoins: number;
  remainingCoins: number;
  totalSlots: number;
  remainingSlots: number;
  message: string;
  claimedByMe: boolean;
  myClaimAmount: number | null;
  sender: UserSummary;
}

export function RedEnvelopeBar({
  scopeType,
  scopeId = null,
  compact = false,
}: {
  scopeType: 'feed' | 'live';
  scopeId?: string | null;
  compact?: boolean;
}) {
  const { user, updateCoinBalance } = useAuth();
  const { socket } = useSocket();
  const { showToast } = useToast();

  const [envelopes, setEnvelopes] = useState<RedEnvelopeItem[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [totalCoins, setTotalCoins] = useState(200);
  const [totalSlots, setTotalSlots] = useState(5);
  const [message, setMessage] = useState('Chúc mọi người may mắn phát tài! 🧧');
  const [creating, setCreating] = useState(false);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [wonPopup, setWonPopup] = useState<{ amount: number; senderName: string; message: string } | null>(null);

  const load = async () => {
    try {
      const qs = new URLSearchParams({ scopeType });
      if (scopeId) qs.set('scopeId', scopeId);
      const res = await apiRequest<{ envelopes: RedEnvelopeItem[] }>(`/engagement/envelopes?${qs.toString()}`, {
        skipDedup: true,
      });
      setEnvelopes(res.envelopes);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    load();
  }, [scopeType, scopeId]);

  useEffect(() => {
    if (!socket) return;
    const onNew = (env: RedEnvelopeItem) => {
      if (env.scopeType !== scopeType) return;
      if (scopeId && env.scopeId !== scopeId) return;
      setEnvelopes((prev) => (prev.some((x) => x.id === env.id) ? prev : [env, ...prev]));
      showToast(`🧧 ${env.sender.displayName} vừa thả Lì Xì ${env.totalCoins} Coin!`, 'info');
    };
    const onUpdated = (p: { envelopeId: string; remainingSlots: number; remainingCoins: number }) => {
      setEnvelopes((prev) =>
        prev
          .map((x) =>
            x.id === p.envelopeId
              ? { ...x, remainingSlots: p.remainingSlots, remainingCoins: p.remainingCoins }
              : x,
          )
          .filter((x) => x.remainingSlots > 0 || x.claimedByMe),
      );
    };
    socket.on('envelope:new', onNew);
    socket.on('envelope:updated', onUpdated);
    return () => {
      socket.off('envelope:new', onNew);
      socket.off('envelope:updated', onUpdated);
    };
  }, [socket, scopeType, scopeId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setCreating(true);
    try {
      const res = await apiRequest<{ envelope: RedEnvelopeItem; coinBalance: number }>('/engagement/envelopes', {
        method: 'POST',
        body: JSON.stringify({ scopeType, scopeId, totalCoins, totalSlots, message: message.trim() || 'Lì xì may mắn! 🧧' }),
      });
      updateCoinBalance(res.coinBalance);
      setEnvelopes((prev) => (prev.some((x) => x.id === res.envelope.id) ? prev : [res.envelope, ...prev]));
      setCreateOpen(false);
      showToast(`🧧 Đã thả Lì Xì ${totalCoins} Coin (${totalSlots} bao)!`, 'success');
    } catch (err: any) {
      showToast(err.message || 'Không thể thả Lì Xì', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleClaim = async (env: RedEnvelopeItem) => {
    if (!user) {
      showToast('Hãy đăng nhập để mở Lì Xì may mắn!', 'info');
      return;
    }
    setClaimingId(env.id);
    try {
      const res = await apiRequest<{ amountCoins: number; coinBalance: number; remainingSlots: number }>(
        `/engagement/envelopes/${env.id}/claim`,
        { method: 'POST' },
      );
      updateCoinBalance(res.coinBalance);
      setWonPopup({ amount: res.amountCoins, senderName: env.sender.displayName, message: env.message });
      setEnvelopes((prev) =>
        prev
          .map((x) =>
            x.id === env.id
              ? { ...x, claimedByMe: true, myClaimAmount: res.amountCoins, remainingSlots: res.remainingSlots }
              : x,
          )
          .filter((x) => x.remainingSlots > 0 || x.claimedByMe),
      );
    } catch (err: any) {
      showToast(err.message || 'Không thể mở Lì Xì', 'error');
      load();
    } finally {
      setClaimingId(null);
    }
  };

  // In LiveRoom compact mode, show floating pill(s) + quick drop button
  if (compact) {
    return (
      <>
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {user && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F0445D] text-white text-[12px] font-extrabold shadow cursor-pointer pressable"
            >
              🧧 Thả Lì Xì
            </button>
          )}
          {envelopes.map((env) => (
            <button
              key={env.id}
              type="button"
              disabled={env.claimedByMe || claimingId === env.id}
              onClick={() => handleClaim(env)}
              className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-gradient-to-r from-[#D92B45] to-[#F0445D] text-white border border-[#F5D77E]/70 text-[12px] font-extrabold shadow cursor-pointer disabled:opacity-70"
            >
              <span>🧧</span>
              <span>
                {env.claimedByMe
                  ? `Đã nhận +${env.myClaimAmount} Coin`
                  : `${env.sender.displayName.split(' ')[0]} · Còn ${env.remainingSlots} bao`}
              </span>
            </button>
          ))}
        </div>

        <CreateEnvelopeModal
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          totalCoins={totalCoins}
          setTotalCoins={setTotalCoins}
          totalSlots={totalSlots}
          setTotalSlots={setTotalSlots}
          message={message}
          setMessage={setMessage}
          creating={creating}
          onSubmit={handleCreate}
        />

        <WonEnvelopeModal wonPopup={wonPopup} onClose={() => setWonPopup(null)} />
      </>
    );
  }

  return (
    <>
      <div className="vtop-elevated rounded-[24px] p-4 mx-3 sm:mx-0 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-9 h-9 rounded-xl bg-[#FFEEF2] dark:bg-[#321922] text-[20px] flex items-center justify-center">
              🧧
            </span>
            <div>
              <h3 className="text-[15px] font-extrabold leading-tight">Lì Xì Mưa Coin</h3>
              <p className="text-[12px] vtop-muted">Mở bao lì xì ngẫu nhiên nhận VTOP Coin thật</p>
            </div>
          </div>
          {user && (
            <Button size="sm" variant="primary" onClick={() => setCreateOpen(true)}>
              <Gift className="w-4 h-4" /> Thả Lì Xì
            </Button>
          )}
        </div>

        {envelopes.length === 0 ? (
          <div className="p-3 rounded-2xl vtop-surface-2 text-[13px] vtop-muted text-center">
            Chưa có bao lì xì nào đang mở. Hãy là người đầu tiên thả Lì Xì cho cộng đồng! 🧧
          </div>
        ) : (
          <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
            {envelopes.map((env) => (
              <div
                key={env.id}
                className="vtop-envelope-card w-[240px] shrink-0 p-3.5 rounded-[20px] bg-gradient-to-br from-[#C8233C] to-[#E63950] text-white border border-[#F5D77E]/50 shadow-md flex flex-col justify-between gap-2.5"
              >
                <div className="flex items-center gap-2">
                  <Avatar src={env.sender.avatarUrl} name={env.sender.displayName} size="xs" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-extrabold truncate">{env.sender.displayName}</div>
                    <div className="text-[11px] text-[#FFE8A3] font-bold">
                      {env.totalCoins.toLocaleString('vi-VN')} Coin · Còn {env.remainingSlots}/{env.totalSlots} bao
                    </div>
                  </div>
                </div>
                <div className="text-[12.5px] text-white/95 line-clamp-1">{env.message}</div>
                <button
                  type="button"
                  disabled={env.claimedByMe || claimingId === env.id}
                  onClick={() => handleClaim(env)}
                  className="w-full py-2 rounded-xl bg-[#FFE38A] hover:bg-[#FFD75E] text-[#7A200E] text-[13px] font-black cursor-pointer disabled:opacity-75 transition"
                >
                  {env.claimedByMe
                    ? `✓ Đã nhận +${env.myClaimAmount} Coin`
                    : claimingId === env.id
                      ? 'Đang mở...'
                      : 'Mở Lì Xì ngay 🧧'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <CreateEnvelopeModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        totalCoins={totalCoins}
        setTotalCoins={setTotalCoins}
        totalSlots={totalSlots}
        setTotalSlots={setTotalSlots}
        message={message}
        setMessage={setMessage}
        creating={creating}
        onSubmit={handleCreate}
      />

      <WonEnvelopeModal wonPopup={wonPopup} onClose={() => setWonPopup(null)} />
    </>
  );
}

function CreateEnvelopeModal({
  open,
  onClose,
  totalCoins,
  setTotalCoins,
  totalSlots,
  setTotalSlots,
  message,
  setMessage,
  creating,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  totalCoins: number;
  setTotalCoins: (n: number) => void;
  totalSlots: number;
  setTotalSlots: (n: number) => void;
  message: string;
  setMessage: (s: string) => void;
  creating: boolean;
  onSubmit: (e: React.FormEvent) => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title="Thả Lì Xì Mưa Coin 🧧">
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label className="block text-[13px] font-bold mb-1.5">Tổng số VTOP Coin</label>
          <div className="grid grid-cols-4 gap-2 mb-2">
            {[100, 200, 500, 1000].map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setTotalCoins(v)}
                className={`py-2 rounded-xl text-[13px] font-extrabold border cursor-pointer ${
                  totalCoins === v ? 'bg-[#176451] text-white border-[#176451]' : 'vtop-surface-2 vtop-border'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
          <input
            type="number"
            min={50}
            max={100000}
            value={totalCoins}
            onChange={(e) => setTotalCoins(Number(e.target.value) || 50)}
            className="w-full h-10 px-3.5 rounded-xl vtop-surface-2 border vtop-border text-[14px] outline-none"
          />
        </div>

        <div>
          <label className="block text-[13px] font-bold mb-1.5">Số lượng bao lì xì (chia ngẫu nhiên)</label>
          <input
            type="number"
            min={2}
            max={50}
            value={totalSlots}
            onChange={(e) => setTotalSlots(Number(e.target.value) || 2)}
            className="w-full h-10 px-3.5 rounded-xl vtop-surface-2 border vtop-border text-[14px] outline-none"
          />
        </div>

        <div>
          <label className="block text-[13px] font-bold mb-1.5">Lời chúc may mắn</label>
          <input
            value={message}
            onChange={(e) => setMessage(e.target.value.slice(0, 80))}
            className="w-full h-10 px-3.5 rounded-xl vtop-surface-2 border vtop-border text-[14px] outline-none"
          />
        </div>

        <Button type="submit" fullWidth loading={creating}>
          🧧 Thả ngay {totalCoins.toLocaleString('vi-VN')} Coin ({totalSlots} bao)
        </Button>
      </form>
    </Modal>
  );
}

function WonEnvelopeModal({
  wonPopup,
  onClose,
}: {
  wonPopup: { amount: number; senderName: string; message: string } | null;
  onClose: () => void;
}) {
  return (
    <Modal open={Boolean(wonPopup)} onClose={onClose} title="Chúc mừng nhận Lì Xì! 🧧">
      {wonPopup && (
        <div className="text-center space-y-4 py-2">
          <div className="w-20 h-20 mx-auto rounded-full bg-[#FFEEF2] flex items-center justify-center text-[44px] shadow">
            🧧
          </div>
          <div>
            <div className="text-[13px] vtop-muted">Lì xì từ {wonPopup.senderName}</div>
            <div className="text-[32px] font-display font-black text-[#C88B2B] mt-1 flex items-center justify-center gap-1.5">
              <Sparkles className="w-6 h-6" /> +{wonPopup.amount.toLocaleString('vi-VN')} Coin
            </div>
            <p className="text-[14px] vtop-muted mt-1">{wonPopup.message}</p>
          </div>
          <Button fullWidth onClick={onClose}>
            Tuyệt vời!
          </Button>
        </div>
      )}
    </Modal>
  );
}
