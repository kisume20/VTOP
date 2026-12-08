import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { UserProfile } from '@vtop/shared';
import { apiRequest, clearTokens, getAccessToken, setTokens } from '../lib/api';
import { connectSocket, disconnectSocket } from '../lib/socket';

export interface MeUser extends UserProfile {
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  coinBalance: number;
  creatorEarningsCoins: number;
  dailySpendLimit: number;
  defaultPostPrivacy: 'public' | 'friends' | 'only_me';
}

interface AuthContextValue {
  user: MeUser | null;
  loading: boolean;
  refreshMe: () => Promise<void>;
  loginWithTokens: (accessToken: string, refreshToken: string) => Promise<void>;
  logout: () => Promise<void>;
  updateCoinBalance: (newBalance: number) => void;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  loading: true,
  refreshMe: async () => {},
  loginWithTokens: async () => {},
  logout: async () => {},
  updateCoinBalance: () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<MeUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshMe = useCallback(async () => {
    const token = getAccessToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const res = await apiRequest<{ user: MeUser }>('/auth/me', { skipDedup: true });
      setUser(res.user);
      connectSocket();
    } catch {
      clearTokens();
      disconnectSocket();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const loginWithTokens = useCallback(
    async (accessToken: string, refreshToken: string) => {
      setTokens(accessToken, refreshToken);
      await refreshMe();
    },
    [refreshMe],
  );

  const logout = useCallback(async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    clearTokens();
    disconnectSocket();
    setUser(null);
  }, []);

  const updateCoinBalance = useCallback((newBalance: number) => {
    setUser((prev) => (prev ? { ...prev, coinBalance: newBalance } : prev));
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, refreshMe, loginWithTokens, logout, updateCoinBalance }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
