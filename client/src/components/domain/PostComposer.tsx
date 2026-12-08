import React, { useState } from 'react';
import { BarChart2, Globe, ImagePlus, Lock, MapPin, Palette, Smile, Users, X } from 'lucide-react';
import { POST_BG_PRESETS, type PostItem, type PrivacyLevel } from '@vtop/shared';
import { Avatar, BottomSheet, Button, Input } from '../ui';
import { CrownBadge } from './CrownBadge';
import { apiRequest, uploadFiles } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

const QUICK_FEELINGS = ['😊 Vui vẻ', '🔥 Hào hứng', '☕ Thư giãn', '🎵 Yêu đời', '🎉 Đáng nhớ', '💪 Quyết tâm'];

export function PostComposer({
  open,
  onClose,
  onCreated,
  groupId,
  pageId,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (post: PostItem) => void;
  groupId?: string;
  pageId?: string;
}) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [content, setContent] = useState('');
  const [privacy, setPrivacy] = useState<PrivacyLevel>('public');
  const [bgPreset, setBgPreset] = useState('none');
  const [feeling, setFeeling] = useState('');
  const [location, setLocation] = useState('');
  const [showFeeling, setShowFeeling] = useState(false);
  const [showLocation, setShowLocation] = useState(false);
  const [showPoll, setShowPoll] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [media, setMedia] = useState<Array<{ type: 'image' | 'video' | 'gif'; url: string }>>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const activeBg = POST_BG_PRESETS.find((p) => p.id === bgPreset);
  const isColoredCanvas = Boolean(activeBg && activeBg.id !== 'none' && media.length === 0 && !showPoll);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.length) return;
    setUploading(true);
    try {
      const files = await uploadFiles(e.target.files);
      setMedia((prev) => [
        ...prev,
        ...files.map((f) => ({
          type: (f.type === 'video' ? 'video' : f.type === 'gif' ? 'gif' : 'image') as 'image' | 'video' | 'gif',
          url: f.url,
        })),
      ]);
      setBgPreset('none');
    } catch (err: any) {
      showToast(err.message || 'Tải tệp thất bại', 'error');
    } finally {
      setUploading(false);
    }
  };

  const submit = async (isDraft = false) => {
    if (!content.trim() && media.length === 0 && !showPoll) {
      showToast('Vui lòng nhập nội dung bài viết', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const cleanOpts = pollOptions.map((o) => o.trim()).filter(Boolean);
      const res = await apiRequest<{ post: PostItem }>('/posts', {
        method: 'POST',
        body: JSON.stringify({
          content,
          privacy,
          backgroundPreset: bgPreset,
          feeling: feeling.trim() || null,
          location: location.trim() || null,
          media,
          poll: showPoll && pollQuestion.trim() && cleanOpts.length >= 2 ? { question: pollQuestion.trim(), options: cleanOpts } : null,
          groupId: groupId || null,
          pageId: pageId || null,
          isDraft,
        }),
      });
      onCreated(res.post);
      setContent('');
      setMedia([]);
      setShowPoll(false);
      setShowFeeling(false);
      setShowLocation(false);
      setPollQuestion('');
      setPollOptions(['', '']);
      setFeeling('');
      setLocation('');
      setBgPreset('none');
      onClose();
      showToast(isDraft ? 'Đã lưu bản nháp' : 'Đã đăng bài viết!', 'success');
    } catch (err: any) {
      showToast(err.message || 'Không thể đăng bài viết', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose} title="Tạo bài viết">
      <div className="space-y-3.5">
        {/* Facebook-style Author Header + Privacy Pill */}
        <div className="flex items-center gap-3">
          <Avatar src={user?.avatarUrl} name={user?.displayName || 'VTOP'} size="md" isOnline />
          <div className="min-w-0">
            <div className="text-[15px] font-extrabold flex items-center gap-1.5 flex-wrap">
              <span className="truncate">{user?.displayName || 'Bạn'}</span>
              {user?.crownEnabled && (user?.crownLevel ?? 0) > 0 && (
                <CrownBadge crownLevel={user.crownLevel!} compact />
              )}
              {feeling.trim() && <span className="text-[12.5px] font-semibold vtop-muted">— đang cảm thấy {feeling}</span>}
              {location.trim() && <span className="text-[12.5px] font-semibold vtop-muted">tại {location}</span>}
            </div>
            <div className="inline-flex items-center gap-1 mt-1 px-2.5 py-0.5 rounded-lg vtop-surface-2 text-[12px] font-bold">
              {privacy === 'public' ? (
                <Globe className="w-3.5 h-3.5 text-[#176451]" />
              ) : privacy === 'friends' ? (
                <Users className="w-3.5 h-3.5 text-[#176451]" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-[#176451]" />
              )}
              <select
                aria-label="Quyền riêng tư bài viết"
                value={privacy}
                onChange={(e) => setPrivacy(e.target.value as PrivacyLevel)}
                className="bg-transparent outline-none cursor-pointer pr-1"
              >
                <option value="public">Công khai</option>
                <option value="friends">Bạn bè</option>
                <option value="only_me">Chỉ mình tôi</option>
              </select>
            </div>
          </div>
        </div>

        {/* Live Colored Status Canvas OR Clean Facebook Borderless Composer */}
        <div
          className={`rounded-2xl transition-all duration-200 ${
            isColoredCanvas
              ? 'min-h-[210px] flex items-center justify-center p-6 text-center shadow-inner'
              : 'vtop-surface-2/60 p-3'
          }`}
          style={isColoredCanvas ? { backgroundColor: activeBg?.bg || undefined } : undefined}
        >
          <textarea
            rows={isColoredCanvas ? 3 : 4}
            placeholder="Bạn đang nghĩ gì? Dùng #hashtag hoặc @username..."
            value={content}
            onChange={(e) => setContent(e.target.value)}
            className={`w-full bg-transparent outline-none resize-none ${
              isColoredCanvas
                ? 'text-center text-[22px] font-extrabold text-white placeholder:text-white/75 leading-snug'
                : 'text-[16px] leading-relaxed placeholder:text-[var(--vtop-muted)]'
            }`}
          />
        </div>

        {/* Colored Background Swatch Picker */}
        {media.length === 0 && !showPoll && (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
            <span className="w-8 h-8 rounded-xl vtop-surface-2 flex items-center justify-center shrink-0">
              <Palette className="w-4 h-4 text-[#176451]" />
            </span>
            {POST_BG_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setBgPreset(p.id)}
                aria-label={`Nền ${p.label}`}
                className={`w-8 h-8 rounded-xl border-2 shrink-0 cursor-pointer transition-transform ${
                  bgPreset === p.id ? 'border-[#176451] scale-110 shadow-sm' : 'vtop-border hover:scale-105'
                }`}
                style={{ backgroundColor: p.bg || 'var(--vtop-surface-2)' }}
              />
            ))}
          </div>
        )}

        {/* Uploaded media previews */}
        {media.length > 0 && (
          <div className={`grid gap-2 ${media.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
            {media.map((m, i) => (
              <div key={i} className="relative rounded-2xl overflow-hidden bg-black/5">
                {m.type === 'video' ? (
                  <video src={m.url} className="w-full max-h-[220px] object-cover bg-black" controls />
                ) : (
                  <img src={m.url} alt="" className="w-full max-h-[220px] object-cover" />
                )}
                <button
                  type="button"
                  onClick={() => setMedia((prev) => prev.filter((_, idx) => idx !== i))}
                  aria-label="Xóa tệp"
                  className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/70 hover:bg-black text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Poll builder */}
        {showPoll && (
          <div className="p-3.5 rounded-2xl vtop-surface-2 space-y-2 border vtop-border">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-extrabold text-[#176451]">📊 Tạo bình chọn</span>
              <button
                type="button"
                onClick={() => setShowPoll(false)}
                className="text-[12px] vtop-muted hover:text-[#F0445D] cursor-pointer"
              >
                Đóng
              </button>
            </div>
            <Input
              placeholder="Ví dụ: Tối nay LIVE chủ đề gì?"
              value={pollQuestion}
              onChange={(e) => setPollQuestion(e.target.value)}
            />
            {pollOptions.map((opt, idx) => (
              <Input
                key={idx}
                placeholder={`Lựa chọn ${idx + 1}`}
                value={opt}
                onChange={(e) => {
                  const next = [...pollOptions];
                  next[idx] = e.target.value;
                  setPollOptions(next);
                }}
              />
            ))}
            {pollOptions.length < 4 && (
              <Button size="sm" variant="ghost" onClick={() => setPollOptions([...pollOptions, ''])}>
                + Thêm lựa chọn
              </Button>
            )}
          </div>
        )}

        {/* Expandable Feeling Picker */}
        {showFeeling && (
          <div className="p-3 rounded-2xl vtop-surface-2 space-y-2">
            <div className="flex flex-wrap gap-1.5">
              {QUICK_FEELINGS.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFeeling(f)}
                  className={`px-2.5 py-1 rounded-full text-[12px] font-bold cursor-pointer transition ${
                    feeling === f ? 'bg-[#176451] text-white' : 'vtop-surface hover:brightness-95'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
            <input
              placeholder="Hoặc nhập cảm xúc của bạn..."
              value={feeling}
              onChange={(e) => setFeeling(e.target.value)}
              className="w-full px-3 py-2 rounded-xl vtop-surface outline-none text-[13.5px]"
            />
          </div>
        )}

        {/* Expandable Location Picker */}
        {showLocation && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-2xl vtop-surface-2">
            <MapPin className="w-4 h-4 text-[#F0445D] shrink-0" />
            <input
              placeholder="Nhập địa điểm check-in (VD: TP.HCM, Đà Lạt...)"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="w-full bg-transparent outline-none text-[14px]"
            />
          </div>
        )}

        {/* Facebook-style "Thêm vào bài viết của bạn" Toolbar */}
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl border vtop-border vtop-surface">
          <span className="text-[13.5px] font-bold">Thêm vào bài viết của bạn</span>
          <div className="flex items-center gap-1">
            <label
              title="Ảnh / Video"
              className="w-9 h-9 rounded-full hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer transition"
            >
              <ImagePlus className="w-5 h-5 text-[#31A24C]" />
              <input type="file" multiple accept="image/*,video/*" className="hidden" onChange={handleFileChange} />
            </label>
            <button
              type="button"
              title="Cảm xúc / Hoạt động"
              onClick={() => setShowFeeling((v) => !v)}
              className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition ${
                showFeeling || feeling ? 'bg-[#EAF3E9] dark:bg-[#173026]' : 'hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              <Smile className="w-5 h-5 text-[#C88B2B]" />
            </button>
            <button
              type="button"
              title="Check-in địa điểm"
              onClick={() => setShowLocation((v) => !v)}
              className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition ${
                showLocation || location ? 'bg-[#EAF3E9] dark:bg-[#173026]' : 'hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              <MapPin className="w-5 h-5 text-[#F0445D]" />
            </button>
            <button
              type="button"
              title="Tạo bình chọn"
              onClick={() => setShowPoll((v) => !v)}
              className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition ${
                showPoll ? 'bg-[#EAF3E9] dark:bg-[#173026]' : 'hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              <BarChart2 className="w-5 h-5 text-[#176451]" />
            </button>
          </div>
        </div>

        {uploading && <div className="text-[12.5px] font-semibold text-[#176451] text-center">Đang tải ảnh/video lên...</div>}

        <div className="grid grid-cols-3 gap-2 pt-1">
          <Button variant="secondary" onClick={() => submit(true)} disabled={submitting}>
            Lưu nháp
          </Button>
          <Button className="col-span-2" onClick={() => submit(false)} loading={submitting}>
            Đăng bài
          </Button>
        </div>
      </div>
    </BottomSheet>
  );
}
