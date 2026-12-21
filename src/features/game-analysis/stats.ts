import { MOVE_CLASS_ORDER } from './classify';
import type { MoveAnalysis, MoveClass, MoveClassCounts, PlayerStats } from './types';

export function emptyClassCounts(): MoveClassCounts {
  return Object.fromEntries(MOVE_CLASS_ORDER.map((id) => [id, 0])) as MoveClassCounts;
}

export function computePlayerStats(moves: MoveAnalysis[], color: 'w' | 'b'): PlayerStats {
  const ownMoves = moves.filter((move) => move.color === color);
  const counts = emptyClassCounts();
  let accuracySum = 0;
  let cpLossSum = 0;
  let missedWins = 0;
  let missedOpportunities = 0;
  let missedDraws = 0;
  let brilliantSacrifices = 0;

  for (const move of ownMoves) {
    counts[move.classification as MoveClass] += 1;
    accuracySum += move.accuracy;
    cpLossSum += Math.min(move.cpLoss, 1000);
    if (move.classification === 'missed_win' || move.tags.includes('missed_win')) missedWins += 1;
    if (move.classification === 'missed_opportunity') missedOpportunities += 1;
    if (move.tags.includes('missed_draw')) missedDraws += 1;
    if (move.classification === 'brilliant') brilliantSacrifices += 1;
  }

  const moveCount = ownMoves.length;
  return {
    color,
    moves: moveCount,
    accuracy: moveCount > 0 ? accuracySum / moveCount : 0,
    averageCentipawnLoss: moveCount > 0 ? cpLossSum / moveCount : 0,
    counts,
    missedWins,
    missedOpportunities,
    missedDraws,
    brilliantSacrifices,
  };
}
