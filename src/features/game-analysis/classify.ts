import { Chess } from 'chess.js';
import { materialValue } from '@/lib/chess/fen';
import { parseUciMove, uciMovesEqual } from '@/features/engine/types';
import { evalForColor, evalToCp, formatEvalShort, cpLoss as calcCpLoss, winProbabilityDrop, accuracyFromWinProbDrop } from './evaluation';
import type { EngineLineView, MoveClass, WhiteEval } from './types';

export interface MoveClassMeta {
  id: MoveClass;
  label: string;
  description: string;
  color: string;
  chipClass: string;
  solidClass: string;
  textClass: string;
  short: string;
}

export const MOVE_CLASS_META: Record<MoveClass, MoveClassMeta> = {
  brilliant: {
    id: 'brilliant',
    label: 'Brilliant',
    short: '!!',
    description: 'A sound, exceptional sacrifice that matches the engine’s top choice and keeps a strong position.',
    color: '#1b9a8a',
    chipClass: 'border-teal-600/20 bg-teal-500/12 text-teal-700 dark:border-teal-300/20 dark:bg-teal-400/12 dark:text-teal-200',
    solidClass: 'bg-[#1b9a8a] text-white',
    textClass: 'text-teal-700 dark:text-teal-300',
  },
  great: {
    id: 'great',
    label: 'Great',
    short: '!',
    description: 'The engine’s top move and clearly ahead of every alternative — often the only move that keeps the position on track.',
    color: '#3978c9',
    chipClass: 'border-blue-600/20 bg-blue-500/12 text-blue-700 dark:border-blue-300/20 dark:bg-blue-400/12 dark:text-blue-200',
    solidClass: 'bg-[#3978c9] text-white',
    textClass: 'text-blue-700 dark:text-blue-300',
  },
  best: {
    id: 'best',
    label: 'Best',
    short: '★',
    description: 'Matches Stockfish’s preferred move.',
    color: '#23845c',
    chipClass: 'border-emerald-600/20 bg-emerald-500/12 text-emerald-700 dark:border-emerald-300/20 dark:bg-emerald-400/12 dark:text-emerald-200',
    solidClass: 'bg-[#23845c] text-white',
    textClass: 'text-emerald-700 dark:text-emerald-300',
  },
  excellent: {
    id: 'excellent',
    label: 'Excellent',
    short: '✓',
    description: 'A very strong move that keeps almost all of the position’s value.',
    color: '#3f9278',
    chipClass: 'border-emerald-500/20 bg-emerald-400/10 text-emerald-700 dark:text-emerald-300',
    solidClass: 'bg-[#3f9278] text-white',
    textClass: 'text-emerald-700 dark:text-emerald-300',
  },
  good: {
    id: 'good',
    label: 'Good',
    short: '·',
    description: 'A reasonable move with no meaningful change in the evaluation.',
    color: '#7d9085',
    chipClass: 'border-border bg-secondary/70 text-muted-foreground',
    solidClass: 'bg-[#7d9085] text-white',
    textClass: 'text-muted-foreground',
  },
  inaccuracy: {
    id: 'inaccuracy',
    label: 'Inaccuracy',
    short: '?!',
    description: 'A small but meaningful concession — the position loses some of its strength.',
    color: '#c9962e',
    chipClass: 'border-amber-500/25 bg-amber-400/14 text-amber-800 dark:border-amber-300/20 dark:text-amber-200',
    solidClass: 'bg-[#c9962e] text-[#1b1407]',
    textClass: 'text-amber-700 dark:text-amber-300',
  },
  mistake: {
    id: 'mistake',
    label: 'Mistake',
    short: '?',
    description: 'A significant evaluation loss that changes the character of the game.',
    color: '#d5762e',
    chipClass: 'border-orange-500/25 bg-orange-400/14 text-orange-800 dark:border-orange-300/20 dark:text-orange-200',
    solidClass: 'bg-[#d5762e] text-white',
    textClass: 'text-orange-700 dark:text-orange-300',
  },
  blunder: {
    id: 'blunder',
    label: 'Blunder',
    short: '??',
    description: 'A major evaluation loss, often turning a win or draw into a loss.',
    color: '#bf4338',
    chipClass: 'border-red-500/25 bg-red-500/12 text-red-700 dark:border-red-300/20 dark:bg-red-400/14 dark:text-red-200',
    solidClass: 'bg-[#bf4338] text-white',
    textClass: 'text-red-700 dark:text-red-300',
  },
  missed_win: {
    id: 'missed_win',
    label: 'Missed win',
    short: '±',
    description: 'A winning position was not maintained; the advantage slipped below a clear win.',
    color: '#ad3f6c',
    chipClass: 'border-rose-600/25 bg-rose-500/12 text-rose-700 dark:border-rose-300/20 dark:bg-rose-400/14 dark:text-rose-200',
    solidClass: 'bg-[#ad3f6c] text-white',
    textClass: 'text-rose-700 dark:text-rose-300',
  },
  missed_opportunity: {
    id: 'missed_opportunity',
    label: 'Missed opportunity',
    short: '△',
    description: 'A promising position or tactic was not converted into a clear advantage.',
    color: '#8557b5',
    chipClass: 'border-violet-600/25 bg-violet-500/12 text-violet-700 dark:border-violet-300/20 dark:bg-violet-400/14 dark:text-violet-200',
    solidClass: 'bg-[#8557b5] text-white',
    textClass: 'text-violet-700 dark:text-violet-300',
  },
  forced: {
    id: 'forced',
    label: 'Forced',
    short: '□',
    description: 'There was only one legal move.',
    color: '#78867f',
    chipClass: 'border-border bg-secondary/60 text-muted-foreground',
    solidClass: 'bg-[#78867f] text-white',
    textClass: 'text-muted-foreground',
  },
};

