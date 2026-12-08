import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { BadgeCheck, Loader2, Search, X } from 'lucide-react';
import { getInitials } from '../../lib/format';
import { gsap, prefersReducedMotion } from '../../lib/gsapMotion';

/* 1. Button */
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  fullWidth?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  fullWidth = false,
  className = '',
  children,
  disabled,
  ...rest
}: ButtonProps) {
  const variantCls = {
    primary:
      'bg-[#176451] hover:bg-[#1D7861] text-white font-bold shadow-[0_3px_12px_rgba(23,100,81,0.28)]',
    secondary: 'vtop-surface-2 border vtop-border hover:border-[#176451]/45 font-bold',
    ghost: 'bg-transparent hover:bg-black/5 dark:hover:bg-white/10 font-semibold',
    danger: 'bg-[#F0445D] hover:bg-[#FF556E] text-white font-bold shadow-[0_4px_14px_rgba(240,68,93,0.34)]',
    success: 'bg-[#176451] hover:opacity-90 text-white font-bold',
  }[variant];

  const sizeCls = {
    sm: 'min-h-[40px] px-3.5 text-[14px]',
    md: 'min-h-[44px] px-4 text-[15px]',
    lg: 'min-h-[48px] px-5 text-[16px]',
  }[size];

  return (
    <button
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 rounded-lg font-semibold pressable cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${variantCls} ${sizeCls} ${
        fullWidth ? 'w-full' : ''
      } ${className}`}
      {...rest}
    >
      {loading && <Loader2 className="w-4 h-4 animate-spin" />}
      {children}
    </button>
  );
}

/* 2. IconButton (44x44px touch target) */
export function IconButton({
  label,
  badge,
  active,
  className = '',
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string; badge?: number; active?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`relative touch-target rounded-full pressable cursor-pointer ${
        active ? 'bg-[#EAF3E9] dark:bg-[#1F8A6E]/25 text-[#176451] dark:text-[#8FE3C4]' : 'vtop-surface-2'
      } ${className}`}
      {...rest}
    >
      {children}
      {typeof badge === 'number' && badge > 0 && (
        <span className="absolute -top-0.5 -right-0.5 min-w-[20px] h-[20px] px-1 rounded-full bg-[#F0445D] text-white text-[12px] font-bold flex items-center justify-center leading-none">
          {badge > 99 ? '99+' : badge}
        </span>
      )}
    </button>
  );
}

/* 3. Avatar & AvatarGroup */
export function Avatar({
  src,
  name,
  size = 'md',
  isOnline,
  verified,
  ring,
  className = '',
}: {
  src?: string | null;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  isOnline?: boolean;
  verified?: boolean;
  ring?: boolean;
  className?: string;
}) {
  const dim = {
    xs: 'w-7 h-7 text-[11px]',
    sm: 'w-9 h-9 text-[13px]',
    md: 'w-11 h-11 text-[15px]',
    lg: 'w-16 h-16 text-[20px]',
    xl: 'w-24 h-24 text-[28px]',
  }[size];

  return (
    <div className={`relative inline-flex shrink-0 ${className}`}>
      <div
        className={`${dim} rounded-full overflow-hidden flex items-center justify-center font-bold bg-gradient-to-br from-[#E9A16D] to-[#AD5571] text-white ${
          ring ? 'ring-2 ring-[#176451] ring-offset-2 ring-offset-[var(--vtop-surface)]' : ''
        }`}
      >
        {src ? (
          <img src={src} alt={name} className="w-full h-full object-cover" loading="lazy" />
        ) : (
          <span>{getInitials(name || 'V')}</span>
        )}
      </div>
      {isOnline && (
        <span
          className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-[#31A24C] border-2 border-[var(--vtop-surface)]"
          title="Đang hoạt động"
        />
      )}
      {verified && size !== 'xs' && (
        <BadgeCheck className="absolute -bottom-0.5 -right-0.5 w-4 h-4 text-[#176451] fill-[var(--vtop-surface)]" />
      )}
    </div>
  );
}

export function AvatarGroup({ users }: { users: Array<{ id: string; displayName: string; avatarUrl?: string | null }> }) {
  return (
    <div className="flex -space-x-2">
      {users.slice(0, 4).map((u) => (
        <Avatar key={u.id} src={u.avatarUrl} name={u.displayName} size="xs" className="ring-2 ring-[var(--vtop-surface)] rounded-full" />
      ))}
    </div>
  );
}

/* 4. Input, TextArea, SearchBar */
export function Input({
  label,
  error,
  className = '',
  ...rest
}: React.InputHTMLAttributes<HTMLInputElement> & { label?: string; error?: string }) {
  return (
    <label className="block w-full">
      {label && <span className="block text-[14px] font-semibold mb-1.5">{label}</span>}
      <input
        className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-lg vtop-surface-2 border border-transparent focus:border-[#176451] outline-none text-[16px] ${className}`}
        {...rest}
      />
      {error && <span className="block text-[13px] text-[#F0445D] mt-1">{error}</span>}
    </label>
  );
}

export function TextArea({
  label,
  className = '',
  ...rest
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string }) {
  return (
    <label className="block w-full">
      {label && <span className="block text-[14px] font-semibold mb-1.5">{label}</span>}
      <textarea
        className={`w-full px-3.5 py-2.5 rounded-lg vtop-surface-2 border border-transparent focus:border-[#176451] outline-none text-[16px] leading-relaxed resize-none ${className}`}
        {...rest}
      />
    </label>
  );
}

