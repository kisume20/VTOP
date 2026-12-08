import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import type { NotificationItem } from '@vtop/shared';
import { Avatar } from '../ui';
import { apiRequest } from '../../lib/api';
import { formatRelativeTime } from '../../lib/format';
import { useSocket } from '../../context/SocketContext';
import { useToast } from '../../context/ToastContext';

export function NotificationsDropdown({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const { socket, refreshBadges } = useSocket();
  const { showToast } = useToast();
  const panelRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<'all' | 'unread'>('all');
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ notifications: NotificationItem[] }>('/notifications', { skipDedup: true });
      setItems(res.notifications);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    load();
  }, [open]);

  useEffect(() => {
    if (!open || !socket) return;
    socket.on('notification:new', load);
    return () => {
      socket.off('notification:new', load);
    };
  }, [open, socket]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) onClose();
    };
    const t = setTimeout(() => document.addEventListener('mousedown', onDown), 20);
    return () => {
      clearTimeout(t);
      document.removeEventListener('mousedown', onDown);
    };
  }, [open, onClose]);

  const markAllRead = async () => {
    try {
      await apiRequest('/notifications/read-all', { method: 'POST' });
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      refreshBadges();
      showToast('Đã đánh dấu tất cả thông báo là đã đọc', 'success');
    } catch {
      // ignore
    }
  };

  const openNotification = async (n: NotificationItem) => {
    if (!n.isRead) {
      apiRequest(`/notifications/${n.id}/read`, { method: 'PATCH' }).catch(() => {});
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)));
      refreshBadges();
    }
    onClose();
    if (n.linkUrl) navigate(n.linkUrl);
    else navigate('/notifications');
  };

  if (!open) return null;

  const filtered = tab === 'unread' ? items.filter((n) => !n.isRead) : items;

  return (
    <div
      ref={panelRef}
      data-testid="notifications-dropdown"
      className="absolute right-0 top-[52px] z-50 w-[348px] sm:w-[376px] vtop-elevated rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[min(80vh,600px)] animate-vtop-pop"
    >
      <div className="px-4 pt-3.5 pb-2 flex items-center justify-between gap-2 shrink-0">
        <h3 className="text-[20px] font-extrabold tracking-tight">Thông báo</h3>
        <button
          type="button"
          onClick={markAllRead}
          className="inline-flex items-center gap-1 text-[12.5px] font-bold text-[#176451] hover:underline cursor-pointer"
        >
          <CheckCheck className="w-4 h-4" /> Đọc tất cả
        </button>
      </div>

      <div className="px-4 pb-2 flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => setTab('all')}
          className={`px-3.5 py-1.5 rounded-full text-[13px] font-bold cursor-pointer transition ${
            tab === 'all' ? 'bg-[#EAF3E9] text-[#176451]' : 'vtop-muted hover:bg-black/5 dark:hover:bg-white/5'
          }`}
        >
          Tất cả
        </button>
        <button
          type="button"
          onClick={() => setTab('unread')}
          className={`px-3.5 py-1.5 rounded-full text-[13px] font-bold cursor-pointer transition ${
            tab === 'unread' ? 'bg-[#EAF3E9] text-[#176451]' : 'vtop-muted hover:bg-black/5 dark:hover:bg-white/5'
          }`}
        >
          Chưa đọc
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-2 space-y-0.5">
        {loading && items.length === 0 ? (
          <div className="py-10 text-center text-[13px] vtop-muted">Đang tải thông báo...</div>
        ) : filtered.length === 0 ? (
          <div className="py-10 px-4 text-center space-y-2">
            <Bell className="w-8 h-8 mx-auto vtop-muted opacity-60" />
            <div className="text-[13.5px] vtop-muted">
              {tab === 'unread' ? 'Bạn đã đọc hết mọi thông báo 🎉' : 'Chưa có thông báo mới.'}
            </div>
          </div>
        ) : (
          filtered.slice(0, 20).map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => openNotification(n)}
              className={`w-full px-2.5 py-2.5 rounded-xl flex items-start gap-3 text-left cursor-pointer transition ${
                n.isRead ? 'hover:bg-black/5 dark:hover:bg-white/5' : 'bg-[#EAF3E9]/60 dark:bg-[#173026]/50 hover:brightness-95'
              }`}
            >
              <Avatar src={n.actor?.avatarUrl} name={n.actor?.displayName || n.title} size="md" />
              <div className="flex-1 min-w-0">
                <div className="text-[13.5px] leading-snug">
                  <strong className="font-bold">{n.title}</strong>{' '}
                  <span className="vtop-muted">{n.body}</span>
                </div>
                <div className="text-[11.5px] font-semibold text-[#176451] mt-1">
                  {formatRelativeTime(n.createdAt)}
                </div>
              </div>
              {!n.isRead && <span className="w-2.5 h-2.5 rounded-full bg-[#176451] shrink-0 mt-2" />}
            </button>
          ))
        )}
      </div>

      <div className="border-t vtop-border py-2.5 text-center shrink-0 vtop-surface">
        <button
          type="button"
          onClick={() => {
            onClose();
            navigate('/notifications');
          }}
          className="text-[13.5px] font-bold text-[#176451] hover:underline cursor-pointer"
        >
          Xem tất cả thông báo
        </button>
      </div>
    </div>
  );
}
