import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Input } from '../components/ui';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export function AuthPage() {
  const navigate = useNavigate();
  const { loginWithTokens } = useAuth();
  const { showToast } = useToast();
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [needs2fa, setNeeds2fa] = useState(false);

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');

  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await apiRequest<any>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password, totpCode: totpCode || undefined }),
      });
      if (res.requires2fa) {
        setNeeds2fa(true);
        showToast('Nhập mã xác thực 2 bước (2FA)', 'info');
        return;
      }
      await loginWithTokens(res.accessToken, res.refreshToken);
      showToast('Đăng nhập thành công!', 'success');
      navigate('/');
    } catch (err: any) {
      showToast(err.message || 'Đăng nhập thất bại', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await apiRequest<any>('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ username, email, password, displayName }),
      });
      await loginWithTokens(res.accessToken, res.refreshToken);
      showToast('Chào mừng bạn đến với VTOP!', 'success');
      navigate('/');
    } catch (err: any) {
      showToast(err.message || 'Đăng ký thất bại', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (!otpSent) {
        const res = await apiRequest<any>('/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ email }),
        });
        setOtpSent(true);
        showToast(res.devOtp ? `Mã OTP thử nghiệm: ${res.devOtp}` : res.message, 'info');
      } else {
        await apiRequest('/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ email, code: resetCode, newPassword }),
        });
        showToast('Đặt lại mật khẩu thành công!', 'success');
        setMode('login');
        setOtpSent(false);
      }
    } catch (err: any) {
      showToast(err.message || 'Thao tác thất bại', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="vtop-shell justify-center items-center px-5 py-10">
      <div className="w-full max-w-[460px]">
      <div className="text-center mb-8">
        <div className="w-16 h-16 rounded-2xl bg-[#1877F2] text-white text-[34px] font-bold flex items-center justify-center mx-auto mb-3">
          V
        </div>
        <h1 className="text-[28px] font-bold text-[#1877F2]">VTOP</h1>
        <p className="text-[15px] vtop-muted mt-1">Kết nối bạn bè, Reels, Livestream &amp; Đấu PK</p>
      </div>

      <div className="vtop-surface rounded-2xl border vtop-border p-5 space-y-4">
        {mode === 'login' && (
          <form onSubmit={handleLogin} className="space-y-3.5">
            <h2 className="text-[20px] font-bold">Đăng nhập</h2>
            <Input
              label="Email, Username hoặc Số điện thoại"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="Ví dụ: minhanh_live"
              required
            />
            <Input
              label="Mật khẩu"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Nhập mật khẩu"
              required
            />
            {needs2fa && (
              <Input
                label="Mã xác thực 2FA (6 số)"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="000000"
                required
              />
            )}
            <Button type="submit" fullWidth size="lg" loading={loading}>
              Đăng nhập
            </Button>
            <div className="flex items-center justify-between pt-2 text-[14px]">
              <button type="button" onClick={() => setMode('forgot')} className="text-[#1877F2] font-semibold cursor-pointer py-2">
                Quên mật khẩu?
              </button>
              <button type="button" onClick={() => setMode('register')} className="text-[#1877F2] font-semibold cursor-pointer py-2">
                Tạo tài khoản mới
              </button>
            </div>
          </form>
        )}

        {mode === 'register' && (
          <form onSubmit={handleRegister} className="space-y-3.5">
            <h2 className="text-[20px] font-bold">Đăng ký tài khoản VTOP</h2>
            <Input
              label="Tên hiển thị"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Nguyễn Minh Anh"
              required
            />
            <Input
              label="Username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="minhanh_99"
              required
            />
            <Input
              label="Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ban@example.com"
              required
            />
            <Input
              label="Mật khẩu (tối thiểu 8 ký tự)"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Tối thiểu 8 ký tự"
              minLength={8}
              required
            />
            <Button type="submit" fullWidth size="lg" variant="success" loading={loading}>
              Đăng ký ngay
            </Button>
            <button
              type="button"
              onClick={() => setMode('login')}
              className="w-full text-center text-[14px] text-[#1877F2] font-semibold py-2 cursor-pointer"
            >
              Đã có tài khoản? Đăng nhập
            </button>
          </form>
        )}

        {mode === 'forgot' && (
          <form onSubmit={handleForgot} className="space-y-3.5">
            <h2 className="text-[20px] font-bold">Đặt lại mật khẩu</h2>
            <Input
              label="Email đã đăng ký"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            {otpSent && (
              <>
                <Input label="Mã OTP (6 số)" value={resetCode} onChange={(e) => setResetCode(e.target.value)} required />
                <Input
                  label="Mật khẩu mới"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  minLength={8}
                  required
                />
              </>
            )}
            <Button type="submit" fullWidth size="lg" loading={loading}>
              {otpSent ? 'Xác nhận đặt lại mật khẩu' : 'Gửi mã OTP'}
            </Button>
            <button
              type="button"
              onClick={() => setMode('login')}
              className="w-full text-center text-[14px] text-[#1877F2] font-semibold py-2 cursor-pointer"
            >
              Quay lại đăng nhập
            </button>
          </form>
        )}
      </div>
      </div>
    </div>
  );
}
