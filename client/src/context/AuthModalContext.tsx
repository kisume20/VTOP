import React, { createContext, useCallback, useContext, useState } from 'react';

type AuthModalInitialMode = 'login' | 'register';

interface AuthModalContextValue {
  isOpen: boolean;
  initialMode: AuthModalInitialMode;
  openAuthModal: (mode?: AuthModalInitialMode) => void;
  closeAuthModal: () => void;
}

const AuthModalContext = createContext<AuthModalContextValue>({
  isOpen: false,
  initialMode: 'login',
  openAuthModal: () => {},
  closeAuthModal: () => {},
});

export function AuthModalProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [initialMode, setInitialMode] = useState<AuthModalInitialMode>('login');

  const openAuthModal = useCallback((mode: AuthModalInitialMode = 'login') => {
    setInitialMode(mode);
    setIsOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setIsOpen(false);
  }, []);

  return (
    <AuthModalContext.Provider value={{ isOpen, initialMode, openAuthModal, closeAuthModal }}>
      {children}
    </AuthModalContext.Provider>
  );
}

export function useAuthModal() {
  return useContext(AuthModalContext);
}