export const MOVE_CLASS_ORDER: MoveClass[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'inaccuracy',
  'mistake',
  'blunder',
  'missed_win',
  'missed_opportunity',
  'forced',
];

export interface ClassifyMoveInput {
  ply: number;
  color: 'w' | 'b';
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  evalBefore: WhiteEval;
  evalAfter: WhiteEval;
  /** Candidate lines for the position before the move, best first. */
  linesBefore: EngineLineView[];
  bestMoveUci: string | null;
}

export interface ClassificationOutcome {
  classification: MoveClass;
  tags: string[];
  cpLoss: number;
  winProbDrop: number;
  accuracy: number;
  explanation: string;
  isCritical: boolean;
  bestMoveSan: string | null;
}

export function countLegalMoves(fen: string): number {
  try {
    return new Chess(fen).moves().length;
  } catch {
    return 0;
  }
}

/**
 * Look through the engine's principal variation for a sound material sacrifice.
 * A piece is considered sacrificed when the mover's on-board material drops by at
 * least a minor piece (1.9 pawns) after an opponent reply inside the PV.
 */
export function detectSacrifice(fenBefore: string, pvUci: string[], color: 'w' | 'b'): { sacrificed: boolean; maxDrop: number } {
  if (pvUci.length < 2) return { sacrificed: false, maxDrop: 0 };
  try {
    const chess = new Chess(fenBefore);
    const start = materialValue(fenBefore);
    const base = color === 'w' ? start.w : start.b;
    let maxDrop = 0;
    const limit = Math.min(pvUci.length, 12);
    for (let i = 0; i < limit; i += 1) {
      const parsed = parseUciMove(pvUci[i] ?? '');
      if (!parsed) break;
      let move;
      try {
        move = chess.move(parsed);
      } catch {
        break;
      }
      if (!move) break;
      // Check material after each opponent reply (odd indices, 0-based).
      if (i % 2 === 1) {
        const current = materialValue(chess.fen());
        const own = color === 'w' ? current.w : current.b;
        maxDrop = Math.max(maxDrop, base - own);
      }
      if (chess.isGameOver()) break;
    }
    return { sacrificed: maxDrop >= 1.9 - 1e-9, maxDrop };
  } catch {
    return { sacrificed: false, maxDrop: 0 };
  }
}

function sideName(color: 'w' | 'b'): string {
  return color === 'w' ? 'White' : 'Black';
}

function formatDelta(value: number): string {
  return `${Math.round(value)}`;
}

/**
 * Classify one played move. This is intentionally more than a centipawn
 * lookup: it combines evaluation loss, win-probability swing, legal-move
 * availability, candidate spacing, game-state swings and PV sacrifice checks.
 */
