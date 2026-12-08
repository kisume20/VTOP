import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  Eye,
  EyeOff,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  User as UserIcon,
  X,
} from 'lucide-react';
import { Button } from '../components/ui';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

type Screen =
  | 'login-methods'
  | 'login-qr'
  | 'login-form'
  | 'forgot'
  | 'register-methods'
  | 'register-step1-dob'
  | 'register-step2-creds'
  | 'register-step3-id';

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);
const CURRENT_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: 90 }, (_, i) => CURRENT_YEAR - i);

function checkPasswordRules(pw: string) {
  const lenOk = pw.length >= 8 && pw.length <= 20;
  const mixOk = /[A-Za-z]/.test(pw) && /[0-9]/.test(pw) && /[^A-Za-z0-9]/.test(pw);
  return { lenOk, mixOk, allOk: lenOk && mixOk };
}

export function AuthPage() {
  const navigate = useNavigate();
  const { loginWithTokens } = useAuth();
  const { showToast } = useToast();

  const [screen, setScreen] = useState<Screen>('login-methods');
  const [loginTab, setLoginTab] = useState<'email' | 'phone'>('email');

  // Login state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [totpCode, setTotpCode] = useState('');
  const [needs2fa, setNeeds2fa] = useState(false);

  // QR countdown state (TikTok 60s QR session)
  const [qrSeconds, setQrSeconds] = useState(60);
  const [qrSeed, setQrSeed] = useState(() => Math.floor(100000 + Math.random() * 900000));

  // Multi-step Register state (TikTok 3-step flow: DOB -> Email/PW -> VTOP ID)
  const [birthMonth, setBirthMonth] = useState('');
  const [birthDay, setBirthDay] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [regTab, setRegTab] = useState<'email' | 'phone'>('email');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [showRegPw, setShowRegPw] = useState(false);
  const [regUsername, setRegUsername] = useState('');
  const [regDisplayName, setRegDisplayName] = useState('');

  // Forgot password state (TikTok inline OTP send + 60s resend timer)
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPw, setShowNewPw] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);

  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (screen !== 'login-qr') return;
    setQrSeconds(60);
    const t = window.setInterval(() => {
      setQrSeconds((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(t);
  }, [screen, qrSeed]);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const t = window.setTimeout(() => setOtpCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(t);
  }, [otpCooldown]);

  const isRegisterMode = screen.startsWith('register');

  const goBack = () => {
    if (screen === 'login-qr' || screen === 'login-form') setScreen('login-methods');
    else if (screen === 'forgot') setScreen('login-form');
    else if (screen === 'register-step1-dob') setScreen('register-methods');
    else if (screen === 'register-step2-creds') setScreen('register-step1-dob');
    else if (screen === 'register-step3-id') setScreen('register-step2-creds');
  };

  const canGoBack = screen !== 'login-methods' && screen !== 'register-methods';

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim() || !password) return;
    setLoading(true);
    try {
      const res = await apiRequest<any>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier: identifier.trim(), password, totpCode: totpCode || undefined }),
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
      showToast(err.message || 'Tài khoản hoặc mật khẩu không chính xác', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleNextDob = (e: React.FormEvent) => {
    e.preventDefault();
    if (!birthMonth || !birthDay || !birthYear) return;
    const age = CURRENT_YEAR - Number(birthYear);
    if (age < 13) {
      showToast('Bạn cần đủ 13 tuổi trở lên để đăng ký VTOP', 'error');
      return;
    }
    setScreen('register-step2-creds');
  };

  const regPwRules = checkPasswordRules(regPassword);
  const newPwRules = checkPasswordRules(newPassword);

  const handleNextCreds = (e: React.FormEvent) => {
    e.preventDefault();
    if (!regEmail.trim() || !regPwRules.allOk) return;
    if (!regUsername) {
      const base = regEmail.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '').toLowerCase() || 'vtopuser';
      setRegUsername(`${base}_${Math.floor(10 + Math.random() * 89)}`);
    }
    if (!regDisplayName) {
      setRegDisplayName(regEmail.split('@')[0]);
    }
    setScreen('register-step3-id');
  };

  const handleRegisterFinish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regUsername.trim() || !regDisplayName.trim()) return;
    setLoading(true);
    try {
      const emailToUse = regEmail.includes('@') ? regEmail.trim() : `${regUsername.trim()}@vtop.local`;
      const res = await apiRequest<any>('/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          username: regUsername.trim(),
          email: emailToUse,
          password: regPassword,
          displayName: regDisplayName.trim(),
        }),
      });
      await loginWithTokens(res.accessToken, res.refreshToken);
      showToast('Chào mừng bạn đến với VTOP! 🎉', 'success');
      navigate('/');
    } catch (err: any) {
      showToast(err.message || 'Đăng ký thất bại', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSendResetOtp = async () => {
    if (!forgotEmail.trim() || otpCooldown > 0) return;
    try {
      const res = await apiRequest<any>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: forgotEmail.trim() }),
      });
      setOtpCooldown(60);
      showToast(res.devOtp ? `Mã xác nhận 6 số: ${res.devOtp}` : res.message || 'Đã gửi mã xác nhận!', 'info');
    } catch (err: any) {
      showToast(err.message || 'Không thể gửi mã xác nhận', 'error');
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotEmail.trim() || resetCode.trim().length < 6 || !newPwRules.allOk) return;
    setLoading(true);
    try {
      await apiRequest('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email: forgotEmail.trim(), code: resetCode.trim(), newPassword }),
      });
      showToast('Đặt lại mật khẩu thành công! Hãy đăng nhập ngay.', 'success');
      setIdentifier(forgotEmail.trim());
      setPassword('');
      setScreen('login-form');
    } catch (err: any) {
      showToast(err.message || 'Mã xác nhận không hợp lệ hoặc đã hết hạn', 'error');
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (id: string, pw: string) => {
    setIdentifier(id);
    setPassword(pw);
    setScreen('login-form');
  };

  return (
    <div className="min-h-[100dvh] w-full flex items-center justify-center p-4 bg-[var(--vtop-bg)]">
      {/* TikTok-Style Centered Auth Modal Card */}
      <div className="w-full max-w-[468px] vtop-elevated rounded-[24px] shadow-2xl overflow-hidden flex flex-col animate-vtop-pop">
        {/* Top Modal Bar: Back ← | VTOP Emblem | Close X */}
        <div className="px-5 pt-4 pb-2 flex items-center justify-between">
          <div className="w-9 h-9 flex items-center justify-start">
            {canGoBack && (
              <button
                type="button"
                onClick={goBack}
                aria-label="Quay lại"
                className="w-9 h-9 rounded-full vtop-surface-2 hover:brightness-95 flex items-center justify-center cursor-pointer transition"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-[11px] bg-[#176451] text-[#D9E878] font-display font-black text-[18px] -rotate-[5deg] flex items-center justify-center shadow-sm">
              V
            </span>
            <span className="text-[19px] vtop-brand-text">VTOP</span>
          </div>

          <button
            type="button"
            onClick={() => navigate('/')}
            aria-label="Đóng"
            className="w-9 h-9 rounded-full vtop-surface-2 hover:brightness-95 flex items-center justify-center cursor-pointer transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Dynamic Screen Body */}
        <div key={screen} className="px-7 pt-3 pb-6 animate-vtop-pop min-h-[380px] flex flex-col justify-center">
          {/* 1. LOGIN METHOD PICKER (100% TikTok) */}
          {screen === 'login-methods' && (
            <div className="space-y-3">
              <h1 className="text-[26px] font-extrabold text-center tracking-tight mb-5">Đăng nhập vào VTOP</h1>

              <button
                type="button"
                onClick={() => setScreen('login-qr')}
                className="w-full h-[46px] px-4 rounded-xl vtop-surface border vtop-border hover:bg-black/[0.03] dark:hover:bg-white/[0.04] flex items-center relative font-bold text-[14.5px] cursor-pointer transition pressable"
              >
                <QrCode className="w-5 h-5 absolute left-4 text-[#176451]" />
                <span className="w-full text-center">Sử dụng mã QR</span>
              </button>

              <button
                type="button"
                onClick={() => setScreen('login-form')}
                className="w-full h-[46px] px-4 rounded-xl vtop-surface border vtop-border hover:bg-black/[0.03] dark:hover:bg-white/[0.04] flex items-center relative font-bold text-[14.5px] cursor-pointer transition pressable"
              >
                <UserIcon className="w-5 h-5 absolute left-4 text-[#176451]" />
                <span className="w-full text-center">Số điện thoại / Email / VTOP ID</span>
              </button>

              <div className="flex items-center gap-3 py-2">
                <div className="flex-1 h-px bg-[var(--vtop-border)]" />
                <span className="text-[12px] font-semibold vtop-muted">Tài khoản trải nghiệm nhanh</span>
                <div className="flex-1 h-px bg-[var(--vtop-border)]" />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => fillDemo('minhanh_live', 'Creator@Vtop2026!')}
                  className="h-[42px] px-3 rounded-xl vtop-surface-2 hover:brightness-95 text-[13px] font-bold cursor-pointer transition"
                >
                  🎙️ Minh Anh (Creator)
                </button>
                <button
                  type="button"
                  onClick={() => fillDemo('vtop_admin', 'Admin@Vtop2026!')}
                  className="h-[42px] px-3 rounded-xl vtop-surface-2 hover:brightness-95 text-[13px] font-bold cursor-pointer transition"
                >
                  👑 VTOP Admin
                </button>
              </div>
            </div>
          )}

          {/* 2. QR CODE LOGIN (100% TikTok Web QR) */}
          {screen === 'login-qr' && (
            <div className="text-center space-y-4">
              <h1 className="text-[24px] font-extrabold tracking-tight">Đăng nhập bằng mã QR</h1>

              <div className="relative w-[196px] h-[196px] mx-auto p-3 rounded-2xl bg-white border vtop-border shadow-sm flex items-center justify-center">
                {/* Crisp Deterministic QR Pattern */}
                <svg viewBox="0 0 21 21" className={`w-full h-full ${qrSeconds === 0 ? 'opacity-20 blur-[1px]' : ''}`}>
                  <rect width="21" height="21" fill="#ffffff" />
                  {/* Corner finders */}
                  <path d="M1 1h6v6H1V1zm1 1v4h4V2H2zm1 1h2v2H3V3z" fill="#176451" />
                  <path d="M14 1h6v6h-6V1zm1 1v4h4V2h-4zm1 1h2v2h-2V3z" fill="#176451" />
                  <path d="M1 14h6v6H1v-6zm1 1v4h4v-4H2zm1 1h2v2H3v-2z" fill="#176451" />
                  {/* Dynamic data dots */}
                  {Array.from({ length: 64 }, (_, i) => {
                    const x = 8 + (i % 12);
                    const y = 8 + Math.floor(i / 12);
                    if (x > 19 || y > 19) return null;
                    const on = ((qrSeed >> (i % 16)) + i * 7) % 3 !== 0;
                    return on ? <rect key={i} x={x} y={y} width="1" height="1" fill="#202522" /> : null;
                  })}
                  <rect x="9" y="2" width="3" height="2" fill="#202522" />
                  <rect x="2" y="9" width="4" height="2" fill="#202522" />
                  <rect x="9" y="5" width="2" height="2" fill="#176451" />
                </svg>

                {qrSeconds === 0 && (
                  <button
                    type="button"
                    onClick={() => setQrSeed(Math.floor(100000 + Math.random() * 900000))}
                    className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-white/80 rounded-2xl text-[#176451] font-extrabold text-[13px] cursor-pointer"
                  >
                    <RefreshCw className="w-6 h-6" />
                    Mã hết hạn · Làm mới
                  </button>
                )}
              </div>

              <div className="text-[12.5px] font-bold text-[#176451]">
                {qrSeconds > 0 ? `Mã có hiệu lực trong ${qrSeconds}s` : 'Mã QR đã hết hạn'}
              </div>

              <ol className="text-left text-[13px] vtop-muted space-y-1.5 bg-[var(--vtop-surface-2)] rounded-2xl p-3.5">
                <li>1. Mở ứng dụng VTOP trên điện thoại của bạn</li>
                <li>2. Vào mục <strong>Hồ sơ</strong> → chạm biểu tượng quét mã ở góc trên</li>
                <li>3. Quét mã QR và xác nhận đăng nhập trên thiết bị này</li>
              </ol>
            </div>
          )}

          {/* 3. TIKTOK LOGIN FORM (Tabbed Email/VTOP ID | Phone + Show/Hide PW + Forgot) */}
          {screen === 'login-form' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <h1 className="text-[25px] font-extrabold text-center tracking-tight">Đăng nhập</h1>

              <div className="flex items-center justify-between text-[13.5px] border-b vtop-border pb-2">
                <span className="font-bold">
                  {loginTab === 'email' ? 'Email hoặc VTOP ID' : 'Số điện thoại'}
                </span>
                <button
                  type="button"
                  onClick={() => setLoginTab((t) => (t === 'email' ? 'phone' : 'email'))}
                  className="text-[12.5px] font-bold vtop-muted hover:text-[#176451] cursor-pointer"
                >
                  {loginTab === 'email' ? 'Đăng nhập bằng SĐT' : 'Đăng nhập bằng Email / VTOP ID'}
                </button>
              </div>

              <div className="space-y-3">
                <input
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={loginTab === 'email' ? 'Ví dụ: minhanh_live' : 'Nhập số điện thoại'}
                  autoFocus
                  required
                  className="w-full h-[46px] px-4 rounded-xl vtop-surface-2 border border-transparent focus:border-[#176451] text-[15px] outline-none transition"
                />

                <div className="relative flex items-center">
                  <input
                    type={showPw ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Nhập mật khẩu"
                    required
                    className="w-full h-[46px] pl-4 pr-11 rounded-xl vtop-surface-2 border border-transparent focus:border-[#176451] text-[15px] outline-none transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    aria-label={showPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    className="absolute right-3 vtop-muted hover:text-[var(--vtop-text)] cursor-pointer"
                  >
                    {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {needs2fa && (
                  <input
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    placeholder="Nhập mã xác thực 2FA (6 số)"
                    maxLength={6}
                    className="w-full h-[46px] px-4 rounded-xl vtop-surface-2 border border-[#176451] text-[15px] outline-none"
                  />
                )}
              </div>

              <div className="flex justify-start">
                <button
                  type="button"
                  onClick={() => {
                    setForgotEmail(identifier.includes('@') ? identifier : '');
                    setScreen('forgot');
                  }}
                  className="text-[12.5px] font-bold vtop-muted hover:text-[#176451] hover:underline cursor-pointer"
                >
                  Quên mật khẩu?
                </button>
              </div>

              <Button
                type="submit"
                fullWidth
                size="lg"
                loading={loading}
                disabled={!identifier.trim() || !password}
              >
                Đăng nhập
              </Button>
            </form>
          )}

          {/* 4. TIKTOK FORGOT / RESET PASSWORD */}
          {screen === 'forgot' && (
            <form onSubmit={handleResetPassword} className="space-y-3.5">
              <h1 className="text-[24px] font-extrabold text-center tracking-tight">Đặt lại mật khẩu</h1>
              <p className="text-[13px] vtop-muted text-center">Nhập địa chỉ email để nhận mã xác nhận 6 chữ số.</p>

              <input
                type="email"
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
                placeholder="Địa chỉ email"
                required
                className="w-full h-[46px] px-4 rounded-xl vtop-surface-2 border border-transparent focus:border-[#176451] text-[15px] outline-none"
              />

              {/* TikTok Inline "Nhập mã 6 chữ số | Gửi mã" */}
              <div className="flex items-stretch rounded-xl overflow-hidden vtop-surface-2 border border-transparent focus-within:border-[#176451]">
                <input
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value.slice(0, 6))}
                  placeholder="Nhập mã 6 chữ số"
                  maxLength={6}
                  className="flex-1 h-[46px] px-4 bg-transparent text-[15px] outline-none"
                />
                <button
                  type="button"
                  disabled={!forgotEmail.trim() || otpCooldown > 0}
                  onClick={handleSendResetOtp}
                  className="px-4 border-l vtop-border text-[13px] font-extrabold text-[#176451] disabled:opacity-45 cursor-pointer shrink-0"
                >
                  {otpCooldown > 0 ? `Gửi lại (${otpCooldown}s)` : 'Gửi mã'}
                </button>
              </div>

              <div className="relative flex items-center">
                <input
                  type={showNewPw ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Mật khẩu mới"
                  className="w-full h-[46px] pl-4 pr-11 rounded-xl vtop-surface-2 border border-transparent focus:border-[#176451] text-[15px] outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPw((v) => !v)}
                  className="absolute right-3 vtop-muted cursor-pointer"
                >
                  {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {/* TikTok Live Password Rules */}
              <div className="space-y-1 text-[12px] pt-0.5">
                <div className="font-bold vtop-muted">Mật khẩu của bạn phải bao gồm:</div>
                <div className={`flex items-center gap-1.5 ${newPwRules.lenOk ? 'text-[#176451] font-bold' : 'vtop-muted'}`}>
                  <Check className="w-3.5 h-3.5" /> 8 đến 20 ký tự
                </div>
                <div className={`flex items-center gap-1.5 ${newPwRules.mixOk ? 'text-[#176451] font-bold' : 'vtop-muted'}`}>
                  <Check className="w-3.5 h-3.5" /> Chữ cái, số và ký tự đặc biệt
                </div>
              </div>

              <Button
                type="submit"
                fullWidth
                size="lg"
                loading={loading}
                disabled={!forgotEmail.trim() || resetCode.trim().length < 6 || !newPwRules.allOk}
              >
                Đặt lại mật khẩu
              </Button>
            </form>
          )}

          {/* 5. REGISTER METHOD PICKER (100% TikTok) */}
          {screen === 'register-methods' && (
            <div className="space-y-3">
              <h1 className="text-[26px] font-extrabold text-center tracking-tight mb-5">Đăng ký VTOP</h1>

              <button
                type="button"
                onClick={() => setScreen('register-step1-dob')}
                className="w-full h-[46px] px-4 rounded-xl vtop-surface border vtop-border hover:bg-black/[0.03] dark:hover:bg-white/[0.04] flex items-center relative font-bold text-[14.5px] cursor-pointer transition pressable"
              >
                <Smartphone className="w-5 h-5 absolute left-4 text-[#176451]" />
                <span className="w-full text-center">Sử dụng số điện thoại hoặc email</span>
              </button>

              <div className="p-3.5 rounded-2xl vtop-surface-2 text-[12.5px] vtop-muted text-center flex items-center justify-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#176451] shrink-0" />
                <span>Tạo tài khoản trong 3 bước nhanh: Ngày sinh → Bảo mật → VTOP ID</span>
              </div>
            </div>
          )}

          {/* 6. REGISTER STEP 1 — BIRTHDAY GATE (100% TikTok) */}
          {screen === 'register-step1-dob' && (
            <form onSubmit={handleNextDob} className="space-y-4">
              <h1 className="text-[24px] font-extrabold text-center tracking-tight">Đăng ký</h1>
              <div>
                <div className="text-[14.5px] font-bold mb-2">Ngày sinh của bạn là ngày nào?</div>
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={birthMonth}
                    onChange={(e) => setBirthMonth(e.target.value)}
                    className="h-[44px] px-3 rounded-xl vtop-surface-2 border vtop-border text-[14px] outline-none focus:border-[#176451]"
                  >
                    <option value="">Tháng</option>
                    {MONTHS.map((m) => (
                      <option key={m} value={m}>
                        Tháng {m}
                      </option>
                    ))}
                  </select>
                  <select
                    value={birthDay}
                    onChange={(e) => setBirthDay(e.target.value)}
                    className="h-[44px] px-3 rounded-xl vtop-surface-2 border vtop-border text-[14px] outline-none focus:border-[#176451]"
                  >
                    <option value="">Ngày</option>
                    {DAYS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                  <select
                    value={birthYear}
                    onChange={(e) => setBirthYear(e.target.value)}
                    className="h-[44px] px-3 rounded-xl vtop-surface-2 border vtop-border text-[14px] outline-none focus:border-[#176451]"
                  >
                    <option value="">Năm</option>
                    {YEARS.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
                <p className="text-[12px] vtop-muted mt-2">
                  Ngày sinh của bạn sẽ không được hiển thị công khai.
                </p>
              </div>

              <Button type="submit" fullWidth size="lg" disabled={!birthMonth || !birthDay || !birthYear}>
                Tiếp
              </Button>
            </form>
          )}

          {/* 7. REGISTER STEP 2 — EMAIL/PHONE + LIVE PASSWORD RULES */}
          {screen === 'register-step2-creds' && (
            <form onSubmit={handleNextCreds} className="space-y-4">
              <h1 className="text-[24px] font-extrabold text-center tracking-tight">Tạo tài khoản</h1>

              <div className="flex items-center justify-between text-[13.5px] border-b vtop-border pb-2">
                <span className="font-bold">{regTab === 'email' ? 'Email' : 'Số điện thoại'}</span>
                <button
                  type="button"
                  onClick={() => setRegTab((t) => (t === 'email' ? 'phone' : 'email'))}
                  className="text-[12.5px] font-bold vtop-muted hover:text-[#176451] cursor-pointer"
                >
                  {regTab === 'email' ? 'Đăng ký bằng SĐT' : 'Đăng ký bằng Email'}
                </button>
              </div>

              <input
                type={regTab === 'email' ? 'email' : 'tel'}
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                placeholder={regTab === 'email' ? 'Địa chỉ email' : 'Số điện thoại'}
                autoFocus
                required
                className="w-full h-[46px] px-4 rounded-xl vtop-surface-2 border border-transparent focus:border-[#176451] text-[15px] outline-none"
              />

              <div className="relative flex items-center">
                <input
                  type={showRegPw ? 'text' : 'password'}
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="Mật khẩu"
                  required
                  className="w-full h-[46px] pl-4 pr-11 rounded-xl vtop-surface-2 border border-transparent focus:border-[#176451] text-[15px] outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowRegPw((v) => !v)}
                  className="absolute right-3 vtop-muted cursor-pointer"
                >
                  {showRegPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              <div className="space-y-1 text-[12px]">
                <div className="font-bold vtop-muted">Mật khẩu của bạn phải bao gồm:</div>
                <div className={`flex items-center gap-1.5 ${regPwRules.lenOk ? 'text-[#176451] font-bold' : 'vtop-muted'}`}>
                  <Check className="w-3.5 h-3.5" /> 8 đến 20 ký tự
                </div>
                <div className={`flex items-center gap-1.5 ${regPwRules.mixOk ? 'text-[#176451] font-bold' : 'vtop-muted'}`}>
                  <Check className="w-3.5 h-3.5" /> Chữ cái, số và ký tự đặc biệt
                </div>
              </div>

              <Button type="submit" fullWidth size="lg" disabled={!regEmail.trim() || !regPwRules.allOk}>
                Tiếp
              </Button>
            </form>
          )}

          {/* 8. REGISTER STEP 3 — CREATE VTOP ID (100% TikTok) */}
          {screen === 'register-step3-id' && (
            <form onSubmit={handleRegisterFinish} className="space-y-4">
              <h1 className="text-[24px] font-extrabold text-center tracking-tight">Tạo VTOP ID</h1>
              <p className="text-[13px] vtop-muted text-center">
                Bạn luôn có thể thay đổi VTOP ID và tên hiển thị sau này.
              </p>

              <div className="space-y-3">
                <div>
                  <label className="block text-[13px] font-bold mb-1">VTOP ID (Username)</label>
                  <div className="relative flex items-center">
                    <span className="absolute left-3.5 vtop-muted font-bold">@</span>
                    <input
                      value={regUsername}
                      onChange={(e) => setRegUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, ''))}
                      placeholder="vtop_user"
                      required
                      className="w-full h-[46px] pl-8 pr-4 rounded-xl vtop-surface-2 border border-transparent focus:border-[#176451] text-[15px] outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[13px] font-bold mb-1">Tên hiển thị</label>
                  <input
                    value={regDisplayName}
                    onChange={(e) => setRegDisplayName(e.target.value)}
                    placeholder="Nguyễn Văn A"
                    required
                    className="w-full h-[46px] px-4 rounded-xl vtop-surface-2 border border-transparent focus:border-[#176451] text-[15px] outline-none"
                  />
                </div>
              </div>

              <Button
                type="submit"
                fullWidth
                size="lg"
                loading={loading}
                disabled={!regUsername.trim() || !regDisplayName.trim()}
              >
                Đăng ký ngay
              </Button>
            </form>
          )}
        </div>

        {/* TikTok Legal Terms Line */}
        <div className="px-8 pb-4 text-center text-[11.5px] vtop-muted leading-relaxed">
          Bằng việc tiếp tục, bạn đồng ý với <strong>Điều khoản dịch vụ</strong> và xác nhận đã đọc{' '}
          <strong>Chính sách quyền riêng tư</strong> của VTOP.
        </div>

        {/* TikTok Sticky Bottom Switcher Footer */}
        <div className="border-t vtop-border py-4 text-center text-[14.5px] vtop-surface">
          {isRegisterMode ? (
            <>
              Bạn đã có tài khoản?{' '}
              <button
                type="button"
                onClick={() => setScreen('login-methods')}
                className="font-extrabold text-[#176451] hover:underline cursor-pointer"
              >
                Đăng nhập
              </button>
            </>
          ) : (
            <>
              Bạn không có tài khoản?{' '}
              <button
                type="button"
                onClick={() => setScreen('register-methods')}
                className="font-extrabold text-[#176451] hover:underline cursor-pointer"
              >
                Đăng ký
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