export function SearchBar({
  value,
  onChange,
  placeholder = 'Tìm kiếm trên VTOP...',
  onClear,
  onSubmit,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  onClear?: () => void;
  onSubmit?: () => void;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit?.();
      }}
      className="relative flex items-center w-full"
    >
      <Search className="w-5 h-5 vtop-muted absolute left-3.5 pointer-events-none" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full min-h-[44px] pl-11 pr-10 rounded-full vtop-surface-2 text-[16px] outline-none focus:ring-2 focus:ring-[#176451]"
      />
      {value && (
        <button
          type="button"
          onClick={() => {
            onChange('');
            onClear?.();
          }}
          aria-label="Xóa tìm kiếm"
          className="absolute right-2 w-8 h-8 rounded-full flex items-center justify-center vtop-muted"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </form>
  );
}

/* 5. Switch, Checkbox, Radio */
export function Switch({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="w-full flex items-center justify-between gap-3 py-3 text-left cursor-pointer min-h-[48px]"
    >
      <div>
        <div className="text-[16px] font-medium">{label}</div>
        {description && <div className="text-[13px] vtop-muted">{description}</div>}
      </div>
      <span
        className={`w-12 h-7 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
          checked ? 'bg-[#176451] justify-end' : 'bg-[#BCC0C4] dark:bg-[#4E4F50] justify-start'
        }`}
      >
        <span className="w-6 h-6 rounded-full bg-white shadow-sm" />
      </span>
    </button>
  );
}

/* 6. Tabs */
export function Tabs({
  tabs,
  activeId,
  onChange,
}: {
  tabs: Array<{ id: string; label: string; count?: number }>;
  activeId: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="flex overflow-x-auto no-scrollbar border-b vtop-border vtop-surface">
      {tabs.map((t) => {
        const active = t.id === activeId;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => onChange(t.id)}
            className={`shrink-0 flex-1 min-h-[44px] px-3 text-[15px] font-bold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              active ? 'border-[#176451] text-[#176451]' : 'border-transparent vtop-muted'
            }`}
          >
            {t.label}
            {typeof t.count === 'number' && t.count > 0 && (
              <span className="ml-1.5 text-[12px] px-1.5 py-0.5 rounded-full bg-[#176451]/15 text-[#176451]">
                {t.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* 7. BottomSheet & Modal (GSAP-powered smooth transitions) */
export function BottomSheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
}) {
  const backdropRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  useEffect(() => {
    if (!open || prefersReducedMotion() || !backdropRef.current || !sheetRef.current) return;
    gsap.fromTo(backdropRef.current, { opacity: 0 }, { opacity: 1, duration: 0.2, ease: 'power2.out' });
    gsap.fromTo(
      sheetRef.current,
      { y: 32, opacity: 0.7 },
      { y: 0, opacity: 1, duration: 0.28, ease: 'power3.out', clearProps: 'transform' },
    );
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div ref={backdropRef} className="fixed inset-0 z-[85] flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[2px] sm:p-4" onClick={onClose}>
      <div
        ref={sheetRef}
        className="w-full max-w-[720px] max-h-[88dvh] vtop-surface rounded-t-2xl sm:rounded-2xl overflow-hidden flex flex-col shadow-2xl"
        style={{ paddingBottom: 'var(--safe-bottom)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b vtop-border">
          <h3 className="text-[18px] font-bold">{title || ''}</h3>
          <IconButton label="Đóng" onClick={onClose}>
            <X className="w-5 h-5" />
          </IconButton>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || prefersReducedMotion() || !panelRef.current) return;
    gsap.fromTo(
      panelRef.current,
      { scale: 0.94, opacity: 0, y: 12 },
      { scale: 1, opacity: 1, y: 0, duration: 0.28, ease: 'power3.out', clearProps: 'transform' },
    );
  }, [open]);

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]" onClick={onClose}>
      <div
        ref={panelRef}
        className="w-full max-w-[600px] max-h-[88dvh] vtop-surface rounded-2xl overflow-hidden flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {title && (
          <div className="flex items-center justify-between px-5 py-3.5 border-b vtop-border">
            <h3 className="text-[18px] font-bold">{title}</h3>
            <IconButton label="Đóng" onClick={onClose}>
              <X className="w-5 h-5" />
            </IconButton>
          </div>
        )}
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

/* 8. Skeleton, LoadingIndicator, EmptyState, ErrorState */
export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg vtop-surface-2 ${className}`} />;
}

export function LoadingIndicator({ label = 'Đang tải...' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-10 vtop-muted">
      <Loader2 className="w-7 h-7 animate-spin text-[#176451]" />
      <span className="text-[14px]">{label}</span>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center px-6 py-12 vtop-surface rounded-xl">
      {icon && <div className="mb-3 vtop-muted">{icon}</div>}
      <h4 className="text-[17px] font-bold mb-1">{title}</h4>
      {description && <p className="text-[14px] vtop-muted max-w-[320px] mb-4">{description}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center text-center px-6 py-10 vtop-surface rounded-xl">
      <p className="text-[15px] text-[#F0445D] font-medium mb-3">{message}</p>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          Thử lại
        </Button>
      )}
    </div>
  );
}
