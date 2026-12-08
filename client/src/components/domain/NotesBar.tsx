import React, { useEffect, useState } from 'react';
import { MessageCircle, Music, Plus, Trash2 } from 'lucide-react';
import type { UserSummary } from '@vtop/shared';
import { Avatar, Button, Modal } from '../ui';
import { CrownBadge } from './CrownBadge';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { useToast } from '../../context/ToastContext';
import { useChatDock } from '../../context/ChatDockContext';

interface UserNoteItem {
  userId: string;
  content: string;
  emoji: string;
  music: string | null;
  expiresAt: string;
  updatedAt: string;
  user: UserSummary;
}

const NOTE_EMOJIS = ['💬', '☕', '🧋', '🎵', '🔥', '🌿', '🎮', '😴', '🥳', '❤️'];

export function NotesBar() {
  const { user } = useAuth();
  const { socket } = useSocket();
  const { showToast } = useToast();
  const { openChatWithUser } = useChatDock();
  const [notes, setNotes] = useState<UserNoteItem[]>([]);
  const [composerOpen, setComposerOpen] = useState(false);
  const [content, setContent] = useState('');
  const [emoji, setEmoji] = useState('☕');
  const [music, setMusic] = useState('');
  const [saving, setSaving] = useState(false);
  const [viewingNote, setViewingNote] = useState<UserNoteItem | null>(null);

  const load = async () => {
    try {
      const res = await apiRequest<{ notes: UserNoteItem[] }>('/engagement/notes', { skipDedup: true });
      setNotes(res.notes);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    load();
    const onRefresh = () => load();
    window.addEventListener('vtop:refresh-feed', onRefresh);
    if (socket) socket.on('notes:updated', load);
    return () => {
      window.removeEventListener('vtop:refresh-feed', onRefresh);
      if (socket) socket.off('notes:updated', load);
    };
  }, [socket]);

  const myNote = notes.find((n) => n.userId === user?.id) || null;
  const otherNotes = notes.filter((n) => n.userId !== user?.id);

  const openMyComposer = () => {
    if (!user) return;
    setContent(myNote?.content || '');
    setEmoji(myNote?.emoji || '☕');
    setMusic(myNote?.music || '');
    setComposerOpen(true);
  };

  const saveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;
    setSaving(true);
    try {
      await apiRequest('/engagement/notes', {
        method: 'PUT',
        body: JSON.stringify({ content: content.trim(), emoji, music: music.trim() || null }),
      });
      setComposerOpen(false);
      await load();
      showToast('Đã đăng Ghi chú 24h! 📝', 'success');
    } catch (err: any) {
      showToast(err.message || 'Không thể lưu ghi chú', 'error');
    } finally {
      setSaving(false);
    }
  };

  const deleteMyNote = async () => {
    await apiRequest('/engagement/notes', { method: 'DELETE' }).catch(() => {});
    setComposerOpen(false);
    await load();
    showToast('Đã xóa ghi chú của bạn');
  };

  if (!user && notes.length === 0) return null;

  return (
    <>
      <div className="vtop-elevated rounded-[24px] px-4 pt-3 pb-3.5 mx-3 sm:mx-0">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[12.5px] font-extrabold vtop-muted uppercase tracking-wide">Ghi chú 24h</span>
          {user && (
            <button
              type="button"
              onClick={openMyComposer}
              className="text-[12px] font-bold text-[#176451] hover:underline cursor-pointer"
            >
              {myNote ? 'Sửa ghi chú' : '+ Viết ghi chú'}
            </button>
          )}
        </div>

        <div className="flex items-end gap-4 overflow-x-auto no-scrollbar pt-6 pb-1">
          {/* Own Note Slot */}
          {user && (
            <button
              type="button"
              onClick={openMyComposer}
              className="relative flex flex-col items-center gap-1.5 shrink-0 w-[86px] cursor-pointer pressable group"
            >
              {/* Floating Speech Bubble */}
              <div className="absolute -top-6 left-1/2 -translate-x-1/2 max-w-[104px] px-2.5 py-1 rounded-2xl vtop-surface border vtop-border shadow-md text-[11px] font-bold leading-tight truncate z-10 group-hover:-translate-y-0.5 transition-transform">
                {myNote ? `${myNote.emoji} ${myNote.content}` : 'Ghi chú...'}
              </div>
              <div className="relative">
                <Avatar src={user.avatarUrl} name={user.displayName} size="lg" isOnline />
                <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-[#176451] text-white border-2 border-[var(--vtop-surface)] flex items-center justify-center">
                  <Plus className="w-3.5 h-3.5" />
                </span>
              </div>
              <span className="text-[11.5px] font-semibold vtop-muted truncate w-full text-center">Bạn</span>
            </button>
          )}

          {/* Friends / Creators Active Notes */}
          {otherNotes.map((n) => (
            <button
              key={n.userId}
              type="button"
              onClick={() => setViewingNote(n)}
              className="relative flex flex-col items-center gap-1.5 shrink-0 w-[86px] cursor-pointer pressable group"
            >
              <div className="absolute -top-6 left-1/2 -translate-x-1/2 max-w-[108px] px-2.5 py-1 rounded-2xl bg-[#EAF3E9] dark:bg-[#1E3A2F] text-[#176451] dark:text-[#D5F5E3] border border-[#176451]/20 shadow-sm text-[11px] font-bold leading-tight truncate z-10 group-hover:-translate-y-0.5 transition-transform">
                {n.emoji} {n.content}
              </div>
              <Avatar src={n.user.avatarUrl} name={n.user.displayName} size="lg" isOnline={n.user.isOnline} />
              <span className="text-[11.5px] font-semibold truncate w-full text-center">
                {n.user.displayName.split(' ')[0]}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Create / Edit Note Modal */}
      <Modal open={composerOpen} onClose={() => setComposerOpen(false)} title="Ghi chú 24h của bạn">
        <form onSubmit={saveNote} className="space-y-4">
          <div className="flex items-center gap-1.5 flex-wrap">
            {NOTE_EMOJIS.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => setEmoji(em)}
                className={`w-9 h-9 rounded-xl text-[19px] flex items-center justify-center cursor-pointer transition ${
                  emoji === em ? 'bg-[#EAF3E9] ring-2 ring-[#176451]' : 'vtop-surface-2 hover:brightness-95'
                }`}
              >
                {em}
              </button>
            ))}
          </div>

          <div>
            <input
              value={content}
              onChange={(e) => setContent(e.target.value.slice(0, 60))}
              placeholder="Chia sẻ suy nghĩ nhanh... (tối đa 60 ký tự)"
              autoFocus
              className="w-full h-11 px-4 rounded-2xl vtop-surface-2 border vtop-border text-[15px] outline-none focus:border-[#176451]"
            />
            <div className="text-right text-[11.5px] vtop-muted mt-1">{content.length}/60</div>
          </div>

          <div className="relative flex items-center">
            <Music className="w-4 h-4 vtop-muted absolute left-3.5" />
            <input
              value={music}
              onChange={(e) => setMusic(e.target.value.slice(0, 60))}
              placeholder="Đang nghe bài hát... (tuỳ chọn)"
              className="w-full h-10 pl-10 pr-4 rounded-2xl vtop-surface-2 border vtop-border text-[13.5px] outline-none focus:border-[#176451]"
            />
          </div>

          <div className="flex items-center gap-2">
            {myNote && (
              <Button type="button" variant="secondary" onClick={deleteMyNote}>
                <Trash2 className="w-4 h-4 text-[#F0445D]" /> Xóa
              </Button>
            )}
            <Button type="submit" fullWidth loading={saving} disabled={!content.trim()}>
              Chia sẻ Ghi chú (24h)
            </Button>
          </div>
        </form>
      </Modal>

      {/* View & Quick Reply Note Modal */}
      <Modal open={Boolean(viewingNote)} onClose={() => setViewingNote(null)} title="Ghi chú 24h">
        {viewingNote && (
          <div className="space-y-4 text-center">
            <div className="inline-block px-5 py-3 rounded-3xl bg-[#EAF3E9] dark:bg-[#1E3A2F] text-[#176451] dark:text-[#D5F5E3] text-[16px] font-extrabold shadow-sm">
              {viewingNote.emoji} {viewingNote.content}
            </div>
            {viewingNote.music && (
              <div className="text-[12.5px] vtop-muted flex items-center justify-center gap-1">
                <Music className="w-3.5 h-3.5 text-[#176451]" /> {viewingNote.music}
              </div>
            )}
            <div className="flex flex-col items-center gap-1.5">
              <Avatar src={viewingNote.user.avatarUrl} name={viewingNote.user.displayName} size="lg" isOnline={viewingNote.user.isOnline} />
              <div className="font-bold text-[15px] flex items-center gap-1.5">
                <span>{viewingNote.user.displayName}</span>
                <CrownBadge crownLevel={viewingNote.user.crownLevel} enabled={viewingNote.user.crownEnabled} compact />
              </div>
            </div>
            {user && (
              <Button
                fullWidth
                onClick={async () => {
                  const targetId = viewingNote.userId;
                  setViewingNote(null);
                  await openChatWithUser(targetId);
                }}
              >
                <MessageCircle className="w-4 h-4" /> Trả lời qua Messenger
              </Button>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}
