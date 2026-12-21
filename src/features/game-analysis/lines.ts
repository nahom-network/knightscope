import { Chess } from 'chess.js';
import { parseUciMove } from '@/features/engine/types';
import { moveToUci } from '@/lib/chess/moves';
import { buildLineViews, whiteEvalFromUci } from './evaluation';
import type { EngineLineView, PositionAnalysis, WhiteEval } from './types';

export interface ConvertedPvMove {
  uci: string;
  san: string;
  pvSan: string[];
  fenAfter: string;
}

/** Convert a UCI PV to legal SAN moves from `fen`. Illegal tails are dropped. */
export function convertPvForFen(fen: string): (pv: string[]) => ConvertedPvMove[] {
  return (pv: string[]) => {
    const result: ConvertedPvMove[] = [];
    try {
      const chess = new Chess(fen);
      for (const raw of pv) {
        const parsed = parseUciMove(raw);
        if (!parsed) break;
        let move;
        try {
          move = chess.move(parsed);
        } catch {
          break;
        }
        if (!move) break;
        result.push({
          uci: moveToUci(move),
          san: move.san,
          pvSan: [move.san],
          fenAfter: chess.fen(),
        });
      }
    } catch {
      // Invalid position or move — return whatever was converted so far.
    }
    return result;
  };
}

/** UI-ready candidate lines for an analyzed position. */
export function lineViewsForPosition(position: PositionAnalysis): EngineLineView[] {
  return buildLineViews(position.lines, position.turn, convertPvForFen(position.fen));
}

/** Best-line White-POV evaluation. Throws if the position has no engine score. */
export function bestWhiteEval(position: PositionAnalysis): WhiteEval {
  const best = position.lines[0];
  if (!best) {
    throw new Error(`Stockfish returned no evaluation for position ${position.ply}.`);
  }
  return whiteEvalFromUci(best.scoreCp, best.mate, position.turn);
}

/** Best-line evaluation for a candidate list before a move. */
export function lineViewsToBestEval(lines: EngineLineView[]): WhiteEval | null {
  return lines[0]?.scoreWhite ?? null;
}
