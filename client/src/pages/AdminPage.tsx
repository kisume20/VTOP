import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Shield, AlertTriangle, CheckCircle2, Ban } from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { Button, EmptyState, LoadingIndicator, Switch, Tabs } from '../components/ui';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatCoins, formatVnd } from '../lib/format';

export function AdminPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();
  const [tab, setTab] = useState<'overview' | 'users' | 'reports' | 'flags' | 'audit'>('overview');
  const [stats, setStats] = useState<any>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [flags, setFlags] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const isAllowed = ['moderator', 'admin', 'super_admin'].includes(user?.role || '');

  const load = async () => {
    if (!isAllowed) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [dRes, uRes, rRes, fRes, lRes] = await Promise.all([
        apiRequest<{ stats: any }>('/admin/dashboard', { skipDedup: true }),
        apiRequest<{ users: any[] }>('/admin/users', { skipDedup: true }),
        apiRequest<{ reports: any[] }>('/admin/reports', { skipDedup: true }),
        apiRequest<{ flags: any[] }>('/admin/flags', { skipDedup: true }),
        apiRequest<{ logs: any[] }>('/admin/audit-logs', { skipDedup: true }).catch(() => ({ logs: [] })),
      ]);
      setStats(dRes.stats);
      setUsers(uRes.users);
      setReports(rRes.reports);
      setFlags(fRes.flags);
      setLogs(lRes.logs);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [user?.role]);

  if (!isAllowed) {
    return (
      <AppShell>
        <div className="p-4">
          <EmptyState
            icon={<Shield className="w-10 h-10 text-[#E41E3F]" />}
            title="Không có quyền truy cập"
            description="Trang quản trị chỉ dành cho Moderator và Admin VTOP."
            action={<Button onClick={() => navigate('/')}>Về trang chủ</Button>}
          />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="vtop-surface px-4 pt-3 pb-2 flex items-center justify-between">
        <h1 className="text-[20px] font-bold flex items-center gap-2">
          <Shield className="w-6 h-6 text-[#1877F2]" /> VTOP Admin Panel
        </h1>
        <span className="text-[12px] px-2.5 py-1 rounded-full bg-[#1877F2]/15 text-[#1877F2] font-bold uppercase">
          {user?.role}
        </span>
      </div>

      <Tabs
        tabs={[
          { id: 'overview', label: 'Tổng quan' },
          { id: 'users', label: 'Người dùng', count: users.length },
          { id: 'reports', label: 'Báo cáo', count: reports.filter((r) => r.status === 'open').length },
          { id: 'flags', label: 'Cờ tính năng' },
          { id: 'audit', label: 'Audit Log' },
        ]}
        activeId={tab}
        onChange={(id) => setTab(id as any)}
      />

      {loading ? (
        <LoadingIndicator />
      ) : (
        <div className="p-3 space-y-2.5">
          {tab === 'overview' && stats && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {[
                ['Tổng người dùng', stats.totalUsers],
                ['LIVE đang phát', stats.activeLiveRooms],
                ['PK đang diễn ra', stats.activePkBattles],
                ['Báo cáo chờ xử lý', stats.openReports],
                ['Tổng bài viết', stats.totalPosts],
                ['Tổng Reels', stats.totalReels],
                ['Tổng quà tặng (Coin)', formatCoins(stats.totalGiftVolumeCoins)],
                ['Doanh thu nạp (VND)', formatVnd(stats.totalTopupVnd)],
                ['RAM Server (MB)', `${stats.serverMemoryMb} MB`],
                ['Uptime (giây)', `${stats.uptimeSeconds}s`],
              ].map(([k, v]) => (
                <div key={String(k)} className="vtop-surface rounded-xl border vtop-border p-3.5">
                  <div className="text-[13px] vtop-muted">{k}</div>
                  <div className="text-[19px] font-bold mt-0.5">{v}</div>
                </div>
              ))}
            </div>
          )}

          {tab === 'users' &&
            users.map((u) => (
              <div key={u.id} className="vtop-surface rounded-xl border vtop-border p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-[15px] font-bold">{u.display_name} (@{u.username})</div>
                    <div className="text-[12px] vtop-muted">{u.email} · {u.role} · {u.status} · {formatCoins(u.coin_balance)} Coin</div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={async () => {
                      await apiRequest(`/admin/users/${u.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ verified: !u.verified }),
                      });
                      showToast('Đã cập nhật trạng thái xác minh');
                      load();
                    }}
                  >
                    <CheckCircle2 className="w-4 h-4" /> {u.verified ? 'Bỏ tích xanh' : 'Cấp tích xanh'}
                  </Button>
                  <Button
                    size="sm"
                    variant={u.status === 'active' ? 'danger' : 'success'}
                    onClick={async () => {
                      await apiRequest(`/admin/users/${u.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ status: u.status === 'active' ? 'suspended' : 'active' }),
                      });
                      showToast('Đã cập nhật trạng thái tài khoản');
                      load();
                    }}
                  >
                    <Ban className="w-4 h-4" /> {u.status === 'active' ? 'Tạm khóa 24h' : 'Mở khóa'}
                  </Button>
                </div>
              </div>
            ))}

          {tab === 'reports' &&
            (reports.length === 0 ? (
              <EmptyState title="Không có báo cáo vi phạm" />
            ) : (
              reports.map((r) => (
                <div key={r.id} className="vtop-surface rounded-xl border vtop-border p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[14px] font-bold flex items-center gap-1 text-[#E41E3F]">
                      <AlertTriangle className="w-4 h-4" /> {r.target_type.toUpperCase()} — {r.reason}
                    </span>
                    <span className="text-[12px] px-2 py-0.5 rounded vtop-surface-2 font-semibold">{r.status}</span>
                  </div>
                  {r.details && <p className="text-[14px] vtop-muted">{r.details}</p>}
                  <div className="text-[12px] vtop-muted">Người báo cáo: {r.reporter_name}</div>
                  {r.status === 'open' && (
                    <div className="flex gap-2 pt-1">
                      <Button
                        size="sm"
                        onClick={async () => {
                          await apiRequest(`/admin/reports/${r.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ status: 'resolved', actionTaken: 'Đã xử lý vi phạm' }),
                          });
                          load();
                        }}
                      >
                        Đánh dấu đã xử lý
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
                          await apiRequest(`/admin/reports/${r.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ status: 'dismissed' }),
                          });
                          load();
                        }}
                      >
                        Bỏ qua
                      </Button>
                    </div>
                  )}
                </div>
              ))
            ))}

          {tab === 'flags' && (
            <div className="vtop-surface rounded-2xl border vtop-border p-4 divide-y vtop-border">
              {flags.map((f) => (
                <Switch
                  key={f.key}
                  checked={Boolean(f.enabled)}
                  label={f.key}
                  description={f.description}
                  onChange={async (val) => {
                    await apiRequest(`/admin/flags/${f.key}`, {
                      method: 'PATCH',
                      body: JSON.stringify({ enabled: val }),
                    });
                    showToast(`Đã cập nhật cờ ${f.key}`);
                    load();
                  }}
                />
              ))}
            </div>
          )}

          {tab === 'audit' &&
            logs.map((l) => (
              <div key={l.id} className="vtop-surface rounded-xl border vtop-border p-3 text-[13px]">
                <div className="font-bold text-[#1877F2]">{l.action}</div>
                <div className="vtop-muted">
                  Actor: {l.actor_username || l.actor_id || 'system'} · Target: {l.target_type || '-'} · {l.created_at}
                </div>
              </div>
            ))}
        </div>
      )}
    </AppShell>
  );
}
