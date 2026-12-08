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
    id: 'messenger',
    name: 'Messenger Classic',
    bubbleClass: 'bg-gradient-to-b from-[#A033FF] via-[#5B5BFF] to-[#0084FF] text-white',
    accentHex: '#9333EA',
    swatch: 'linear-gradient(135deg, #A033FF 0%, #0084FF 100%)',
  },
  {
    id: 'vtop-red',
    name: 'VTOP LIVE Red',
    bubbleClass: 'bg-gradient-to-r from-[#FF2E5B] to-[#FF5744] text-white',
    accentHex: '#FF2E5B',
    swatch: 'linear-gradient(135deg, #FF2E5B 0%, #FFB800 100%)',
  },
  {
    id: 'ocean',
    name: 'Ocean Blue',
    bubbleClass: 'bg-gradient-to-r from-[#0084FF] to-[#00C6FF] text-white',
    accentHex: '#0084FF',
    swatch: 'linear-gradient(135deg, #0084FF 0%, #00C6FF 100%)',
  },
  {
    id: 'sunset',
    name: 'Sunset Gold',
    bubbleClass: 'bg-gradient-to-r from-[#FF512F] to-[#F09819] text-white',
    accentHex: '#FF6B35',
    swatch: 'linear-gradient(135deg, #FF512F 0%, #F09819 100%)',
  },
  {
    id: 'emerald',
    name: 'Emerald Mint',
    bubbleClass: 'bg-gradient-to-r from-[#00B09B] to-[#10B981] text-white',
    accentHex: '#10B981',
    swatch: 'linear-gradient(135deg, #00B09B 0%, #10B981 100%)',
  },
  {
    id: 'candy',
    name: 'Berry Pink',
    bubbleClass: 'bg-gradient-to-r from-[#EC4899] to-[#8B5CF6] text-white',
    accentHex: '#EC4899',
    swatch: 'linear-gradient(135deg, #EC4899 0%, #8B5CF6 100%)',
  },
];

export interface ChatCustomization {
  themeId: string;
  quickEmoji: string;
}

const DEFAULT_CUSTOMIZATION: ChatCustomization = {
  themeId: 'messenger',
  quickEmoji: '👍',
};

const STORAGE_KEY = 'vtop_chat_customizations_v1';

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
