import type { UciLine } from '@/features/engine/types';
import type { EngineLineView, WhiteEval } from './types';

export const MATE_CP = 10_000;
export const MAX_CP_LOSS = 1_000;

/** Convert a UCI score (side-to-move POV) to White's point of view. */
export function whiteEvalFromUci(scoreCp: number | null, mate: number | null, turn: 'w' | 'b'): WhiteEval {
  if (mate !== null && Number.isFinite(mate)) {
    // UCI `score mate 0` means the side to move is already checkmated.
    const winner: 'w' | 'b' = mate === 0 ? (turn === 'w' ? 'b' : 'w') : mate > 0 ? turn : turn === 'w' ? 'b' : 'w';
    const signedMate = mate === 0 ? 0 : winner === 'w' ? Math.abs(mate) : -Math.abs(mate);
    return { cp: null, mate: signedMate, winner };
  }
  const cp = scoreCp !== null && Number.isFinite(scoreCp) ? scoreCp : 0;
  return { cp: turn === 'w' ? cp : -cp, mate: null };
}

/** Map a White-POV evaluation to a signed centipawn number. Mate is clamped near ±10000. */
export function evalToCp(value: WhiteEval): number {
  if (value.mate !== null) {
    const distance = Math.min(Math.abs(value.mate), 100);
    const magnitude = MATE_CP - distance * 10;
    const whiteWins = value.winner ? value.winner === 'w' : value.mate > 0;
    if (value.winner === 'draw') return 0;
    return whiteWins ? magnitude : -magnitude;
  }
  if (value.cp === null) return 0;
  return Math.max(-MATE_CP + 1000, Math.min(MATE_CP - 1000, value.cp));
}

/** Convert a White-POV evaluation to the mover's point of view. */
export function evalForColor(value: WhiteEval, color: 'w' | 'b'): WhiteEval {
  if (color === 'w') return value;
  return {
    cp: value.cp === null ? null : -value.cp,
    mate: value.mate === null || value.mate === 0 ? value.mate : -value.mate,
    ...(value.winner ? { winner: value.winner === 'w' ? 'b' : value.winner === 'b' ? 'w' : 'draw' } : {}),
  };
}

/** Convert a signed centipawn score in White's POV to a number from `color`'s POV. */
export function cpForColor(cpWhite: number, color: 'w' | 'b'): number {
  return color === 'w' ? cpWhite : -cpWhite;
}

/** White's expected score in percent, using a logistic curve that never saturates past ±100. */
export function winProbabilityWhite(cpWhite: number): number {
  const cp = Math.max(-MATE_CP, Math.min(MATE_CP, cpWhite));
  return 50 + 50 * Math.tanh(0.00184104 * cp);
}

/** Expected score for the side whose POV `cpMover` is expressed in. */
export function winProbabilityForMover(cpMover: number): number {
  return winProbabilityWhite(cpMover);
}

export function winProbabilityDrop(cpBeforeMover: number, cpAfterMover: number): number {
  const before = winProbabilityForMover(cpBeforeMover);
  const after = winProbabilityForMover(cpAfterMover);
  return Math.max(0, before - after);
}

/**
 * Per-move accuracy, adapted from the open-source Lichess formula.
 * `drop` is the drop in expected score for the mover, in percentage points.
 */
export function accuracyFromWinProbDrop(drop: number): number {
  const clamped = Math.max(0, Math.min(100, drop));
  const value = 103.1668 * Math.exp(-0.04354 * clamped) - 3.1669;
  return Math.max(0, Math.min(100, value));
}

export function cpLoss(beforeMover: number, afterMover: number): number {
  return Math.max(0, Math.min(MAX_CP_LOSS, beforeMover - afterMover));
}

/** True when the evaluation represents a forced mate for the side `color`. */
export function isMateFor(value: WhiteEval, color: 'w' | 'b'): boolean {
  if (value.mate === null || value.winner === 'draw') return false;
  if (value.winner) return value.winner === color;
  return color === 'w' ? value.mate > 0 : value.mate < 0;
}

export function formatWhiteEval(value: WhiteEval, options: { sign?: boolean } = {}): string {
  const sign = options.sign ?? true;
  if (value.mate !== null) {
    const distance = Math.abs(value.mate);
    if (value.mate === 0) return '#';
    const whiteWins = value.winner ? value.winner === 'w' : value.mate > 0;
    return `${whiteWins ? (sign ? '+' : '') : '-'}M${distance}`;
  }
  const pawns = (value.cp ?? 0) / 100;
  if (Math.abs(pawns) < 0.005) return '0.00';
  const formatted = Math.abs(pawns).toFixed(2);
  return `${pawns > 0 ? '+' : '-'}${formatted}`;
}

/** Short numeric label for dense UI, e.g. +1.35, -0.85 or M5. */
export function formatEvalShort(value: WhiteEval): string {
  if (value.mate !== null) {
    if (value.mate === 0) return '#';
    const whiteWins = value.winner ? value.winner === 'w' : value.mate > 0;
    return `${whiteWins ? '' : '-'}M${Math.abs(value.mate)}`;
  }
  const pawns = (value.cp ?? 0) / 100;
  if (Math.abs(pawns) < 0.005) return '0.00';
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(2)}`;
}

/** Percentage of the evaluation bar filled by White (0–100). Bounded by win probability. */
export function evalBarPercent(value: WhiteEval): number {
  if (value.mate !== null) {
    if (value.winner === 'draw') return 50;
    const whiteWins = value.winner ? value.winner === 'w' : value.mate > 0;
    return whiteWins ? 100 : 0;
  }
  return winProbabilityWhite(value.cp ?? 0);
}

/** Convert raw UCI lines from a position into UI-ready candidate lines (White POV). */
export function buildLineViews(
  lines: UciLine[],
  turn: 'w' | 'b',
  convertPv: (pv: string[]) => Array<{ uci: string; san: string; pvSan: string[] }>,
): EngineLineView[] {
  return lines
    .filter((line) => line.pv.length > 0)
    .map((line) => {
      const converted = convertPv(line.pv);
      const first = converted[0];
      const scoreWhite = whiteEvalFromUci(line.scoreCp, line.mate, turn);
      return {
        multipv: line.multipv,
        moveUci: first?.uci ?? line.pv[0] ?? '',
        moveSan: first?.san ?? line.pv[0] ?? '',
        scoreWhite,
        cpWhite: evalToCp(scoreWhite),
        pvUci: converted.length > 0 ? converted.map((item) => item.uci) : line.pv,
        pvSan: converted.length > 0 ? converted.flatMap((item) => item.pvSan) : line.pv,
        depth: line.depth,
      };
    })
    .filter((line) => line.moveUci.length > 0)
    .sort((a, b) => a.multipv - b.multipv);
}
