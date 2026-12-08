import { getDb } from '../db/index.js';
import { broadcastGlobal, emitToLiveRoom, emitToUser } from './hub.js';
import { mapUserSummary } from '../utils/userMapper.js';
import type { PkBattleState, PkMode, PkState } from '@vtop/shared';

const activeTimers = new Map<string, NodeJS.Timeout>();

function clearPkTimer(pkId: string): void {
  const t = activeTimers.get(pkId);
  if (t) {
    clearTimeout(t);
    activeTimers.delete(pkId);
  }
}

export function getPkStateSnapshot(pkId: string): PkBattleState | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM pk_battles WHERE id = ?').get(pkId) as
    | {
        id: string;
        mode: PkMode;
        state: PkState;
        room_a_id: string;
        host_a_id: string;
        room_b_id: string;
        host_b_id: string;
        duration_sec: number;
        score_a: number;
        score_b: number;
        winner_team: 'A' | 'B' | 'DRAW' | null;
        started_at_ms: number | null;
        ends_at_ms: number | null;
      }
    | undefined;
  if (!row) return null;

  const hostA = db
    .prepare('SELECT id, username, display_name, avatar_url, verified, role, user_level, creator_level FROM users WHERE id = ?')
    .get(row.host_a_id) as any;
  const hostB = db
    .prepare('SELECT id, username, display_name, avatar_url, verified, role, user_level, creator_level FROM users WHERE id = ?')
    .get(row.host_b_id) as any;

  const getTopSupporters = (team: 'A' | 'B') => {
    const rows = db
      .prepare(
        `SELECT u.id, u.username, u.display_name, u.avatar_url, u.verified, u.role, u.user_level, u.creator_level, SUM(c.score) as total_score
         FROM pk_contributions c
         JOIN users u ON u.id = c.user_id
         WHERE c.pk_id = ? AND c.team = ?
         GROUP BY c.user_id
         ORDER BY total_score DESC
         LIMIT 5`,
      )
      .all(pkId, team) as Array<any>;
    return rows.map((r) => ({ user: mapUserSummary(r), score: Number(r.total_score) }));
  };

  const getWinStreak = (hostId: string): number => {
    const recent = db
      .prepare(
        `SELECT host_a_id, host_b_id, winner_team
         FROM pk_battles
         WHERE state = 'COMPLETED' AND (host_a_id = ? OR host_b_id = ?)
         ORDER BY updated_at DESC
         LIMIT 20`,
      )
      .all(hostId, hostId) as Array<{ host_a_id: string; host_b_id: string; winner_team: string | null }>;
    let streak = 0;
    for (const b of recent) {
      const won = (b.host_a_id === hostId && b.winner_team === 'A') || (b.host_b_id === hostId && b.winner_team === 'B');
      if (won) streak += 1;
      else break;
    }
    return streak;
  };

  return {
    id: row.id,
    mode: row.mode,
    state: row.state,
    durationSec: row.duration_sec,
    serverTimeMs: Date.now(),
    startedAtMs: row.started_at_ms,
    endsAtMs: row.ends_at_ms,
    teamA: {
      roomId: row.room_a_id,
      host: mapUserSummary(hostA),
      score: row.score_a,
      winStreak: getWinStreak(row.host_a_id),
      topSupporters: getTopSupporters('A'),
    },
    teamB: {
      roomId: row.room_b_id,
      host: mapUserSummary(hostB),
      score: row.score_b,
      winStreak: getWinStreak(row.host_b_id),
      topSupporters: getTopSupporters('B'),
    },
    winnerTeam: row.winner_team,
  };
}

export function broadcastPkState(pkId: string): PkBattleState | null {
  const snap = getPkStateSnapshot(pkId);
  if (!snap) return null;
  emitToLiveRoom(snap.teamA.roomId, 'pk:state', snap);
  emitToLiveRoom(snap.teamB.roomId, 'pk:state', snap);
  emitToUser(snap.teamA.host.id, 'pk:state', snap);
  emitToUser(snap.teamB.host.id, 'pk:state', snap);
  if (snap.state === 'COMPLETED' || snap.state === 'RUNNING') {
    broadcastGlobal('rankings:updated', { reason: 'pk', pkId: snap.id });
    broadcastGlobal('live:rooms_updated', { reason: 'pk', pkId: snap.id });
  }
  return snap;
}

