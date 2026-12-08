import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, KeyRound, LogOut, Moon, ShieldCheck, Smartphone, Sun, Trash2 } from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { Button, Input, Switch } from '../components/ui';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';

export function SettingsPage() {
  const navigate = useNavigate();
  const { user, logout, refreshMe } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { showToast } = useToast();

  const [sessions, setSessions] = useState<any[]>([]);
  const [blockedUsers, setBlockedUsers] = useState<any[]>([]);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [totpSecret, setTotpSecret] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [disable2faPassword, setDisable2faPassword] = useState('');

  const load = async () => {
    if (!user) return;
    const [sRes, bRes] = await Promise.all([
      apiRequest<{ sessions: any[] }>('/auth/sessions', { skipDedup: true }),
      apiRequest<{ users: any[] }>('/users/blocked/list', { skipDedup: true }),
    ]);
    setSessions(sRes.sessions);
    setBlockedUsers(bRes.users);
  };

  useEffect(() => {
    load();
  }, [user?.id]);

  if (!user) {
    navigate('/auth');
    return null;
  }

  return (
    <AppShell>
      <div className="p-3 space-y-3">
        <h1 className="text-[22px] font-bold px-1">Cài đặt &amp; Quyền riêng tư</h1>

        {/* Appearance */}
        <div className="vtop-surface rounded-2xl border vtop-border p-4">
          <Switch
            checked={theme === 'dark'}
            onChange={toggleTheme}
            label={theme === 'dark' ? 'Chế độ Tối (Dark Mode)' : 'Chế độ Sáng (Light Mode)'}
            description="Đồng bộ giao diện mobile thoải mái cho mắt"
          />
          <div className="flex items-center gap-2 text-[13px] vtop-muted">
            {theme === 'dark' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            <span>Đang dùng giao diện {theme === 'dark' ? 'tối' : 'sáng'}</span>
          </div>
        </div>

        {/* Privacy */}
        <div className="vtop-surface rounded-2xl border vtop-border p-4 divide-y vtop-border">
          <h2 className="text-[17px] font-bold pb-2">Quyền riêng tư</h2>
          <Switch
            checked={user.showOnlineStatus}
            onChange={async (v) => {
              await apiRequest('/auth/privacy', { method: 'PATCH', body: JSON.stringify({ showOnlineStatus: v }) });
              refreshMe();
            }}
            label="Hiển thị trạng thái đang hoạt động"
          />
          <Switch
            checked={user.showLiveHistory}
            onChange={async (v) => {
              await apiRequest('/auth/privacy', { method: 'PATCH', body: JSON.stringify({ showLiveHistory: v }) });
              refreshMe();
            }}
            label="Hiển thị lịch sử LIVE công khai"
          />
          <Switch
            checked={user.showSupporterRank}
            onChange={async (v) => {
              await apiRequest('/auth/privacy', { method: 'PATCH', body: JSON.stringify({ showSupporterRank: v }) });
              refreshMe();
            }}
            label="Cho phép hiển thị trong BXH người ủng hộ"
          />
        </div>

        {/* Security & 2FA */}
        <div className="vtop-surface rounded-2xl border vtop-border p-4 space-y-3">
          <h2 className="text-[17px] font-bold flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#176451]" /> Bảo mật &amp; Xác thực 2 bước (2FA)
          </h2>
          {user.twoFactorEnabled ? (
            <div className="space-y-2">
              <Input
                type="password"
                placeholder="Nhập mật khẩu để xác nhận tắt 2FA"
                value={disable2faPassword}
                onChange={(e) => setDisable2faPassword(e.target.value)}
              />
              <Button
                variant="secondary"
                onClick={async () => {
                  try {
                    await apiRequest('/auth/2fa/disable', {
                      method: 'POST',
                      body: JSON.stringify({ password: disable2faPassword }),
                    });
                    setDisable2faPassword('');
                    await refreshMe();
                    showToast('Đã tắt xác thực 2 bước', 'success');
                  } catch (err: any) {
                    showToast(err.message || 'Không thể tắt 2FA', 'error');
                  }
                }}
              >
                Tắt 2FA
              </Button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {!totpSecret ? (
                <Button
                  variant="secondary"
                  onClick={async () => {
                    const res = await apiRequest<any>('/auth/2fa/setup', { method: 'POST' });
                    setTotpSecret(res.secret);
                    if (res.devCurrentCode) showToast(`Mã 2FA thử nghiệm: ${res.devCurrentCode}`, 'info');
                  }}
                >
                  Thiết lập 2FA
                </Button>
              ) : (
                <div className="space-y-2">
                  <div className="text-[13px] vtop-muted break-all">Mã bí mật: <strong>{totpSecret}</strong></div>
                  <Input label="Nhập mã 6 số để kích hoạt" value={totpCode} onChange={(e) => setTotpCode(e.target.value)} />
                  <Button
                    onClick={async () => {
                      await apiRequest('/auth/2fa/enable', { method: 'POST', body: JSON.stringify({ code: totpCode }) });
                      setTotpSecret(null);
                      setTotpCode('');
                      await refreshMe();
                      showToast('Đã bật 2FA thành công!', 'success');
                    }}
                  >
                    Xác nhận bật 2FA
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* Change password */}
          <div className="pt-3 border-t vtop-border space-y-2.5">
            <div className="text-[15px] font-bold flex items-center gap-1.5">
              <KeyRound className="w-4 h-4" /> Đổi mật khẩu
            </div>
            <Input type="password" placeholder="Mật khẩu hiện tại" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
            <Input type="password" placeholder="Mật khẩu mới (tối thiểu 8 ký tự)" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
            <Button
              variant="secondary"
              onClick={async () => {
                try {
                  await apiRequest('/auth/change-password', {
                    method: 'POST',
                    body: JSON.stringify({ currentPassword, newPassword }),
                  });
                  setCurrentPassword('');
                  setNewPassword('');
                  showToast('Đổi mật khẩu thành công!', 'success');
                } catch (err: any) {
                  showToast(err.message || 'Đổi mật khẩu thất bại', 'error');
                }
              }}
            >
              Cập nhật mật khẩu
            </Button>
          </div>
        </div>

        {/* Active Sessions */}
        <div className="vtop-surface rounded-2xl border vtop-border p-4 space-y-2.5">
          <h2 className="text-[17px] font-bold flex items-center gap-2">
            <Smartphone className="w-5 h-5 text-[#176451]" /> Thiết bị đã đăng nhập ({sessions.length})
          </h2>
          {sessions.map((s) => (
            <div key={s.id} className="flex items-center justify-between py-2 border-b last:border-b-0 vtop-border">
              <div>
                <div className="text-[14px] font-bold">
                  {s.deviceName} {s.isCurrent && <span className="text-[#31A24C]">(Hiện tại)</span>}
                </div>
                <div className="text-[12px] vtop-muted">{s.ipAddress || 'Local'} · {s.lastActiveAt}</div>
              </div>
              {!s.isCurrent && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    await apiRequest(`/auth/sessions/${s.id}`, { method: 'DELETE' });
                    showToast('Đã đăng xuất thiết bị từ xa');
                    load();
                  }}
                >
                  Đăng xuất
                </Button>
              )}
            </div>
          ))}
        </div>

        {/* Blocked Users */}
        {blockedUsers.length > 0 && (
          <div className="vtop-surface rounded-2xl border vtop-border p-4 space-y-2">
            <h2 className="text-[17px] font-bold">Người dùng đã chặn</h2>
            {blockedUsers.map((u) => (
              <div key={u.id} className="flex items-center justify-between py-1.5">
                <span className="text-[15px] font-medium">{u.displayName} (@{u.username})</span>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={async () => {
                    await apiRequest(`/users/${u.id}/relation/block`, { method: 'DELETE' });
                    showToast('Đã bỏ chặn');
                    load();
                  }}
                >
                  Bỏ chặn
                </Button>
              </div>
            ))}
          </div>
        )}

        {/* Data export & Account Actions */}
        <div className="vtop-surface rounded-2xl border vtop-border p-4 space-y-2.5">
          <Button
            fullWidth
            variant="secondary"
            onClick={async () => {
              const data = await apiRequest('/auth/export-data');
              const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `vtop-data-${user.username}.json`;
              a.click();
              URL.revokeObjectURL(url);
              showToast('Đã tải xuống dữ liệu cá nhân', 'success');
            }}
          >
            <Download className="w-4 h-4" /> Tải xuống dữ liệu cá nhân
          </Button>

          <Button
            fullWidth
            variant="danger"
            onClick={async () => {
              await logout();
              navigate('/auth');
            }}
          >
            <LogOut className="w-4 h-4" /> Đăng xuất
          </Button>

          <Button
            fullWidth
            variant="ghost"
            className="text-[#F0445D]"
            onClick={async () => {
              const pw = window.prompt('Nhập mật khẩu của bạn để xác nhận xóa tài khoản vĩnh viễn:');
              if (!pw) return;
              try {
                await apiRequest('/auth/account', { method: 'DELETE', body: JSON.stringify({ password: pw }) });
                await logout();
                navigate('/auth');
              } catch (err: any) {
                showToast(err.message || 'Không thể xóa tài khoản', 'error');
              }
            }}
          >
            <Trash2 className="w-4 h-4" /> Xóa tài khoản vĩnh viễn
          </Button>
        </div>
      </div>
    </AppShell>
  );
}
