import React, { createContext, useCallback, useContext, useState } from 'react';
import { apiRequest } from '../lib/api';

export interface OpenChatWindow {
  conversationId: string;
  minimized: boolean;
}

interface ChatDockContextValue {
  windows: OpenChatWindow[];
  openConversation: (conversationId: string) => void;
  openChatWithUser: (targetUserId: string) => Promise<void>;
  closeWindow: (conversationId: string) => void;
  toggleMinimize: (conversationId: string) => void;
}

const ChatDockContext = createContext<ChatDockContextValue>({
  windows: [],
  openConversation: () => {},
  openChatWithUser: async () => {},
  closeWindow: () => {},
  toggleMinimize: () => {},
});

export function ChatDockProvider({ children }: { children: React.ReactNode }) {
  const [windows, setWindows] = useState<OpenChatWindow[]>([]);

  const openConversation = useCallback((conversationId: string) => {
    setWindows((prev) => {
      const exists = prev.find((w) => w.conversationId === conversationId);
      if (exists) {
        return prev.map((w) => (w.conversationId === conversationId ? { ...w, minimized: false } : w));
      }
      // Keep up to 3 simultaneous floating chat popups (like Facebook Web)
      const next = [...prev, { conversationId, minimized: false }];
      return next.length > 3 ? next.slice(next.length - 3) : next;
    });
  }, []);

  const openChatWithUser = useCallback(
    async (targetUserId: string) => {
      const res = await apiRequest<{ conversationId: string }>('/messenger/conversations', {
        method: 'POST',
        body: JSON.stringify({ type: 'direct', participantIds: [targetUserId] }),
      });
      openConversation(res.conversationId);
    },
    [openConversation],
  );

  const closeWindow = useCallback((conversationId: string) => {
    setWindows((prev) => prev.filter((w) => w.conversationId !== conversationId));
  }, []);

  const toggleMinimize = useCallback((conversationId: string) => {
    setWindows((prev) =>
      prev.map((w) => (w.conversationId === conversationId ? { ...w, minimized: !w.minimized } : w)),
    );
  }, []);

  return (
    <ChatDockContext.Provider value={{ windows, openConversation, openChatWithUser, closeWindow, toggleMinimize }}>
      {children}
    </ChatDockContext.Provider>
  );
}

export function useChatDock() {
  return useContext(ChatDockContext);
}
