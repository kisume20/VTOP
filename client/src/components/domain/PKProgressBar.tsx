import React, { useEffect, useRef, useState } from 'react';
import { Swords, Trophy } from 'lucide-react';
import type { PkBattleState } from '@vtop/shared';
import { formatCompactNumber } from '../../lib/format';
import { animatePop, gsap, prefersReducedMotion } from '../../lib/gsapMotion';

export function PKProgressBar({ pk }: { pk: PkBattleState }) {
  const [remainingSec, setRemainingSec] = useState(0);
  const barARef = useRef<HTMLDivElement>(null);
  const scoreARef = useRef<HTMLSpanElement>(null);
  const scoreBRef = useRef<HTMLSpanElement>(null);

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

  useEffect(() => {
    if (!barARef.current) return;
    if (prefersReducedMotion()) {
      barARef.current.style.width = `${pctA}%`;
    } else {
      gsap.to(barARef.current, { width: `${pctA}%`, duration: 0.55, ease: 'power3.out' });
    }
  }, [pctA]);

  useEffect(() => {
    if (pk.teamA.score > 0) animatePop(scoreARef.current, 1.15);
  }, [pk.teamA.score]);

  useEffect(() => {
    if (pk.teamB.score > 0) animatePop(scoreBRef.current, 1.15);
  }, [pk.teamB.score]);

  return (
    <div className="w-full px-3 py-2 bg-black/75 text-white" data-testid="pk-progress-bar">
      <div className="flex items-center justify-between text-[13px] font-bold mb-1.5">
        <span ref={scoreARef} className="inline-block text-[#5EA8FF] truncate max-w-[38%]">
          {pk.teamA.host.displayName}: {formatCompactNumber(pk.teamA.score)}
        </span>
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/15 text-[13px]">
          <Swords className="w-3.5 h-3.5 text-[#F7B125]" />
          {pk.state === 'RUNNING' ? (
            <span className={remainingSec <= 15 ? 'text-[#F35369] animate-pulse' : ''}>
              {mins}:{secs}
            </span>
          ) : pk.state === 'COMPLETED' ? (
            <span className="inline-flex items-center gap-1 text-[#F7B125]">
              <Trophy className="w-3.5 h-3.5" />
              {pk.winnerTeam === 'DRAW' ? 'Hòa' : pk.winnerTeam === 'A' ? `${pk.teamA.host.displayName} thắng` : `${pk.teamB.host.displayName} thắng`}
            </span>
          ) : (
            <span>{pk.state}</span>
          )}
        </span>
        <span ref={scoreBRef} className="inline-block text-[#FF6B81] truncate max-w-[38%] text-right">
          {formatCompactNumber(pk.teamB.score)} :{pk.teamB.host.displayName}
        </span>
      </div>

      <div className="h-3.5 w-full rounded-full overflow-hidden flex bg-white/20 p-[1px]">
        <div
          ref={barARef}
          className={`h-full rounded-l-full bg-gradient-to-r from-[#1877F2] to-[#3B9BFF] ${
            pk.teamA.score > pk.teamB.score ? 'shadow-[0_0_14px_rgba(47,137,255,0.85)]' : ''
          }`}
          style={{ width: '50%' }}
        />
        <div
          className={`h-full rounded-r-full bg-gradient-to-r from-[#F4435E] to-[#E41E3F] flex-1 ${
            pk.teamB.score > pk.teamA.score ? 'shadow-[0_0_14px_rgba(244,67,94,0.85)]' : ''
          }`}
        />
      </div>
    </div>
  );
}
