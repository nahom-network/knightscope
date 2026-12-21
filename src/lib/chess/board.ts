import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';

export interface PieceInfo {
  color: Color;
  type: PieceSymbol;
}

export type BoardGrid = Array<Array<PieceInfo | null>>;
export type Orientation = 'white' | 'black';

/**
 * Default view for a game: when we know which side the analyzed Chess.com
 * player had, put that player at the bottom. Manual flips stay untouched.
 */
export function defaultBoardOrientation(game: { chesscom?: { playerColor?: 'white' | 'black' } } | null | undefined): Orientation {
  return game?.chesscom?.playerColor === 'black' ? 'black' : 'white';
}

export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
export const BOARD_SQUARES: string[] = [];
for (let row = 0; row < 8; row += 1) {
  for (let col = 0; col < 8; col += 1) {
    BOARD_SQUARES.push(`${FILES[col]}${8 - row}`);
  }
}

export function isSquare(value: string): value is Square {
  return /^[a-h][1-8]$/.test(value);
}

export function isLightSquare(square: string): boolean {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  return (file + rank) % 2 === 1;
}

export function parseFenBoard(fen: string): BoardGrid {
  const grid: BoardGrid = Array.from({ length: 8 }, () => Array<PieceInfo | null>(8).fill(null));
  const placement = (fen.trim().split(/\s+/)[0] ?? '').split('/');
  for (let row = 0; row < 8; row += 1) {
    let col = 0;
    for (const ch of placement[row] ?? '') {
      if (/\d/.test(ch)) {
        col += Number(ch);
      } else {
        const lower = ch.toLowerCase();
        if (col < 8 && /[pnbrqk]/.test(lower)) {
          grid[row]![col] = {
            color: ch === lower ? 'b' : 'w',
            type: lower as PieceSymbol,
          };
        }
        col += 1;
      }
    }
  }
  return grid;
}

export function boardToPlacement(grid: BoardGrid): string {
  return grid
    .map((row) => {
      let out = '';
      let empty = 0;
      for (const piece of row) {
        if (!piece) {
          empty += 1;
        } else {
          if (empty > 0) {
            out += String(empty);
            empty = 0;
          }
          out += piece.color === 'w' ? piece.type.toUpperCase() : piece.type;
        }
      }
      if (empty > 0) out += String(empty);
      return out || '8';
    })
    .join('/');
}

/** Return the display coordinates (row 0 = top, col 0 = left) for a square. */
export function squareToDisplay(square: string, orientation: Orientation): { row: number; col: number } {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  if (orientation === 'white') return { row: 7 - rank, col: file };
  return { row: rank, col: 7 - file };
}

export function displayToSquare(row: number, col: number, orientation: Orientation): string {
  if (orientation === 'white') return `${FILES[col]}${8 - row}`;
  return `${FILES[7 - col]}${row + 1}`;
}

export function pieceAt(fen: string, square: string): PieceInfo | null {
  const { row, col } = squareToDisplay(square, 'white');
  return parseFenBoard(fen)[row]?.[col] ?? null;
}

export interface LegalMoveOption {
  from: string;
  to: string;
  promotion?: string;
  san: string;
  captured?: string;
}

/** Legal moves from one square, validated by chess.js. */
export function legalMovesFrom(fen: string, square: string): LegalMoveOption[] {
  if (!isSquare(square)) return [];
  try {
    const chess = new Chess(fen);
    const moves = chess.moves({ square, verbose: true });
    return moves.map((move) => ({
      from: move.from,
      to: move.to,
      ...(move.promotion ? { promotion: move.promotion } : {}),
      san: move.san,
      ...(move.captured ? { captured: move.captured } : {}),
    }));
  } catch {
    return [];
  }
}

export function gameStatusFromFen(fen: string): {
  inCheck: boolean;
  checkSquare: string | null;
  isCheckmate: boolean;
  isStalemate: boolean;
  isDraw: boolean;
  isGameOver: boolean;
  turn: 'w' | 'b';
} {
  try {
    const chess = new Chess(fen);
    const turn = chess.turn();
    const inCheck = chess.inCheck();
    let checkSquare: string | null = null;
    if (inCheck) {
      const board = parseFenBoard(fen);
      outer: for (let row = 0; row < 8; row += 1) {
        for (let col = 0; col < 8; col += 1) {
          const piece = board[row]?.[col];
          if (piece?.type === 'k' && piece.color === turn) {
            checkSquare = `${FILES[col]}${8 - row}`;
            break outer;
          }
        }
      }
    }
    return {
      inCheck,
      checkSquare,
      isCheckmate: chess.isCheckmate(),
      isStalemate: chess.isStalemate(),
      isDraw: chess.isDraw(),
      isGameOver: chess.isGameOver(),
      turn,
    };
  } catch {
    return { inCheck: false, checkSquare: null, isCheckmate: false, isStalemate: false, isDraw: false, isGameOver: false, turn: 'w' };
  }
}

export function pieceName(piece: PieceInfo): string {
  const names: Record<PieceSymbol, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
  return `${piece.color === 'w' ? 'White' : 'Black'} ${names[piece.type]}`;
}

export function pieceImageSrc(piece: PieceInfo): string {
  return `/pieces/${piece.color}${piece.type.toUpperCase()}.svg`;
}

export interface AnnotationArrow {
  from: string;
  to: string;
  color?: string;
}

export interface SquareHighlight {
  square: string;
  color: string;
}