export function classifyMove(input: ClassifyMoveInput): ClassificationOutcome {
  const { color, san, uci, fenBefore, evalBefore, evalAfter, linesBefore } = input;
  const mover = sideName(color);

  const beforeMover = evalToCp(evalForColor(evalBefore, color));
  const afterMover = evalToCp(evalForColor(evalAfter, color));
  const loss = calcCpLoss(beforeMover, afterMover);
  const drop = winProbabilityDrop(beforeMover, afterMover);
  const moveAccuracy = accuracyFromWinProbDrop(drop);

  const bestLine = linesBefore[0] ?? null;
  const secondLine = linesBefore[1] ?? null;
  const bestMoveSan = bestLine?.moveSan ?? input.bestMoveUci;
  const playedIsBest = uciMovesEqual(uci, input.bestMoveUci ?? bestLine?.moveUci ?? null);
  const legalMoves = countLegalMoves(fenBefore);
  const beforeMateFor = evalBefore.mate !== null && evalBefore.winner === color;
  const afterMateFor = evalAfter.mate !== null && evalAfter.winner === color;

  const secondMoverCp = secondLine ? (color === 'w' ? secondLine.cpWhite : -secondLine.cpWhite) : null;
  const candidateGap = secondMoverCp === null ? null : Math.max(0, afterMover - secondMoverCp);
  const tags: string[] = [];

  let classification: MoveClass;
  let explanation: string;

  const onlyMove = candidateGap !== null && candidateGap >= 150;

  if (legalMoves <= 1) {
    classification = 'forced';
    tags.push('only_legal_move');
    explanation = `${san} was the only legal move. There was no alternative to compare against.`;
  } else {
    const isMissedWin =
      (beforeMover >= 200 && afterMover < 100 && loss >= 80) ||
      (beforeMateFor && !afterMateFor && afterMover < 250 && drop >= 10);
    const isMissedOpportunity =
      beforeMover >= 80 && beforeMover < 200 && afterMover < 60 && loss >= 55;

    if (isMissedWin) {
      classification = 'missed_win';
      tags.push('missed_win');
      if (beforeMateFor) tags.push('missed_mate');
      explanation = `${san} lets a winning position slip. Before the move ${mover} had ${formatEvalShort(evalForColor(evalBefore, color))}; afterwards the evaluation was ${formatEvalShort(evalForColor(evalAfter, color))}. ${bestMoveSan ?? 'The engine move'} kept the win.`;
    } else if (isMissedOpportunity) {
      classification = 'missed_opportunity';
      tags.push('missed_opportunity');
      explanation = `${san} misses the chance to take a clear advantage. The position offered ${formatEvalShort(evalForColor(evalBefore, color))}, but ${san} leaves only ${formatEvalShort(evalForColor(evalAfter, color))}. ${bestMoveSan ?? 'The engine move'} was the way to press.`;
    } else {
      let sacrifice: { sacrificed: boolean; maxDrop: number } = { sacrificed: false, maxDrop: 0 };
      if (playedIsBest && bestLine) {
        sacrifice = detectSacrifice(fenBefore, bestLine.pvUci, color);
      }
      const soundSacrifice =
        sacrifice.sacrificed &&
        playedIsBest &&
        loss <= 20 &&
        afterMover >= 100 &&
        (beforeMover < 400 || beforeMateFor) &&
        (candidateGap === null || candidateGap >= 80 || afterMover - beforeMover >= 70);

      if (soundSacrifice) {
        classification = 'brilliant';
        tags.push('sacrifice');
        if (onlyMove) tags.push('only_move');
        explanation = `${san} is a sound sacrifice. ${mover} gives up roughly ${sacrifice.maxDrop.toFixed(1)} pawns of material, yet Stockfish still evaluates the position at ${formatEvalShort(evalForColor(evalAfter, color))} for ${mover}${candidateGap !== null && candidateGap >= 80 ? ' and prefers it clearly over every alternative' : ''}.`;
      } else {
        const uniqueOnlyMove =
          playedIsBest &&
          secondMoverCp !== null &&
          candidateGap !== null &&
          candidateGap >= 150 &&
          (beforeMover >= 150 || (beforeMover >= -80 && secondMoverCp <= beforeMover - 150));
        const deliversMate =
          playedIsBest && afterMateFor && !beforeMateFor && (secondMoverCp === null || secondMoverCp < 8000);

        if (playedIsBest && loss <= 20 && (uniqueOnlyMove || deliversMate)) {
          classification = 'great';
          tags.push('only_move');
          explanation = `${san} is the engine’s top choice and clearly the strongest move in the position${secondMoverCp !== null && candidateGap !== null ? ` — the next-best candidate is about ${formatDelta(candidateGap)} centipawns worse` : ''}. It evaluates at ${formatEvalShort(evalForColor(evalAfter, color))} for ${mover}.`;
        } else if (playedIsBest) {
          classification = 'best';
          explanation = `${san} matches Stockfish’s top choice. The position evaluates at ${formatEvalShort(evalForColor(evalAfter, color))} for ${mover}.`;
        } else {
          const beforeNotLosing = beforeMover >= -80;
          const afterLosing = afterMover <= -300;
          const dominantBefore = beforeMover >= 500;
          const dominantAfter = afterMover >= 400;
          const hopelessBefore = beforeMover <= -600;
          const hopelessAfter = afterMover <= -500;
          // When both evaluations are already decisive for the same side, raw
          // centipawn changes do not change who is winning; avoid alarmist labels.
          const lowStakes = (dominantBefore && dominantAfter) || (hopelessBefore && hopelessAfter);
          const blunderByVolume = loss >= 300 && drop >= 12;
          const blunderBySwing = drop >= 25;
          const blunderByCollapse = beforeNotLosing && afterLosing && loss >= 150;
          const isBlunder = !lowStakes && (blunderByVolume || blunderBySwing || blunderByCollapse);
          // Severity always requires a meaningful win-probability swing as well as
          // centipawn loss, so trading +9 for +6 (or −9 for −12) is not a blunder.
          const isMistake = !lowStakes && !isBlunder && ((loss >= 120 && drop >= 6) || drop >= 12);
          const isInaccuracy = !lowStakes && !isBlunder && !isMistake && ((loss >= 50 && drop >= 3) || drop >= 5);

          if (isBlunder) {
            classification = 'blunder';
            tags.push('blunder');
            if (beforeNotLosing && afterLosing) {
              tags.push('missed_draw');
            }
            explanation = `${san} is a blunder. It costs ${formatDelta(loss)} centipawns and ${drop.toFixed(1)} percentage points of expected score, swinging the evaluation from ${formatEvalShort(evalForColor(evalBefore, color))} to ${formatEvalShort(evalForColor(evalAfter, color))} for ${mover}. Stockfish preferred ${bestMoveSan ?? 'another move'}.`;
          } else if (isMistake) {
            classification = 'mistake';
            tags.push('mistake');
            explanation = `${san} is a mistake. ${mover} loses ${formatDelta(loss)} centipawns and ${drop.toFixed(1)}% expected score. ${bestMoveSan ?? 'The engine move'} would have kept ${formatEvalShort(evalForColor(evalBefore, color))} for ${mover}; ${san} leaves ${formatEvalShort(evalForColor(evalAfter, color))}.`;
          } else if (isInaccuracy) {
            classification = 'inaccuracy';
            tags.push('inaccuracy');
            explanation = `${san} is a small but meaningful concession: ${formatDelta(loss)} centipawns and ${drop.toFixed(1)}% expected score. Stockfish preferred ${bestMoveSan ?? 'another move'}, keeping ${formatEvalShort(evalForColor(evalBefore, color))} for ${mover} instead of ${formatEvalShort(evalForColor(evalAfter, color))}.`;
          } else if (loss <= 25) {
            classification = 'excellent';
            explanation = `${san} is nearly as strong as Stockfish’s first choice, ${bestMoveSan ?? 'the engine move'}. It gives up only ${formatDelta(loss)} centipawns and keeps ${formatEvalShort(evalForColor(evalAfter, color))} for ${mover}.`;
          } else {
            classification = 'good';
            if (afterMover <= -500) {
              explanation = `${san} is a reasonable move in a difficult position. ${mover} was already much worse; the evaluation moved from ${formatEvalShort(evalForColor(evalBefore, color))} to ${formatEvalShort(evalForColor(evalAfter, color))}, without changing the likely result.`;
            } else if (dominantBefore && dominantAfter) {
              explanation = `${san} is a good move. ${mover} stays comfortably winning: the evaluation moved from ${formatEvalShort(evalForColor(evalBefore, color))} to ${formatEvalShort(evalForColor(evalAfter, color))}, but the result is not in doubt.`;
            } else {
              explanation = `${san} is a reasonable move. The evaluation stays close to the engine’s line, though Stockfish preferred ${bestMoveSan ?? 'another move'} (${formatDelta(Math.max(0, beforeMover - afterMover))} centipawns better in this position).`;
            }
          }
        }
      }
    }
  }

  // If the played move is both inaccurate-level and clearly the best alternative is far ahead,
  // mention the alternative line in the explanation when we have it.
  if ((classification === 'mistake' || classification === 'blunder') && bestLineHasMateForMover(bestLine, color)) {
    if (!explanation.includes('forced mate')) {
      explanation += ` ${bestMoveSan ?? 'The top line'} led to a forced mate for ${mover}.`;
    }
  }

  const isCritical =
    classification === 'blunder' ||
    classification === 'mistake' ||
    classification === 'missed_win' ||
    classification === 'missed_opportunity' ||
    drop >= 6 ||
    tags.includes('missed_draw');

  return {
    classification,
    tags,
    cpLoss: loss,
    winProbDrop: drop,
    accuracy: moveAccuracy,
    explanation,
    isCritical,
    bestMoveSan,
  };
}

function bestLineHasMateForMover(line: EngineLineView | null, color: 'w' | 'b'): boolean {
  if (!line || line.scoreWhite.mate === null) return false;
  if (line.scoreWhite.winner) return line.scoreWhite.winner === color;
  return color === 'w' ? line.scoreWhite.mate > 0 : line.scoreWhite.mate < 0;
}
