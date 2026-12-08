import React, { createContext, useCallback, useContext, useState } from 'react';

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

  const showToast = useCallback((text: string, variant: ToastMessage['variant'] = 'info') => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev.slice(-2), { id, text, variant }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        className="fixed left-1/2 -translate-x-1/2 bottom-20 z-[90] flex flex-col gap-2 w-[calc(100%-32px)] max-w-[560px] pointer-events-none"
        aria-live="polite"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`px-4 py-3 rounded-xl text-[15px] font-medium shadow-md pointer-events-auto animate-sheet-up ${
              t.variant === 'error'
                ? 'bg-[#F0445D] text-white'
                : t.variant === 'success'
                  ? 'bg-[#31A24C] text-white'
                  : 'bg-[#1C1E21] text-white'
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
