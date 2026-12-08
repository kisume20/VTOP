import React, { useEffect, useRef, useState } from 'react';
import { Flame, Swords, Trophy, Zap } from 'lucide-react';
import type { PkBattleState } from '@vtop/shared';
import { Avatar } from '../ui';
import { formatCompactNumber } from '../../lib/format';
import { animatePop, gsap, prefersReducedMotion } from '../../lib/gsapMotion';

const MVP_RING = [
  'ring-2 ring-[#FFB800]', // Gold #1
  'ring-2 ring-[#CBD5E1]', // Silver #2
  'ring-2 ring-[#CD7F32]', // Bronze #3
];

export function PKProgressBar({ pk }: { pk: PkBattleState }) {
  const [remainingSec, setRemainingSec] = useState(0);
  const [leadChangeText, setLeadChangeText] = useState<string | null>(null);
  const barARef = useRef<HTMLDivElement>(null);
  const scoreARef = useRef<HTMLSpanElement>(null);
  const scoreBRef = useRef<HTMLSpanElement>(null);
  const prevLeaderRef = useRef<'A' | 'B' | 'TIE'>('TIE');

  useEffect(() => {
    const update = () => {
      if (!pk.endsAtMs || pk.state !== 'RUNNING') {
        setRemainingSec(0);
        return;
      }
      const left = Math.max(0, Math.ceil((pk.endsAtMs - Date.now()) / 1000));
      setRemainingSec(left);
    };
    update();
    const id = setInterval(update, 500);
    return () => clearInterval(id);
  }, [pk.endsAtMs, pk.state]);

  const total = pk.teamA.score + pk.teamB.score;
  const pctA = total === 0 ? 50 : Math.min(92, Math.max(8, Math.round((pk.teamA.score / total) * 100)));
  const mins = String(Math.floor(remainingSec / 60)).padStart(2, '0');
  const secs = String(remainingSec % 60).padStart(2, '0');
  const isFinalRush = pk.state === 'RUNNING' && remainingSec > 0 && remainingSec <= 30;

  // Detect Lead Change ("⚡ LẬT KÈO!")
  useEffect(() => {
    const currentLeader: 'A' | 'B' | 'TIE' =
      pk.teamA.score > pk.teamB.score ? 'A' : pk.teamB.score > pk.teamA.score ? 'B' : 'TIE';
    if (
      pk.state === 'RUNNING' &&
      prevLeaderRef.current !== 'TIE' &&
      currentLeader !== 'TIE' &&
      prevLeaderRef.current !== currentLeader
    ) {
      const name = currentLeader === 'A' ? pk.teamA.host.displayName : pk.teamB.host.displayName;
      setLeadChangeText(`⚡ ${name} LẬT KÈO!`);
      const t = setTimeout(() => setLeadChangeText(null), 2600);
      prevLeaderRef.current = currentLeader;
      return () => clearTimeout(t);
    }
    if (currentLeader !== 'TIE') prevLeaderRef.current = currentLeader;
  }, [pk.teamA.score, pk.teamB.score, pk.state]);

  useEffect(() => {
    if (!barARef.current) return;
    if (prefersReducedMotion()) {
      barARef.current.style.width = `${pctA}%`;
    } else {
      gsap.to(barARef.current, { width: `${pctA}%`, duration: 0.55, ease: 'power3.out' });
    }
  }, [pctA]);

  useEffect(() => {
    if (pk.teamA.score > 0) animatePop(scoreARef.current, 1.18);
  }, [pk.teamA.score]);

  useEffect(() => {
    if (pk.teamB.score > 0) animatePop(scoreBRef.current, 1.18);
  }, [pk.teamB.score]);

  return (
    <div className="w-full px-3 py-2.5 bg-black/82 border-b border-white/10 text-white space-y-2" data-testid="pk-progress-bar">
      {/* Top Score & Countdown Row */}
      <div className="flex items-center justify-between gap-2 text-[13px] font-bold">
        <div className="flex items-center gap-1.5 min-w-0 max-w-[38%]">
          <span ref={scoreARef} className="inline-block text-[#38BDF8] truncate font-mono-num">
            {pk.teamA.host.displayName}: {formatCompactNumber(pk.teamA.score)}
          </span>
          {(pk.teamA.winStreak || 0) > 0 && (
            <span className="shrink-0 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#FFB800]/20 text-[#FFB800] text-[11px]">
              <Flame className="w-3 h-3" /> {pk.teamA.winStreak}
            </span>
          )}
        </div>

        <span
          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[13px] font-mono-num shrink-0 ${
            isFinalRush
              ? 'bg-[#FF2E5B] text-white animate-pulse shadow-[0_0_16px_rgba(255,46,91,0.7)]'
              : 'bg-white/12 text-white'
          }`}
        >
          <Swords className="w-3.5 h-3.5 text-[#FFB800]" />
          {pk.state === 'RUNNING' ? (
            <span>
              {isFinalRush ? 'TĂNG TỐC ' : ''}
              {mins}:{secs}
            </span>
          ) : pk.state === 'COMPLETED' ? (
            <span className="inline-flex items-center gap-1 text-[#FFB800]">
              <Trophy className="w-3.5 h-3.5" />
              {pk.winnerTeam === 'DRAW'
                ? 'Hòa'
                : pk.winnerTeam === 'A'
                  ? `${pk.teamA.host.displayName} thắng`
                  : `${pk.teamB.host.displayName} thắng`}
            </span>
          ) : (
            <span>{pk.state}</span>
          )}
        </span>

        <div className="flex items-center justify-end gap-1.5 min-w-0 max-w-[38%]">
          {(pk.teamB.winStreak || 0) > 0 && (
            <span className="shrink-0 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#FFB800]/20 text-[#FFB800] text-[11px]">
              <Flame className="w-3 h-3" /> {pk.teamB.winStreak}
            </span>
          )}
          <span ref={scoreBRef} className="inline-block text-[#FF5778] truncate text-right font-mono-num">
            {formatCompactNumber(pk.teamB.score)} :{pk.teamB.host.displayName}
          </span>
        </div>
      </div>

      {/* Glowing Split PK Progress Bar */}
      <div className="relative h-3.5 w-full rounded-full overflow-hidden flex bg-white/15 p-[1px]">
        <div
          ref={barARef}
          className={`h-full rounded-l-full bg-gradient-to-r from-[#0284C7] to-[#38BDF8] ${
            pk.teamA.score > pk.teamB.score ? 'shadow-[0_0_14px_rgba(56,189,248,0.9)]' : ''
          }`}
          style={{ width: '50%' }}
        />
        <div
          className={`h-full rounded-r-full bg-gradient-to-r from-[#FF2E5B] to-[#FF6B4A] flex-1 ${
            pk.teamB.score > pk.teamA.score ? 'shadow-[0_0_14px_rgba(255,46,91,0.9)]' : ''
          }`}
        />
      </div>

      {/* Lead Change Flash Banner */}
      {leadChangeText && (
        <div className="flex justify-center">
          <span className="inline-flex items-center gap-1 px-3 py-0.5 rounded-full bg-gradient-to-r from-[#FFB800] to-[#FF2E5B] text-white text-[12px] font-extrabold shadow-lg">
            <Zap className="w-3.5 h-3.5 fill-white" /> {leadChangeText}
          </span>
        </div>
      )}

      {/* Top 3 MVP Supporters Row (Gold / Silver / Bronze) */}
      {(pk.teamA.topSupporters.length > 0 || pk.teamB.topSupporters.length > 0) && (
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-white/60 font-semibold">MVP</span>
            {pk.teamA.topSupporters.slice(0, 3).map((s, i) => (
              <div key={s.user.id} className={`rounded-full ${MVP_RING[i]}`} title={`${s.user.displayName}: ${s.score}`}>
                <Avatar src={s.user.avatarUrl} name={s.user.displayName} size="xs" />
              </div>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            {pk.teamB.topSupporters.slice(0, 3).map((s, i) => (
              <div key={s.user.id} className={`rounded-full ${MVP_RING[i]}`} title={`${s.user.displayName}: ${s.score}`}>
                <Avatar src={s.user.avatarUrl} name={s.user.displayName} size="xs" />
              </div>
            ))}
            <span className="text-[11px] text-white/60 font-semibold">MVP</span>
          </div>
        </div>
      )}
    </div>
  );
}
