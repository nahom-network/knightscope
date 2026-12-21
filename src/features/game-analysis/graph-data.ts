import { bestWhiteEval } from './lines';
import { evalToCp, formatEvalShort } from './evaluation';
import type { MoveAnalysis, MoveClass, PositionAnalysis, WhiteEval } from './types';

export interface GraphPoint {
  ply: number;
  moveNumber: number;
  label: string;
  shortLabel: string;
  san: string | null;
  evalWhite: WhiteEval;
  cpWhite: number;
  graphValue: number;
  kind: 'start' | 'move' | 'mate' | 'checkmate';
  classification: MoveClass | null;
  critical: boolean;
  move: MoveAnalysis | null;
}

/** Build Recharts data from whatever positions have been evaluated so far. */
export function buildGraphPoints(
  positions: Record<number, PositionAnalysis>,
  moves: MoveAnalysis[],
  criticalPlies: Iterable<number> = [],
  totalMoves?: number,
): GraphPoint[] {
  const criticalSet = new Set(criticalPlies);
  const moveByPly = new Map(moves.map((move) => [move.ply, move]));
  const maxPly = Math.max(totalMoves ?? 0, ...Object.keys(positions).map(Number), ...moves.map((move) => move.ply), 0);
  const points: GraphPoint[] = [];

  for (let ply = 0; ply <= maxPly; ply += 1) {
    const position = positions[ply];
    if (!position) continue;
    let evalWhite: WhiteEval;
    try {
      evalWhite = bestWhiteEval(position);
    } catch {
      continue;
    }
    const move = moveByPly.get(ply) ?? null;
    const cpWhite = evalToCp(evalWhite);
    const mate = evalWhite.mate !== null;
    const whiteWins = evalWhite.winner ? evalWhite.winner === 'w' : (evalWhite.mate ?? 0) > 0;
    const graphValue = mate ? (evalWhite.winner === 'draw' ? 0 : (whiteWins ? 1 : -1) * 8.35) : Math.max(-8.35, Math.min(8.35, cpWhite / 100));
    const san = move?.san ?? position.bestMoveSan ?? null;
    const isCheckmateTerminal = mate && evalWhite.mate === 0;
    const displaySan = ply === 0 ? null : (san ?? `Move ${Math.ceil(ply / 2)}`);
    points.push({
      ply,
      moveNumber: ply === 0 ? 0 : Math.ceil(ply / 2),
      label: ply === 0 ? 'Start' : `${ply % 2 === 1 ? `${Math.ceil(ply / 2)}.` : `${Math.ceil(ply / 2)}...`} ${displaySan ?? ''}`.trim(),
      shortLabel: ply === 0 ? 'Start' : (displaySan ?? `${Math.ceil(ply / 2)}`),
      san: displaySan,
      evalWhite,
      cpWhite,
      graphValue,
      kind: ply === 0 ? 'start' : isCheckmateTerminal ? 'checkmate' : mate ? 'mate' : 'move',
      classification: move?.classification ?? null,
      critical: criticalSet.has(ply) || Boolean(move?.isCritical),
      move,
    });
  }
  return points;
}

export function graphEvalLabel(point: Pick<GraphPoint, 'evalWhite'>): string {
  return formatEvalShort(point.evalWhite);
}

export function describeGraphPoint(point: Pick<GraphPoint, 'evalWhite' | 'move' | 'ply'>): string {
  if (point.move?.explanation) return point.move.explanation;
  if (point.ply === 0) return 'Starting position.';
  if (point.evalWhite.mate !== null) {
    if (point.evalWhite.mate === 0) return 'Checkmate.';
    return point.evalWhite.winner === 'w' || (point.evalWhite.winner === undefined && point.evalWhite.mate > 0)
      ? `White has a forced mate in ${Math.abs(point.evalWhite.mate)}.`
      : `Black has a forced mate in ${Math.abs(point.evalWhite.mate)}.`;
  }
  const cp = point.evalWhite.cp ?? 0;
  if (Math.abs(cp) <= 20) return 'The position is roughly balanced.';
  return cp > 0
    ? `White is ahead by ${(cp / 100).toFixed(2)} pawns according to Stockfish.`
    : `Black is ahead by ${(Math.abs(cp) / 100).toFixed(2)} pawns according to Stockfish.`;
}
