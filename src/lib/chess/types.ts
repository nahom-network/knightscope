import type { ChesscomMeta } from './chesscom-meta';

export type GameSource = 'chesscom' | 'pgn' | 'paste' | 'fen' | 'sample';

export type GameResult = '1-0' | '0-1' | '1/2-1/2' | '*';

/**
 * A game as persisted in IndexedDB. Move bodies are derived on demand from
 * `initialFen` + `moves` so the stored record stays compact and portable.
 */
export interface GameRecord {
  id: string;
  source: GameSource;
  headers: Record<string, string>;
  /** Exportable PGN. For imported games this preserves comments and variations. */
  pgn: string;
  initialFen: string;
  moves: string[];
  result: GameResult;
  white: string;
  black: string;
  whiteElo?: number;
  blackElo?: number;
  timeControl?: string;
  timeClass?: string;
  eco?: string;
  opening?: string;
  event?: string;
  site?: string;
  date?: string;
  sourceUrl?: string;
  playedAt?: number;
  createdAt: number;
  updatedAt: number;
  chesscom?: ChesscomMeta;
}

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
  /** UCI moves from the initial position up to and including this move. */
  uciPath: string[];
}

export interface GameTree {
  initialFen: string;
  moves: MoveContext[];
  /** fens[0] is the initial position, fens[i] is after move i. Length = moves.length + 1. */
  fens: string[];
}

export interface GameDisplayInfo {
  title: string;
  white: string;
  black: string;
  whiteElo?: number;
  blackElo?: number;
  result: GameResult;
  resultLabel: string;
  dateLabel: string;
  timeControlLabel: string;
  event: string;
  site: string;
  eco?: string;
  opening?: string;
  moveCount: number;
}
