import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Coins, Compass, Hash, Sparkles, Trophy } from 'lucide-react';
import { Avatar } from '../ui';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { formatCoins } from '../../lib/format';
import { useStaggerReveal } from '../../lib/gsapMotion';

export function DiscoverySidebar() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [rankings, setRankings] = useState<any>(null);
  const asideRef = useRef<HTMLElement>(null);

  useEffect(() => {
    apiRequest('/rankings?period=week')
      .then(setRankings)
      .catch(() => {});
  }, []);

  useStaggerReveal(asideRef, '.vtop-side-card', [Boolean(rankings)]);

  return (
    <aside ref={asideRef} className="hidden lg:flex flex-col gap-4 sticky top-[76px] mt-4">
      {/* Quick Wallet & Creator Hub */}
      <div className="vtop-side-card vtop-surface rounded-2xl border vtop-border p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-[15px] font-bold">Hệ sinh thái VTOP</span>
          {user && (
            <button
              type="button"
              onClick={() => navigate('/wallet')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F7B731]/15 text-[#F7B731] text-[13px] font-bold cursor-pointer"
            >
              <Coins className="w-3.5 h-3.5" /> {formatCoins(user.coinBalance)}
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => navigate('/wallet')}
            className="flex items-center gap-2 p-2.5 rounded-xl vtop-surface-2 hover:bg-[#F7B731]/12 text-[13px] font-semibold cursor-pointer pressable"
          >
            <Coins className="w-4 h-4 text-[#F7B731]" /> Ví Coin
          </button>
          <button
            type="button"
            onClick={() => navigate('/creator')}
            className="flex items-center gap-2 p-2.5 rounded-xl vtop-surface-2 hover:bg-[#2F89FF]/12 text-[13px] font-semibold cursor-pointer pressable"
          >
            <Sparkles className="w-4 h-4 text-[#2F89FF]" /> Sáng tạo
          </button>
          <button
            type="button"
            onClick={() => navigate('/rankings')}
            className="flex items-center gap-2 p-2.5 rounded-xl vtop-surface-2 hover:bg-[#2F89FF]/12 text-[13px] font-semibold cursor-pointer pressable"
          >
            <Trophy className="w-4 h-4 text-[#2F89FF]" /> Xếp hạng
          </button>
          <button
            type="button"
            onClick={() => navigate('/community')}
            className="flex items-center gap-2 p-2.5 rounded-xl vtop-surface-2 hover:bg-[#36B357]/12 text-[13px] font-semibold cursor-pointer pressable"
          >
            <Compass className="w-4 h-4 text-[#36B357]" /> Cộng đồng
          </button>
        </div>
      </div>

      {/* Top Creators */}
      {rankings?.topCreators?.length > 0 && (
        <div className="vtop-side-card vtop-surface rounded-2xl border vtop-border p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[15px] font-bold flex items-center gap-1.5">
              <Trophy className="w-4 h-4 text-[#F7B731]" /> Nhà sáng tạo nổi bật
            </h3>
            <button
              type="button"
              onClick={() => navigate('/rankings')}
              className="text-[13px] text-[#2F89FF] font-semibold cursor-pointer"
            >
              Xem tất cả
            </button>
          </div>
          <div className="space-y-2.5">
            {rankings.topCreators.slice(0, 4).map((item: any, idx: number) => (
              <button
                key={item.user.id}
                type="button"
                onClick={() => navigate(`/profile/${item.user.username}`)}
                className="w-full flex items-center justify-between gap-2.5 text-left hover:opacity-90 cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-5 text-[13px] font-bold vtop-muted">#{idx + 1}</span>
                  <Avatar src={item.user.avatarUrl} name={item.user.displayName} size="sm" verified={item.user.verified} />
                  <div className="min-w-0">
                    <div className="text-[14px] font-bold truncate">{item.user.displayName}</div>
                    <div className="text-[12px] vtop-muted truncate">@{item.user.username}</div>
                  </div>
                </div>
                <span className="text-[12px] vtop-muted shrink-0">{item.followers} theo dõi</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Trending Hashtags */}
      {rankings?.trendingHashtags?.length > 0 && (
        <div className="vtop-side-card vtop-surface rounded-2xl border vtop-border p-4 space-y-2.5">
          <h3 className="text-[15px] font-bold flex items-center gap-1.5">
            <Hash className="w-4 h-4 text-[#2F89FF]" /> Xu hướng trên VTOP
          </h3>
          <div className="flex flex-wrap gap-2">
            {rankings.trendingHashtags.slice(0, 8).map((h: any) => (
              <button
                key={h.tag}
                type="button"
                onClick={() => navigate(`/search?q=${encodeURIComponent(h.tag)}`)}
                className="px-3 py-1.5 rounded-full vtop-surface-2 hover:bg-[#2F89FF]/15 hover:text-[#2F89FF] text-[13px] font-semibold cursor-pointer transition-colors"
              >
                #{h.tag}
              </button>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}
