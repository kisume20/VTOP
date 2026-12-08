import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar, Coins, Eye, Radio, Sparkles, Swords, Users } from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { Avatar, Button, EmptyState, Input, LoadingIndicator } from '../components/ui';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatCoins } from '../lib/format';

export function CreatorCenterPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [schedTitle, setSchedTitle] = useState('');
  const [schedTime, setSchedTime] = useState('');

  const load = async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest('/creator/dashboard', { skipDedup: true });
      setData(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [user?.id]);

  if (!user) {
    return (
      <AppShell>
        <div className="p-4">
          <EmptyState title="Trung tâm Nhà sáng tạo VTOP" description="Đăng nhập để xem thống kê LIVE, Reels, PK và người ủng hộ." action={<Button onClick={() => navigate('/auth')}>Đăng nhập</Button>} />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="p-3 space-y-3">
        <div className="vtop-surface rounded-2xl border vtop-border p-4 flex items-center justify-between">
          <div>
            <h1 className="text-[20px] font-bold flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#176451]" /> Trung tâm sáng tạo
            </h1>
            <p className="text-[13px] vtop-muted">Cấp độ nhà sáng tạo: Lv.{data?.overview?.creatorLevel || 1}</p>
          </div>
          <Button size="sm" variant="danger" onClick={() => navigate('/live')}>
            Phát LIVE
          </Button>
        </div>

        {loading || !data ? (
          <LoadingIndicator />
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {[
                { icon: Users, label: 'Người theo dõi', val: data.overview.followerCount },
                { icon: Eye, label: 'Lượt xem Reels', val: data.overview.totalReelViews },
                { icon: Radio, label: 'Phiên LIVE', val: data.overview.totalLiveSessions },
                { icon: Swords, label: 'Thắng PK', val: `${data.overview.pkWins}/${data.overview.pkTotal}` },
                { icon: Coins, label: 'Quà đã nhận (Coin)', val: formatCoins(data.overview.creatorEarningsCoins) },
              ].map((m) => (
                <div key={m.label} className="vtop-surface rounded-xl border vtop-border p-3.5">
                  <div className="flex items-center gap-1.5 text-[13px] vtop-muted mb-1">
                    <m.icon className="w-4 h-4 text-[#176451]" /> {m.label}
                  </div>
                  <div className="text-[20px] font-bold">{m.val}</div>
                </div>
              ))}
            </div>

            {/* Live Schedule */}
            <div className="vtop-surface rounded-2xl border vtop-border p-4 space-y-3">
              <h2 className="text-[17px] font-bold flex items-center gap-2">
                <Calendar className="w-5 h-5 text-[#176451]" /> Lịch livestream sắp tới
              </h2>
              <div className="space-y-2">
                <Input placeholder="Chủ đề buổi LIVE..." value={schedTitle} onChange={(e) => setSchedTitle(e.target.value)} />
                <div className="flex gap-2">
                  <Input type="datetime-local" value={schedTime} onChange={(e) => setSchedTime(e.target.value)} />
                  <Button
                    onClick={async () => {
                      if (!schedTitle.trim() || !schedTime) return;
                      await apiRequest('/creator/schedules', {
                        method: 'POST',
                        body: JSON.stringify({ title: schedTitle.trim(), scheduledAt: schedTime }),
                      });
                      setSchedTitle('');
                      setSchedTime('');
                      showToast('Đã đặt lịch livestream!', 'success');
                      load();
                    }}
                  >
                    Đặt lịch
                  </Button>
                </div>
              </div>
              {data.schedules.map((s: any) => (
                <div key={s.id} className="p-3 rounded-xl vtop-surface-2 text-[14px]">
                  <div className="font-bold">{s.title}</div>
                  <div className="vtop-muted text-[13px]">{s.scheduled_at}</div>
                </div>
              ))}
            </div>

            {/* Top Supporters */}
            <div className="vtop-surface rounded-2xl border vtop-border p-4 space-y-2.5">
              <h2 className="text-[17px] font-bold">Top người ủng hộ</h2>
              {data.topSupporters.length === 0 ? (
                <p className="text-[14px] vtop-muted">Chưa có dữ liệu quà tặng.</p>
              ) : (
                data.topSupporters.map((s: any, i: number) => (
                  <div key={s.user.id} className="flex items-center justify-between py-1.5">
                    <div className="flex items-center gap-2.5">
                      <span className="w-6 text-center font-bold text-[#176451]">#{i + 1}</span>
                      <Avatar src={s.user.avatarUrl} name={s.user.displayName} size="sm" />
                      <span className="text-[15px] font-semibold">{s.user.displayName}</span>
                    </div>
                    <span className="text-[14px] font-bold text-[#C88B2B]">{formatCoins(s.totalCoins)} Coin</span>
                  </div>
                ))
              )}
            </div>

            {/* Payout Eligibility Notice */}
            <div className="vtop-surface rounded-2xl border vtop-border p-4 space-y-1.5">
              <h2 className="text-[16px] font-bold">Quy đổi thu nhập &amp; Rút tiền</h2>
              <p className="text-[14px] vtop-muted">
                {data.payoutsEnabled
                  ? 'Tài khoản của bạn có thể gửi yêu cầu rút tiền sau khi hoàn tất xác minh danh tính KYC.'
                  : 'Tính năng rút tiền thật đang tạm khóa cho đến khi hoàn tất quy trình xác minh danh tính (KYC) và đối soát pháp lý.'}
              </p>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
