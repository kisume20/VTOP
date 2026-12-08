import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import type { NotificationItem } from '@vtop/shared';
import { AppShell } from '../components/layout/AppShell';
import { Avatar, Button, EmptyState, LoadingIndicator } from '../components/ui';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { formatRelativeTime } from '../lib/format';

export function NotificationsPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { socket, refreshBadges } = useSocket();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async (silent = false) => {
    if (!user) {
      setLoading(false);
      return;
    }
    if (!silent) setLoading(true);
    try {
      const res = await apiRequest<{ notifications: NotificationItem[] }>('/notifications', { skipDedup: true });
      setItems(res.notifications);
      refreshBadges();
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    load(false);
  }, [user?.id]);

  useEffect(() => {
    if (!socket || !user) return;
    const onNewNotif = () => load(true);
    socket.on('notification:new', onNewNotif);
    return () => {
      socket.off('notification:new', onNewNotif);
    };
  }, [socket, user?.id]);

  if (!user) {
    return (
      <AppShell>
        <div className="p-4">
          <EmptyState title="Thông báo VTOP" description="Đăng nhập để nhận thông báo kết bạn, bình luận, LIVE và quà tặng." action={<Button onClick={() => navigate('/auth')}>Đăng nhập</Button>} />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="vtop-surface border-b vtop-border px-4 py-3 flex items-center justify-between">
        <h1 className="text-[22px] font-bold flex items-center gap-2">
          <Bell className="w-6 h-6 text-[#176451]" /> Thông báo
        </h1>
        {items.some((i) => !i.isRead) && (
          <Button
            size="sm"
            variant="ghost"
            onClick={async () => {
              await apiRequest('/notifications/read-all', { method: 'POST' });
              load(true);
            }}
          >
            <CheckCheck className="w-4 h-4" /> Đọc tất cả
          </Button>
        )}
      </div>

      {loading ? (
        <LoadingIndicator />
      ) : items.length === 0 ? (
        <div className="p-4">
          <EmptyState title="Bạn chưa có thông báo nào" />
        </div>
      ) : (
        <div className="divide-y vtop-border vtop-surface">
          {items.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={async () => {
                if (!n.isRead) {
                  await apiRequest(`/notifications/${n.id}/read`, { method: 'POST' });
                  refreshBadges();
                }
                if (n.linkUrl) navigate(n.linkUrl);
              }}
              className={`w-full px-4 py-3 flex items-start gap-3 text-left cursor-pointer ${
                !n.isRead ? 'bg-[#176451]/8' : ''
              }`}
            >
              <Avatar src={n.actor?.avatarUrl} name={n.actor?.displayName || 'VTOP'} size="md" />
              <div className="flex-1 min-w-0">
                <div className="text-[15px] font-bold">{n.title}</div>
                <div className="text-[14px] vtop-muted">{n.body}</div>
                <div className="text-[12px] text-[#176451] mt-1 font-medium">{formatRelativeTime(n.createdAt)}</div>
              </div>
              {!n.isRead && <span className="w-2.5 h-2.5 rounded-full bg-[#176451] mt-2 shrink-0" />}
            </button>
          ))}
        </div>
      )}
    </AppShell>
  );
}
