import { Chess } from 'chess.js';
import { parseUciMove } from '@/features/engine/types';

export interface MoveContext {
  san: string;
  uci: string;
  from: string;
  to: string;
  promotion?: string;
  fenBefore: string;
  fenAfter: string;
  color: 'w' | 'b';
  piece: string;
  captured?: string;
}

export function moveToUci(move: { from: string; to: string; promotion?: string }): string {
  return `${move.from}${move.to}${move.promotion ?? ''}`.toLowerCase();
}

/** Convert a UCI move to SAN in the given position. Returns null when the move is illegal. */
export function uciToSan(fen: string, uci: string): string | null {
  const parsed = parseUciMove(uci);
  if (!parsed) return null;
  try {
    const chess = new Chess(fen);
    const move = chess.move(parsed);
    return move ? move.san : null;
  } catch {
    return null;
  }
}

/** Convert a UCI principal variation to SAN, stopping at the first illegal move. */
export function pvToSan(fen: string, pvUci: string[]): string[] {
  try {
    const chess = new Chess(fen);
    const result: string[] = [];
    for (const uci of pvUci) {
      const parsed = parseUciMove(uci);
      if (!parsed) break;
      const move = chess.move(parsed);
      if (!move) break;
      result.push(move.san);
    }
    return result;
  } catch {
    return [];
  }
}

/** Apply a UCI move to a FEN, returning the new FEN or null when illegal. */
export function applyUciMove(fen: string, uci: string): string | null {
  const parsed = parseUciMove(uci);
  if (!parsed) return null;
  try {
    const chess = new Chess(fen);
    const move = chess.move(parsed);
    return move ? chess.fen() : null;
  } catch {
    return null;
  }
}

/** Extract UCI moves from a line of SAN moves. Stops quietly at the first illegal move. */
export function sanLineToUci(fen: string, sanMoves: string[]): string[] {
  const uci: string[] = [];
  try {
    const chess = new Chess(fen);
    for (const san of sanMoves) {
      const move = chess.move(san);
      if (!move) break;
      uci.push(moveToUci(move));
    }
  } catch {
    // Return whatever was legally parsed.
  }
  return uci;
}

/** Format a fullmove for a ply index (0-based). Ply 0 is before any move. */
export function moveNumberForPly(ply: number): { moveNumber: number; color: 'w' | 'b' } {
  const safe = Math.max(1, ply);
  return { moveNumber: Math.floor((safe - 1) / 2) + 1, color: safe % 2 === 1 ? 'w' : 'b' };
}

/** Normalize a FEN for cache keys: keep the first four fields (placement, turn, castling, ep). */
export function positionKey(fen: string): string {
  return fen.trim().split(/\s+/).slice(0, 4).join(' ');
}
