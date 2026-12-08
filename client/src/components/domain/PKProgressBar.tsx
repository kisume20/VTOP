import React, { useEffect, useState } from 'react';
import { Swords, Trophy } from 'lucide-react';
import type { PkBattleState } from '@vtop/shared';
import { formatCompactNumber } from '../../lib/format';

export function PKProgressBar({ pk }: { pk: PkBattleState }) {
  const [remainingSec, setRemainingSec] = useState(0);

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

  return (
    <div className="w-full px-3 py-2 bg-black/75 text-white" data-testid="pk-progress-bar">
      <div className="flex items-center justify-between text-[13px] font-bold mb-1.5">
        <span className="text-[#5EA8FF] truncate max-w-[38%]">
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
        <span className="text-[#FF6B81] truncate max-w-[38%] text-right">
          {formatCompactNumber(pk.teamB.score)} :{pk.teamB.host.displayName}
        </span>
      </div>

      <div className="h-3.5 w-full rounded-full overflow-hidden flex bg-white/20">
        <div
          className="h-full bg-[#1877F2] transition-all duration-300"
          style={{ width: `${pctA}%` }}
        />
        <div
          className="h-full bg-[#E41E3F] transition-all duration-300 flex-1"
        />
      </div>
    </div>
  );
}
