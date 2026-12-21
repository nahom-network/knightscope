import { evalForColor, evalToCp, formatEvalShort } from './evaluation';
import type { CriticalMoment, CriticalMomentKind, MoveAnalysis } from './types';

function sideName(color: 'w' | 'b'): string {
  return color === 'w' ? 'White' : 'Black';
}

function moverCp(move: MoveAnalysis, useAfter: boolean): number {
  const evalWhite = useAfter ? move.evalAfter : move.evalBefore;
  return evalToCp(evalForColor(evalWhite, move.color));
}

function buildMoment(move: MoveAnalysis, kind: CriticalMomentKind): CriticalMoment {
  const side = sideName(move.color);
  const before = formatEvalShort(move.evalBefore);
  const after = formatEvalShort(move.evalAfter);
  const swingCp = Math.round(Math.abs(move.cpAfterWhite - move.cpBeforeWhite));
  let title: string;
  let description: string;

  switch (kind) {
    case 'first_mistake':
      title = `First turning point — ${move.moveNumber}${move.color === 'w' ? '.' : '...'} ${move.san}`;
      description = `${side}’s first significant slip. The evaluation moved from ${before} to ${after}; Stockfish preferred ${move.bestMoveSan ?? 'another move'}.`;
      break;
    case 'biggest_blunder':
      title = `Biggest swing — ${move.moveNumber}${move.color === 'w' ? '.' : '...'} ${move.san}`;
      description = `${move.san} cost ${side} ${Math.round(move.cpLoss)} centipawns and ${move.winProbDrop.toFixed(1)} percentage points of expected score. ${move.bestMoveSan ? `${move.bestMoveSan} was the engine’s choice.` : ''}`;
      break;
    case 'turning_point':
      title = `Momentum shift — ${move.moveNumber}${move.color === 'w' ? '.' : '...'} ${move.san}`;
      description = `${side} changed the direction of the game here. The evaluation swung from ${before} to ${after}.`;
      break;
    case 'missed_win':
      title = `Missed win — ${move.moveNumber}${move.color === 'w' ? '.' : '...'} ${move.san}`;
      description = `${side} had ${before} before this move, but ${move.san} left only ${after}. ${move.bestMoveSan ?? 'The engine move'} kept a winning advantage.`;
      break;
    case 'missed_draw':
      title = `Missed draw — ${move.moveNumber}${move.color === 'w' ? '.' : '...'} ${move.san}`;
      description = `${side} had drawing resources (${before}) but ${move.san} allowed the game to slip to ${after}.`;
      break;
    case 'missed_opportunity':
      title = `Missed opportunity — ${move.moveNumber}${move.color === 'w' ? '.' : '...'} ${move.san}`;
      description = `${side} could have pressed for a clear advantage (${before}), but ${move.san} left the evaluation at ${after}. ${move.bestMoveSan ? `${move.bestMoveSan} was the stronger continuation.` : ''}`;
      break;
    case 'great_defense':
    default:
      title = `Strong defense — ${move.moveNumber}${move.color === 'w' ? '.' : '...'} ${move.san}`;
      description = `${side} found ${move.san} under pressure and held the position together. Stockfish rates it ${move.classification === 'brilliant' ? 'a sound sacrifice' : move.classification === 'great' ? 'clearly the best move' : 'the top choice'}.`;
      break;
  }

  return {
    id: `${kind}-${move.ply}`,
    kind,
    ply: move.ply,
    moveNumber: move.moveNumber,
    color: move.color,
    san: move.san,
    classification: move.classification,
    title,
    description,
    evalBeforeWhite: move.evalBefore,
    evalAfterWhite: move.evalAfter,
    cpBeforeWhite: move.cpBeforeWhite,
    cpAfterWhite: move.cpAfterWhite,
    swingCp,
    bestMoveSan: move.bestMoveSan,
  };
}

/**
 * Extract the most instructive moments from a reviewed game. Each ply appears
 * at most once so the review highlights distinct positions.
 */
export function extractCriticalMoments(moves: MoveAnalysis[]): CriticalMoment[] {
  if (moves.length === 0) return [];
  const usedPlies = new Set<number>();
  const moments: CriticalMoment[] = [];

  const add = (move: MoveAnalysis | undefined, kind: CriticalMomentKind) => {
    if (!move || usedPlies.has(move.ply)) return false;
    if (moments.length >= 6) return false;
    usedPlies.add(move.ply);
    moments.push(buildMoment(move, kind));
    return true;
  };

  const important = moves.filter(
    (move) =>
      move.classification === 'blunder' ||
      move.classification === 'mistake' ||
      move.classification === 'missed_win' ||
      move.classification === 'missed_opportunity' ||
      move.winProbDrop >= 8,
  );

  // 1. Missed win
  add(moves.find((move) => move.classification === 'missed_win'), 'missed_win');

  // 2. Biggest blunder / largest centipawn loss among serious errors
  const severity = [...important].sort((a, b) => b.cpLoss - a.cpLoss);
  add(severity[0], 'biggest_blunder');

  // 3. First serious mistake
  add(important[0], 'first_mistake');

  // 4. Missed tactical/positional opportunity
  add(moves.find((move) => move.classification === 'missed_opportunity'), 'missed_opportunity');

  // 5. Missed draw (a drawish position thrown into a losing one)
  add(
    moves.find((move) => move.tags.includes('missed_draw')),
    'missed_draw',
  );

  // 6. Best defensive resource
  const defenseCandidates = moves
    .filter((move) => {
      const before = moverCp(move, false);
      return before <= -40 && move.cpLoss <= 10 && (move.classification === 'best' || move.classification === 'great' || move.classification === 'brilliant');
    })
    .sort((a, b) => moverCp(a, false) - moverCp(b, false));
  add(defenseCandidates[0], 'great_defense');

  // 7. Biggest momentum shift overall (win-probability swing)
  const biggestShift = [...moves].sort((a, b) => b.winProbDrop - a.winProbDrop)[0];
  add(biggestShift, 'turning_point');

  return moments;
}
