import React, { createContext, useContext, useEffect, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { useAuth } from './AuthContext';
import { connectSocket, disconnectSocket } from '../lib/socket';
import { apiRequest } from '../lib/api';

interface IncomingCall {
  callId: string;
  callerId: string;
  callerName: string;
  callerAvatar?: string | null;
  callType: 'audio' | 'video';
}

interface SocketContextValue {
  socket: Socket | null;
  unreadNotifications: number;
  unreadMessages: number;
  incomingCall: IncomingCall | null;
  clearIncomingCall: () => void;
  refreshBadges: () => Promise<void>;
}

const SocketContext = createContext<SocketContextValue>({
  socket: null,
  unreadNotifications: 0,
  unreadMessages: 0,
  incomingCall: null,
  clearIncomingCall: () => {},
  refreshBadges: async () => {},
});

export function SocketProvider({ children }: { children: React.ReactNode }) {
  const { user, updateCoinBalance } = useAuth();
  const [socket, setSocket] = useState<Socket | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [incomingCall, setIncomingCall] = useState<IncomingCall | null>(null);

  const refreshBadges = async () => {
    if (!user) {
      setUnreadNotifications(0);
      setUnreadMessages(0);
      return;
    }
    try {
      const [nRes, mRes] = await Promise.all([
        apiRequest<{ unreadCount: number }>('/notifications'),
        apiRequest<{ totalUnread: number }>('/messenger/conversations'),
      ]);
      setUnreadNotifications(nRes.unreadCount || 0);
      setUnreadMessages(mRes.totalUnread || 0);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (!user) {
      disconnectSocket();
      setSocket(null);
      return;
    }

    const s = connectSocket();
    setSocket(s);
    refreshBadges();

    if (!s) return;

    const onNotif = () => setUnreadNotifications((c) => c + 1);
    const onMsg = (msg: any) => {
      if (msg?.sender?.id !== user.id) setUnreadMessages((c) => c + 1);
    };
    const onWallet = (p: { coinBalance: number }) => {
      if (typeof p?.coinBalance === 'number') updateCoinBalance(p.coinBalance);
    };
    const onCallIncoming = (payload: IncomingCall) => setIncomingCall(payload);
    const onCallEnded = () => setIncomingCall(null);

    s.on('notification:new', onNotif);
    s.on('chat:message', onMsg);
    s.on('wallet:balance_updated', onWallet);
    s.on('call:incoming', onCallIncoming);
    s.on('call:ended', onCallEnded);
    s.on('call:rejected', onCallEnded);

    return () => {
      s.off('notification:new', onNotif);
      s.off('chat:message', onMsg);
      s.off('wallet:balance_updated', onWallet);
      s.off('call:incoming', onCallIncoming);
      s.off('call:ended', onCallEnded);
      s.off('call:rejected', onCallEnded);
    };
  }, [user?.id]);

  return (
    <SocketContext.Provider
      value={{
        socket,
        unreadNotifications,
        unreadMessages,
        incomingCall,
        clearIncomingCall: () => setIncomingCall(null),
        refreshBadges,
      }}
    >
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  return useContext(SocketContext);
}
