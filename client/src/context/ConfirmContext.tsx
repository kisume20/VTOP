import React, { createContext, useCallback, useContext, useState } from 'react';
import { AlertTriangle, ShieldAlert } from 'lucide-react';
import { Button } from '../components/ui';

export interface ConfirmOptions {
  title: string;
  description: string;
  confirmText?: string;
  cancelText?: string;
  variant?: 'danger' | 'primary';
}

interface PendingConfirm extends ConfirmOptions {
  resolve: (value: boolean) => void;
}

const ConfirmContext = createContext<(opts: ConfirmOptions) => Promise<boolean>>(async () => true);

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [pending, setPending] = useState<PendingConfirm | null>(null);

  const confirm = useCallback((opts: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setPending({ ...opts, resolve });
    });
  }, []);

  const handleClose = (result: boolean) => {
    if (pending) {
      pending.resolve(result);
      setPending(null);
    }
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {pending && (
        <div
          data-testid="confirm-dialog"
          className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px] animate-vtop-fade"
          onClick={() => handleClose(false)}
        >
          <div
            className="w-full max-w-[420px] vtop-surface rounded-[24px] border vtop-border shadow-2xl p-5 space-y-4 animate-vtop-pop"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div
                className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                  pending.variant === 'danger'
                    ? 'bg-[#FFEEF2] text-[#F0445D]'
                    : 'bg-[#EAF3E9] text-[#176451]'
                }`}
              >
                {pending.variant === 'danger' ? (
                  <AlertTriangle className="w-5 h-5" />
                ) : (
                  <ShieldAlert className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0">
                <h3 className="text-[17px] font-extrabold leading-snug">{pending.title}</h3>
                <p className="text-[14px] vtop-muted mt-1 leading-relaxed">{pending.description}</p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button size="sm" variant="secondary" onClick={() => handleClose(false)}>
                {pending.cancelText || 'Hủy bỏ'}
              </Button>
              <Button
                size="sm"
                variant={pending.variant === 'danger' ? 'danger' : 'primary'}
                onClick={() => handleClose(true)}
              >
                {pending.confirmText || 'Xác nhận'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  return useContext(ConfirmContext);
}
