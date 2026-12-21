import { Chess, validateFen, type Square } from 'chess.js';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export interface FenValidation {
  valid: boolean;
  fen?: string;
  error?: string;
}

/**
 * Strict FEN validation. Beyond chess.js syntax checks this rejects illegal
 * game states: a non-side-to-move king in check, broken castling rights,
 * pawns on the first or last rank, adjacent kings and bad counters.
 */
export function validateFenStrict(input: string): FenValidation {
  const raw = input.trim().replace(/\s+/g, ' ');
  if (!raw) return { valid: false, error: 'Enter a FEN string to analyze.' };

  const fields = raw.split(' ');
  if (fields.length !== 4 && fields.length !== 6) {
    return {
      valid: false,
      error: 'A FEN needs 6 fields: board, side to move, castling, en passant, halfmove clock and fullmove number.',
    };
  }
  const normalizedFields = fields.length === 4 ? [...fields, '0', '1'] : fields;
  const [, turn, castling, , halfmove, fullmove] = normalizedFields as [string, string, string, string, string, string];
  if (turn !== 'w' && turn !== 'b') {
    return { valid: false, error: 'Side to move must be "w" or "b".' };
  }
  if (!/^\d+$/.test(halfmove) || !/^\d+$/.test(fullmove) || Number(fullmove) < 1) {
    return { valid: false, error: 'Halfmove clock and fullmove number must be non-negative whole numbers (fullmove ≥ 1).' };
  }
  if (!/^(-|[KQkq]{1,4})$/.test(castling)) {
    return { valid: false, error: 'Castling rights must be "-" or a combination of K, Q, k and q.' };
  }
  if (new Set(castling.replace('-', '').split('')).size !== castling.replace('-', '').length) {
    return { valid: false, error: 'Castling rights contain duplicate letters.' };
  }

  const fen = normalizedFields.join(' ');
  const syntax = validateFen(fen);
  if (!syntax.ok) {
    return { valid: false, error: (syntax.error ?? 'Invalid FEN.').replace(/^Invalid FEN:\s*/i, 'Invalid FEN: ') };
  }

  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch (error) {
    return { valid: false, error: error instanceof Error ? error.message : 'Invalid FEN.' };
  }

  const board = chess.board();
  const findKing = (color: 'w' | 'b') => {
    for (let row = 0; row < 8; row += 1) {
      for (let col = 0; col < 8; col += 1) {
        const piece = board[row]?.[col];
        if (piece && piece.type === 'k' && piece.color === color) return { row, col };
      }
    }
    return null;
  };

  const whiteKing = findKing('w');
  const blackKing = findKing('b');
  if (!whiteKing || !blackKing) return { valid: false, error: 'Both kings must be on the board.' };

  if (Math.abs(whiteKing.row - blackKing.row) <= 1 && Math.abs(whiteKing.col - blackKing.col) <= 1) {
    return { valid: false, error: 'Illegal position: the kings are adjacent.' };
  }

  // Castling rights require the king and corresponding rook on their home squares.
  const pieceAt = (row: number, col: number) => board[row]?.[col] ?? null;
  const rights: Array<[string, boolean, 'w' | 'b', number, number]> = [
    ['K', castling.includes('K'), 'w', 7, 7],
    ['Q', castling.includes('Q'), 'w', 7, 0],
    ['k', castling.includes('k'), 'b', 0, 7],
    ['q', castling.includes('q'), 'b', 0, 0],
  ];
  for (const [right, enabled, color, row, col] of rights) {
    if (!enabled) continue;
    const kingHome = color === 'w' ? pieceAt(7, 4) : pieceAt(0, 4);
    const rookHome = pieceAt(row, col);
    if (kingHome?.type !== 'k' || kingHome.color !== color || rookHome?.type !== 'r' || rookHome.color !== color) {
      return { valid: false, error: `Illegal castling right "${right}": the king and rook are not on their home squares.` };
    }
  }

  // Pawns cannot exist on the first or eighth rank in a legal position.
  for (let col = 0; col < 8; col += 1) {
    if (board[0]?.[col]?.type === 'p' || board[7]?.[col]?.type === 'p') {
      return { valid: false, error: 'Illegal position: a pawn is on the first or eighth rank.' };
    }
  }

  // The side that just moved may not have left its own king in check.
  const opponent = turn === 'w' ? 'b' : 'w';
  const opponentKingSquare = opponent === 'w' ? squareOf(whiteKing) : squareOf(blackKing);
  if (chess.isAttacked(opponentKingSquare, turn)) {
    return {
      valid: false,
      error: `Illegal position: ${opponent === 'w' ? 'White' : 'Black'} is in check but it is ${turn === 'w' ? 'White' : 'Black'}'s turn.`,
    };
  }

  return { valid: true, fen };
}

function squareOf(pos: { row: number; col: number }): Square {
  const file = String.fromCharCode(97 + pos.col);
  const rank = 8 - pos.row;
  return `${file}${rank}` as Square;
}

/** Return the board FEN of a position after legal moves. Returns null if a move is illegal. */
export function applySanMoves(initialFen: string, moves: string[]): string | null {
  try {
    const chess = new Chess(initialFen);
    for (const san of moves) {
      const move = chess.move(san);
      if (!move) return null;
    }
    return chess.fen();
  } catch {
    return null;
  }
}

export function materialValue(fen: string): { w: number; b: number } {
  const values: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  let w = 0;
  let b = 0;
  try {
    const chess = new Chess(fen);
    for (const row of chess.board()) {
      for (const piece of row) {
        if (!piece) continue;
        if (piece.color === 'w') w += values[piece.type] ?? 0;
        else b += values[piece.type] ?? 0;
      }
    }
  } catch {
    // Invalid FEN — treat as no material information.
  }
  return { w, b };
}
