import React, { useEffect } from 'react';
import { ChevronLeft, ChevronRight, Download, X } from 'lucide-react';
import type { PostMedia } from '@vtop/shared';

export function MediaLightbox({
  items,
  index,
  caption,
  authorName,
  onChangeIndex,
  onClose,
}: {
  items: PostMedia[];
  index: number | null;
  caption?: string;
  authorName?: string;
  onChangeIndex: (next: number) => void;
  onClose: () => void;
}) {
  const isOpen = index !== null && items[index] !== undefined;

  useEffect(() => {
    if (!isOpen || index === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight' && items.length > 1) onChangeIndex((index + 1) % items.length);
      else if (e.key === 'ArrowLeft' && items.length > 1) onChangeIndex((index - 1 + items.length) % items.length);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, index, items.length, onChangeIndex, onClose]);

  if (!isOpen || index === null) return null;
  const current = items[index];

  return (
    <div
      data-testid="media-lightbox"
      className="fixed inset-0 z-[120] bg-black/92 backdrop-blur-sm flex flex-col animate-vtop-fade"
      onClick={onClose}
    >
      {/* Top Bar */}
      <div
        className="px-4 py-3 flex items-center justify-between text-white shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {authorName && <span className="font-bold text-[15px] truncate">{authorName}</span>}
          {items.length > 1 && (
            <span className="px-2 py-0.5 rounded-full bg-white/15 text-[12px] font-bold">
              {index + 1} / {items.length}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <a
            href={current.url}
            download
            target="_blank"
            rel="noreferrer"
            title="Tải xuống"
            className="w-10 h-10 rounded-full bg-white/12 hover:bg-white/22 flex items-center justify-center transition"
          >
            <Download className="w-5 h-5" />
          </a>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng trình xem ảnh"
            className="w-10 h-10 rounded-full bg-white/12 hover:bg-white/22 flex items-center justify-center cursor-pointer transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Center Stage */}
      <div className="flex-1 min-h-0 relative flex items-center justify-center px-4 pb-6">
        {items.length > 1 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChangeIndex((index - 1 + items.length) % items.length);
            }}
            aria-label="Ảnh trước"
            className="absolute left-3 sm:left-6 z-10 w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer transition"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
        )}

        <div
          className="max-w-[92vw] max-h-[82vh] flex items-center justify-center animate-vtop-pop"
          onClick={(e) => e.stopPropagation()}
        >
          {current.type === 'video' ? (
            <video src={current.url} controls autoPlay className="max-w-full max-h-[80vh] rounded-xl shadow-2xl" />
          ) : (
            <img
              src={current.url}
              alt={caption || 'Ảnh bài viết'}
              className="max-w-full max-h-[80vh] object-contain rounded-xl shadow-2xl select-none"
            />
          )}
        </div>

        {items.length > 1 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChangeIndex((index + 1) % items.length);
            }}
            aria-label="Ảnh tiếp theo"
            className="absolute right-3 sm:right-6 z-10 w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer transition"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        )}
      </div>

      {caption && (
        <div
          className="px-6 py-3 bg-black/60 text-white/90 text-[14px] text-center max-w-[780px] mx-auto line-clamp-2 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          {caption}
        </div>
      )}
    </div>
  );
}
