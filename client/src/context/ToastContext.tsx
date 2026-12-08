import React, { createContext, useCallback, useContext, useState } from 'react';
import { AlertCircle, Check, Info, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  text: string;
  variant: 'info' | 'success' | 'error';
}

interface ToastContextValue {
  showToast: (text: string, variant?: ToastMessage['variant']) => void;
}

const ToastContext = createContext<ToastContextValue>({ showToast: () => {} });

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback((text: string, variant: ToastMessage['variant'] = 'info') => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev.slice(-2), { id, text, variant }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {/* Facebook-style sleek bottom-left floating toast stack */}
      <div
        className="fixed bottom-[84px] sm:bottom-5 left-3 right-3 sm:left-5 sm:right-auto z-[110] flex flex-col gap-2 sm:w-auto sm:min-w-[290px] sm:max-w-[380px] pointer-events-none"
        aria-live="polite"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto flex items-center gap-3 pl-3 pr-2.5 py-2.5 rounded-2xl bg-[#18221D]/95 dark:bg-[#222D28]/95 text-white border border-white/10 backdrop-blur-md shadow-[0_12px_36px_rgba(0,0,0,0.32)] animate-vtop-pop"
          >
            <span
              className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                t.variant === 'error'
                  ? 'bg-[#F0445D] text-white'
                  : t.variant === 'success'
                    ? 'bg-[#176451] text-[#D9E878]'
                    : 'bg-white/15 text-white'
              }`}
            >
              {t.variant === 'error' ? (
                <AlertCircle className="w-4 h-4" />
              ) : t.variant === 'success' ? (
                <Check className="w-4 h-4" strokeWidth={2.8} />
              ) : (
                <Info className="w-4 h-4" />
              )}
            </span>
            <span className="flex-1 text-[13.5px] font-semibold leading-snug">{t.text}</span>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              aria-label="Đóng thông báo"
              className="w-7 h-7 rounded-full hover:bg-white/10 text-white/65 hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
