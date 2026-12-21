export type EngineState = 'idle' | 'loading' | 'ready' | 'searching' | 'error' | 'terminated';

export interface DownloadProgress {
  percent: number;
  loaded: number;
  total: number;
  speedText?: string;
  etaText?: string;
}

export interface EngineInfo {
  name: string;
  author: string;
  backend: 'single' | 'multi';
  threads: number;
  fallbackFromMultithread: boolean;
}

/** One UCI principal variation. Scores are from the side-to-move's perspective. */
export interface UciLine {
  multipv: number;
  depth: number;
  seldepth: number | null;
  scoreCp: number | null;
  mate: number | null;
  bound: 'lower' | 'upper' | null;
  nodes: number | null;
  nps: number | null;
  timeMs: number | null;
  pv: string[];
}

/** An engine result for a position. Never synthesized: every field comes from UCI output. */
export interface EngineEvaluation {
  fen: string;
  turn: 'w' | 'b';
  lines: UciLine[];
  bestMove: string | null;
  depth: number;
  nodes: number;
  nps: number;
  timeMs: number;
  completed: boolean;
  backend: 'single' | 'multi';
}

export interface EngineSearchProgress {
  fen: string;
  lines: UciLine[];
  depth: number;
  nodes: number;
  nps: number;
  timeMs: number;
}

export interface EvaluateOptions {
  /** Maximum search depth. */
  depth: number;
  /** Optional clock limit in milliseconds; the engine uses whichever limit is reached first. */
  movetimeMs?: number;
  /** Number of principal variations (1–5). */
  multipv?: number;
  /** UCI Skill Level override (0–20). */
  skill?: number;
  signal?: AbortSignal;
  onProgress?: (progress: EngineSearchProgress) => void;
}

export class EngineAbortError extends Error {
  constructor(message = 'Engine request was cancelled') {
    super(message);
    this.name = 'EngineAbortError';
  }
}

export class EngineError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EngineError';
  }
}

export function parseUciMove(move: string): { from: string; to: string; promotion?: string } | null {
  const clean = move.trim().toLowerCase();
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(clean)) return null;
  const promotion = clean.length === 5 ? clean[4] : undefined;
  return { from: clean.slice(0, 2), to: clean.slice(2, 4), ...(promotion ? { promotion } : {}) };
}

export function uciMovesEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}
