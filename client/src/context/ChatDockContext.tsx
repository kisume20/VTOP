import React, { createContext, useCallback, useContext, useState } from 'react';
import { apiRequest } from '../lib/api';

export interface ChatThemePreset {
  id: string;
  name: string;
  bubbleClass: string;
  accentHex: string;
  swatch: string;
}

export const CHAT_THEMES: ChatThemePreset[] = [
  {
    id: 'vtop-emerald',
    name: 'VTOP Emerald',
    bubbleClass: 'bg-[#176451] text-white',
    accentHex: '#176451',
    swatch: 'linear-gradient(135deg, #176451 0%, #245D4E 100%)',
  },
  {
    id: 'vtop-mint',
    name: 'Sage Mint',
    bubbleClass: 'bg-[#245D4E] text-white',
    accentHex: '#245D4E',
    swatch: 'linear-gradient(135deg, #245D4E 0%, #68BD80 100%)',
  },
  {
    id: 'vtop-gold',
    name: 'Crown Gold',
    bubbleClass: 'bg-[#C88B2B] text-white',
    accentHex: '#C88B2B',
    swatch: 'linear-gradient(135deg, #C88B2B 0%, #F5D77E 100%)',
  },
];

export interface ChatCustomization {
  themeId: string;
  quickEmoji: string;
}

const DEFAULT_CUSTOMIZATION: ChatCustomization = {
  themeId: 'vtop-emerald',
  quickEmoji: '👍',
};

const STORAGE_KEY = 'vtop_chat_customizations_v2';

function loadCustomizations(): Record<string, ChatCustomization> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export interface OpenChatWindow {
  conversationId: string;
  minimized: boolean;
}

interface ChatDockContextValue {
  windows: OpenChatWindow[];
  composeOpen: boolean;
  openConversation: (conversationId: string) => void;
  openChatWithUser: (targetUserId: string) => Promise<void>;
  closeWindow: (conversationId: string) => void;
  toggleMinimize: (conversationId: string) => void;
  openCompose: () => void;
  closeCompose: () => void;
  getCustomization: (conversationId: string) => ChatCustomization;
  setCustomization: (conversationId: string, patch: Partial<ChatCustomization>) => void;
}

const ChatDockContext = createContext<ChatDockContextValue>({
  windows: [],
  composeOpen: false,
  openConversation: () => {},
  openChatWithUser: async () => {},
  closeWindow: () => {},
  toggleMinimize: () => {},
  openCompose: () => {},
  closeCompose: () => {},
  getCustomization: () => DEFAULT_CUSTOMIZATION,
  setCustomization: () => {},
});

export function ChatDockProvider({ children }: { children: React.ReactNode }) {
  const [windows, setWindows] = useState<OpenChatWindow[]>([]);
  const [composeOpen, setComposeOpen] = useState(false);
  const [customs, setCustoms] = useState<Record<string, ChatCustomization>>(loadCustomizations);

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
      setComposeOpen(false);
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

  const openCompose = useCallback(() => setComposeOpen(true), []);
  const closeCompose = useCallback(() => setComposeOpen(false), []);

  const getCustomization = useCallback(
    (conversationId: string): ChatCustomization => customs[conversationId] || DEFAULT_CUSTOMIZATION,
    [customs],
  );

  const setCustomization = useCallback((conversationId: string, patch: Partial<ChatCustomization>) => {
    setCustoms((prev) => {
      const next = {
        ...prev,
        [conversationId]: { ...(prev[conversationId] || DEFAULT_CUSTOMIZATION), ...patch },
      };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  return (
    <ChatDockContext.Provider
      value={{
        windows,
        composeOpen,
        openConversation,
        openChatWithUser,
        closeWindow,
        toggleMinimize,
        openCompose,
        closeCompose,
        getCustomization,
        setCustomization,
      }}
    >
      {children}
    </ChatDockContext.Provider>
  );
}

export function useChatDock() {
  return useContext(ChatDockContext);
}
