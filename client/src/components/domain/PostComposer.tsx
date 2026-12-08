import React, { useState } from 'react';
import { BarChart2, ImagePlus, MapPin, Palette, Smile, X } from 'lucide-react';
import { POST_BG_PRESETS, type PostItem, type PrivacyLevel } from '@vtop/shared';
import { BottomSheet, Button, Input, TextArea } from '../ui';
import { apiRequest, uploadFiles } from '../../lib/api';
import { useToast } from '../../context/ToastContext';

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
  const { showToast } = useToast();
  const [content, setContent] = useState('');
  const [privacy, setPrivacy] = useState<PrivacyLevel>('public');
  const [bgPreset, setBgPreset] = useState('none');
  const [feeling, setFeeling] = useState('');
  const [location, setLocation] = useState('');
  const [showPoll, setShowPoll] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [media, setMedia] = useState<Array<{ type: 'image' | 'video' | 'gif'; url: string }>>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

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
        <div className="flex items-center gap-2">
          <select
            aria-label="Quyền riêng tư bài viết"
            value={privacy}
            onChange={(e) => setPrivacy(e.target.value as PrivacyLevel)}
            className="min-h-[40px] px-3 rounded-lg vtop-surface-2 text-[14px] font-semibold outline-none"
          >
            <option value="public">Công khai</option>
            <option value="friends">Bạn bè</option>
            <option value="only_me">Chỉ mình tôi</option>
          </select>
        </div>

        <TextArea
          rows={4}
          placeholder="Bạn đang nghĩ gì? Dùng #hashtag hoặc @username..."
          value={content}
          onChange={(e) => setContent(e.target.value)}
        />

        {/* Colored background presets */}
        {media.length === 0 && !showPoll && (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
            <Palette className="w-4 h-4 vtop-muted shrink-0" />
            {POST_BG_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setBgPreset(p.id)}
                aria-label={`Nền ${p.label}`}
                className={`w-8 h-8 rounded-lg border-2 shrink-0 cursor-pointer ${
                  bgPreset === p.id ? 'border-[#1877F2] scale-105' : 'vtop-border'
                }`}
                style={{ backgroundColor: p.bg || 'var(--vtop-surface-2)' }}
              />
            ))}
          </div>
        )}

        {/* Uploaded media previews */}
        {media.length > 0 && (
          <div className="grid grid-cols-2 gap-2">
            {media.map((m, i) => (
              <div key={i} className="relative rounded-lg overflow-hidden">
                {m.type === 'video' ? (
                  <video src={m.url} className="w-full h-32 object-cover bg-black" />
                ) : (
                  <img src={m.url} alt="" className="w-full h-32 object-cover" />
                )}
                <button
                  type="button"
                  onClick={() => setMedia((prev) => prev.filter((_, idx) => idx !== i))}
                  className="absolute top-1 right-1 w-7 h-7 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Poll builder */}
        {showPoll && (
          <div className="p-3 rounded-xl vtop-surface-2 space-y-2">
            <Input
              label="Câu hỏi bình chọn"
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

        {/* Optional feeling & location */}
        <div className="grid grid-cols-2 gap-2">
          <div className="flex items-center gap-1.5 px-2.5 rounded-lg vtop-surface-2 min-h-[42px]">
            <Smile className="w-4 h-4 vtop-muted shrink-0" />
            <input
              placeholder="Cảm xúc..."
              value={feeling}
              onChange={(e) => setFeeling(e.target.value)}
              className="w-full bg-transparent outline-none text-[14px]"
            />
          </div>
          <div className="flex items-center gap-1.5 px-2.5 rounded-lg vtop-surface-2 min-h-[42px]">
            <MapPin className="w-4 h-4 vtop-muted shrink-0" />
            <input
              placeholder="Địa điểm..."
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="w-full bg-transparent outline-none text-[14px]"
            />
          </div>
        </div>

        {/* Attachment actions */}
        <div className="flex items-center gap-2 pt-1">
          <label className="inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-lg vtop-surface-2 text-[14px] font-semibold cursor-pointer">
            <ImagePlus className="w-5 h-5 text-[#31A24C]" />
            <span>{uploading ? 'Đang tải...' : 'Ảnh/Video'}</span>
            <input type="file" multiple accept="image/*,video/*" className="hidden" onChange={handleFileChange} />
          </label>

          <button
            type="button"
            onClick={() => setShowPoll((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-lg vtop-surface-2 text-[14px] font-semibold cursor-pointer"
          >
            <BarChart2 className="w-5 h-5 text-[#F7B125]" />
            <span>Bình chọn</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 pt-2">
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
