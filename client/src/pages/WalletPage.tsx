import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, Coins, ShieldCheck } from 'lucide-react';
import type { CoinPackage, WalletLedgerEntry } from '@vtop/shared';
import { AppShell } from '../components/layout/AppShell';
import { Button, EmptyState, Input, LoadingIndicator } from '../components/ui';
import { apiRequest, generateIdempotencyKey } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import { formatCoins, formatRelativeTime, formatVnd } from '../lib/format';
import { animateNumberRoll, handle3DTiltLeave, handle3DTiltMove, useStaggerReveal } from '../lib/gsapMotion';

export function WalletPage() {
  const navigate = useNavigate();
  const { user, updateCoinBalance } = useAuth();
  const { socket } = useSocket();
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [balance, setBalance] = useState(0);
  const [spendLimit, setSpendLimit] = useState(1000000);
  const [provider, setProvider] = useState('vtop-sandbox');
  const [packages, setPackages] = useState<CoinPackage[]>([]);
  const [ledger, setLedger] = useState<WalletLedgerEntry[]>([]);
  const [buyingId, setBuyingId] = useState<string | null>(null);
  const balanceRef = useRef<HTMLSpanElement>(null);
  const prevBalanceRef = useRef<number>(0);
  const packGridRef = useRef<HTMLDivElement>(null);

  useStaggerReveal(packGridRef, 'button', [packages.length]);

  useEffect(() => {
    animateNumberRoll(balanceRef.current, prevBalanceRef.current, balance, formatCoins);
    prevBalanceRef.current = balance;
  }, [balance]);

  const load = async (silent = false) => {
    if (!user) {
      setLoading(false);
      return;
    }
    if (!silent) setLoading(true);
    try {
      const res = await apiRequest<any>('/wallet', { skipDedup: true });
      setBalance(res.coinBalance);
      setSpendLimit(res.dailySpendLimit);
      setProvider(res.paymentProvider);
      setPackages(res.packages);
      setLedger(res.ledger);
      updateCoinBalance(res.coinBalance);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    load(false);
  }, [user?.id]);

  useEffect(() => {
    if (!socket || !user) return;
    const onBalance = () => load(true);
    socket.on('wallet:balance_updated', onBalance);
    return () => {
      socket.off('wallet:balance_updated', onBalance);
    };
  }, [socket, user?.id]);

  const handleTopup = async (pkg: CoinPackage) => {
    setBuyingId(pkg.id);
    try {
      const res = await apiRequest<any>('/wallet/checkout', {
        method: 'POST',
        body: JSON.stringify({ packageId: pkg.id, idempotencyKey: generateIdempotencyKey('topup') }),
      });

      if (res.sandboxAvailable) {
        // Confirm through server-side HMAC-verified sandbox webhook
        const confirm = await apiRequest<{ coinBalance: number }>('/wallet/sandbox/confirm-order', {
          method: 'POST',
          body: JSON.stringify({ orderId: res.order.id }),
        });
        updateCoinBalance(confirm.coinBalance);
        showToast(`Nạp thành công ${formatCoins(pkg.coins + pkg.bonusCoins)} VTOP Coin (Sandbox HMAC)!`, 'success');
        await load(true);
      } else {
        showToast(`Đã tạo đơn ${res.order.providerOrderId}. Coin sẽ tự động cộng sau khi cổng thanh toán xác nhận webhook.`, 'info');
      }
    } catch (err: any) {
      showToast(err.message || 'Nạp coin thất bại', 'error');
    } finally {
      setBuyingId(null);
    }
  };

  if (!user) {
    return (
      <AppShell>
        <div className="p-4">
          <EmptyState title="Ví VTOP Coin" description="Đăng nhập để xem số dư, nạp Coin và quản lý lịch sử giao dịch." action={<Button onClick={() => navigate('/auth')}>Đăng nhập</Button>} />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="p-3 space-y-3">
        {/* Vibrant Red-Gold 3D-Tilt VTOP Coin VIP Card */}
        <div
          onMouseMove={(e) => handle3DTiltMove(e, 4)}
          onMouseLeave={handle3DTiltLeave}
          className="vtop-elevated vtop-spotlight rounded-2xl p-6 space-y-3 relative overflow-hidden"
          style={{
            backgroundImage:
              'linear-gradient(130deg, rgba(255,184,0,0.22) 0%, rgba(24,27,36,0.96) 50%, rgba(255,46,91,0.2) 100%)',
          }}
        >
          <div className="flex items-center justify-between">
            <span className="text-[12px] uppercase tracking-[0.14em] font-extrabold text-[#C88B2B]">
              VTOP COIN · VIP VAULT
            </span>
            <span className="inline-flex items-center gap-1 text-[12px] px-2.5 py-0.5 rounded-full bg-[#68BD80]/15 text-[#68BD80] font-semibold">
              <ShieldCheck className="w-3.5 h-3.5" /> Sổ cái bất biến ({provider})
            </span>
          </div>
          <div className="flex items-center gap-3 text-[40px] font-extrabold tracking-tight font-mono-num">
            <Coins className="w-9 h-9 text-[#C88B2B]" />
            <span ref={balanceRef} data-testid="wallet-balance">{formatCoins(balance)}</span>
          </div>
          <div className="text-[13px] vtop-muted">
            Giới hạn chi tiêu ngày: <strong className="font-mono-num text-[var(--vtop-text)]">{formatCoins(spendLimit)} Coin</strong>
          </div>
        </div>

        {loading ? (
          <LoadingIndicator />
        ) : (
          <>
            {/* Coin Packages */}
            <div className="vtop-surface rounded-2xl border vtop-border p-4 space-y-3">
              <h2 className="text-[18px] font-bold">Nạp VTOP Coin</h2>
              <div ref={packGridRef} className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                {packages.map((pkg) => (
                  <button
                    key={pkg.id}
                    type="button"
                    disabled={buyingId === pkg.id}
                    onClick={() => handleTopup(pkg)}
                    className="p-3 rounded-xl border vtop-border vtop-surface-2 text-left flex flex-col justify-between gap-2 cursor-pointer pressable"
                  >
                    <div>
                      {pkg.badge && (
                        <span className="inline-block px-2 py-0.5 mb-1 rounded bg-[#176451]/15 text-[#176451] text-[11px] font-bold">
                          {pkg.badge}
                        </span>
                      )}
                      <div className="text-[18px] font-bold flex items-center gap-1">
                        <Coins className="w-4 h-4 text-[#C88B2B]" /> {formatCoins(pkg.coins)}
                      </div>
                      {pkg.bonusCoins > 0 && (
                        <div className="text-[12px] text-[#31A24C] font-semibold">+{formatCoins(pkg.bonusCoins)} thưởng</div>
                      )}
                    </div>
                    <div className="text-[15px] font-bold text-[#176451]">{formatVnd(pkg.priceVnd)}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Spend Limit */}
            <div className="vtop-surface rounded-2xl border vtop-border p-4 space-y-2.5">
              <h2 className="text-[16px] font-bold">Giới hạn chi tiêu trong ngày</h2>
              <div className="flex gap-2">
                <Input
                  type="number"
                  value={spendLimit}
                  onChange={(e) => setSpendLimit(Number(e.target.value))}
                />
                <Button
                  variant="secondary"
                  onClick={async () => {
                    await apiRequest('/wallet/spend-limit', {
                      method: 'PATCH',
                      body: JSON.stringify({ dailySpendLimit: spendLimit }),
                    });
                    showToast('Đã cập nhật giới hạn chi tiêu', 'success');
                  }}
                >
                  Lưu
                </Button>
              </div>
            </div>

            {/* Ledger History */}
            <div className="vtop-surface rounded-2xl border vtop-border p-4 space-y-3">
              <h2 className="text-[18px] font-bold">Lịch sử giao dịch</h2>
              {ledger.length === 0 ? (
                <EmptyState title="Chưa có giao dịch nào" />
              ) : (
                <div className="divide-y vtop-border">
                  {ledger.map((l) => {
                    const positive = l.amountCoins > 0;
                    return (
                      <div key={l.id} className="py-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                              positive ? 'bg-[#31A24C]/15 text-[#31A24C]' : 'bg-[#F0445D]/15 text-[#F0445D]'
                            }`}
                          >
                            {positive ? <ArrowDownLeft className="w-5 h-5" /> : <ArrowUpRight className="w-5 h-5" />}
                          </span>
                          <div className="min-w-0">
                            <div className="text-[14px] font-semibold truncate">{l.description}</div>
                            <div className="text-[12px] vtop-muted">{formatRelativeTime(l.createdAt)} · Số dư: {formatCoins(l.balanceAfter)}</div>
                          </div>
                        </div>
                        <div className={`text-[15px] font-bold shrink-0 ${positive ? 'text-[#31A24C]' : 'text-[#F0445D]'}`}>
                          {positive ? '+' : ''}
                          {formatCoins(l.amountCoins)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
