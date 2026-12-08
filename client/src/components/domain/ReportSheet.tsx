import React, { useState } from 'react';
import { BottomSheet, Button, TextArea } from '../ui';
import { apiRequest } from '../../lib/api';
import { useToast } from '../../context/ToastContext';

const REASONS = [
  'Spam hoặc quảng cáo rác',
  'Ngôn từ thù ghét hoặc quấy rối',
  'Lừa đảo hoặc mạo danh',
  'Nội dung không phù hợp / vi phạm an toàn',
  'Thông tin sai sự thật',
];

export function ReportSheet({
  open,
  onClose,
  targetType,
  targetId,
}: {
  open: boolean;
  onClose: () => void;
  targetType: 'post' | 'comment' | 'user' | 'message' | 'live' | 'reel' | 'group';
  targetId: string | null;
}) {
  const { showToast } = useToast();
  const [reason, setReason] = useState(REASONS[0]);
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    if (!targetId) return;
    setSubmitting(true);
    try {
      await apiRequest('/moderation/reports', {
        method: 'POST',
        body: JSON.stringify({ targetType, targetId, reason, details }),
      });
      showToast('Đã gửi báo cáo đến đội ngũ kiểm duyệt VTOP', 'success');
      setDetails('');
      onClose();
    } catch (err: any) {
      showToast(err.message || 'Gửi báo cáo thất bại', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose} title="Báo cáo vi phạm">
      <div className="space-y-3">
        <div className="space-y-1.5">
          {REASONS.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setReason(r)}
              className={`w-full text-left px-3.5 min-h-[44px] rounded-xl border text-[15px] font-medium cursor-pointer ${
                reason === r ? 'border-[#176451] bg-[#176451]/10 text-[#176451]' : 'vtop-border vtop-surface-2'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
        <TextArea
          rows={3}
          label="Chi tiết bổ sung (không bắt buộc)"
          placeholder="Mô tả thêm để giúp chúng tôi xử lý nhanh hơn..."
          value={details}
          onChange={(e) => setDetails(e.target.value)}
        />
        <Button fullWidth variant="danger" onClick={submit} loading={submitting}>
          Gửi báo cáo
        </Button>
      </div>
    </BottomSheet>
  );
}