export function schedulePkInviteExpiry(pkId: string, timeoutMs = 45_000): void {
  clearPkTimer(pkId);
  const timer = setTimeout(() => {
    const db = getDb();
    const row = db.prepare('SELECT state FROM pk_battles WHERE id = ?').get(pkId) as { state: PkState } | undefined;
    if (row && row.state === 'INVITING') {
      db.prepare("UPDATE pk_battles SET state = 'EXPIRED', updated_at = datetime('now') WHERE id = ?").run(pkId);
      broadcastPkState(pkId);
    }
    activeTimers.delete(pkId);
  }, timeoutMs);
  timer.unref();
  activeTimers.set(pkId, timer);
}

/**
 * Transitions ACCEPTED -> PREPARING -> COUNTDOWN -> RUNNING -> FINISHING -> COMPLETED
 */
export function startPkLifecycle(pkId: string): PkBattleState | null {
  clearPkTimer(pkId);
  const db = getDb();
  const row = db
    .prepare('SELECT id, room_a_id, room_b_id, duration_sec FROM pk_battles WHERE id = ?')
    .get(pkId) as { id: string; room_a_id: string; room_b_id: string; duration_sec: number } | undefined;
  if (!row) return null;

  // Bind active PK to both live rooms
  db.prepare('UPDATE live_rooms SET active_pk_id = ? WHERE id IN (?, ?)').run(pkId, row.room_a_id, row.room_b_id);
  db.prepare("UPDATE pk_battles SET state = 'PREPARING', updated_at = datetime('now') WHERE id = ?").run(pkId);
  broadcastPkState(pkId);

  const countdownDelay = process.env.NODE_ENV === 'test' ? 50 : 1200;
  const runDelay = process.env.NODE_ENV === 'test' ? 100 : 3000;

  const t1 = setTimeout(() => {
    db.prepare("UPDATE pk_battles SET state = 'COUNTDOWN', updated_at = datetime('now') WHERE id = ? AND state = 'PREPARING'").run(pkId);
    broadcastPkState(pkId);

    const t2 = setTimeout(() => {
      const nowMs = Date.now();
      const endsAtMs = nowMs + row.duration_sec * 1000;
      db.prepare(
        "UPDATE pk_battles SET state = 'RUNNING', started_at_ms = ?, ends_at_ms = ?, updated_at = datetime('now') WHERE id = ? AND state = 'COUNTDOWN'",
      ).run(nowMs, endsAtMs, pkId);
      broadcastPkState(pkId);

      const t3 = setTimeout(() => {
        finishPkBattle(pkId);
      }, row.duration_sec * 1000);
      t3.unref();
      activeTimers.set(pkId, t3);
    }, runDelay);
    t2.unref();
    activeTimers.set(pkId, t2);
  }, countdownDelay);
  t1.unref();
  activeTimers.set(pkId, t1);

  return getPkStateSnapshot(pkId);
}

export function finishPkBattle(pkId: string, forcedState?: 'CANCELLED' | 'DISCONNECTED' | 'FAILED'): PkBattleState | null {
  clearPkTimer(pkId);
  const db = getDb();
  const row = db
    .prepare('SELECT id, room_a_id, room_b_id, score_a, score_b, state FROM pk_battles WHERE id = ?')
    .get(pkId) as
    | { id: string; room_a_id: string; room_b_id: string; score_a: number; score_b: number; state: PkState }
    | undefined;
  if (!row) return null;

  if (forcedState) {
    db.prepare("UPDATE pk_battles SET state = ?, updated_at = datetime('now') WHERE id = ?").run(forcedState, pkId);
    db.prepare('UPDATE live_rooms SET active_pk_id = NULL WHERE active_pk_id = ?').run(pkId);
    return broadcastPkState(pkId);
  }

  db.prepare("UPDATE pk_battles SET state = 'FINISHING', updated_at = datetime('now') WHERE id = ?").run(pkId);
  broadcastPkState(pkId);

  const winner: 'A' | 'B' | 'DRAW' =
    row.score_a > row.score_b ? 'A' : row.score_b > row.score_a ? 'B' : 'DRAW';

  db.prepare(
    "UPDATE pk_battles SET state = 'COMPLETED', winner_team = ?, updated_at = datetime('now') WHERE id = ?",
  ).run(winner, pkId);
  db.prepare('UPDATE live_rooms SET active_pk_id = NULL WHERE active_pk_id = ?').run(pkId);

  const finalSnap = broadcastPkState(pkId);
  if (finalSnap) {
    emitToLiveRoom(finalSnap.teamA.roomId, 'pk:completed', finalSnap);
    emitToLiveRoom(finalSnap.teamB.roomId, 'pk:completed', finalSnap);
  }
  return finalSnap;
}
