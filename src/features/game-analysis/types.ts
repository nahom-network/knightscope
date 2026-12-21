import type { EngineConfig } from '@/features/engine/config';
import type { EngineInfo, UciLine } from '@/features/engine/types';

export type MoveClass =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder'
  | 'missed_win'
  | 'missed_opportunity'
  | 'forced';

/** A score from White's point of view. `cp` is null when the score is a forced mate. */
export interface WhiteEval {
  cp: number | null;
  mate: number | null;
  /** Set when the score is terminal (mate 0) or otherwise implies a known winner. */
  winner?: 'w' | 'b' | 'draw';
}

export interface PositionAnalysis {
  ply: number;
  fen: string;
  turn: 'w' | 'b';
  depth: number;
  nodes: number;
  nps: number;
  timeMs: number;
  lines: UciLine[];
  bestMoveUci: string | null;
  bestMoveSan: string | null;
  pass: 'quick' | 'deep' | 'live';
  analyzedAt: number;
}

export interface EngineLineView {
  multipv: number;
  moveUci: string;
  moveSan: string;
  /** Evaluation of this candidate from White's perspective. */
  scoreWhite: WhiteEval;
  /** Evaluation mapped to a signed centipawn number (mate scores clamped to ±10000). */
  cpWhite: number;
  pvUci: string[];
  pvSan: string[];
  depth: number;
}

export interface MoveAnalysis {
  ply: number;
  moveNumber: number;
  color: 'w' | 'b';
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  evalBefore: WhiteEval;
  evalAfter: WhiteEval;
  cpBeforeWhite: number;
  cpAfterWhite: number;
  cpBeforeMover: number;
  cpAfterMover: number;
  /** Centipawn loss from the mover's perspective, clamped to 1000 for display. */
  cpLoss: number;
  /** Win-probability drop for the mover, in percentage points. */
  winProbDrop: number;
  /** 0–100 accuracy for this move, using the documented win-probability formula. */
  accuracy: number;
  classification: MoveClass;
  tags: string[];
  bestMoveUci: string | null;
  bestMoveSan: string | null;
  bestLine: EngineLineView | null;
  alternatives: EngineLineView[];
  explanation: string;
  isCritical: boolean;
}

export type MoveClassCounts = Record<MoveClass, number>;

export interface PlayerStats {
  color: 'w' | 'b';
  moves: number;
  accuracy: number;
  averageCentipawnLoss: number;
  counts: MoveClassCounts;
  missedWins: number;
  missedOpportunities: number;
  missedDraws: number;
  brilliantSacrifices: number;
}

export type CriticalMomentKind =
  | 'first_mistake'
  | 'biggest_blunder'
  | 'turning_point'
  | 'missed_win'
  | 'missed_draw'
  | 'missed_opportunity'
  | 'great_defense';

export interface CriticalMoment {
  id: string;
  kind: CriticalMomentKind;
  ply: number;
  moveNumber: number;
  color: 'w' | 'b';
  san: string;
  classification: MoveClass;
  title: string;
  description: string;
  evalBeforeWhite: WhiteEval;
  evalAfterWhite: WhiteEval;
  cpBeforeWhite: number;
  cpAfterWhite: number;
  swingCp: number;
  bestMoveSan: string | null;
}

export interface OpeningInfo {
  eco: string;
  name: string;
  variation?: string;
  moves: string[];
  source: 'headers' | 'local-db' | 'none';
}

export interface AnalysisProgress {
  stage: 'idle' | 'preparing' | 'quick-pass' | 'deep-pass' | 'classifying' | 'complete' | 'cancelled' | 'error';
  current: number;
  total: number;
  percent: number;
  label: string;
  detail?: string;
}

export interface AnalysisRecord {
  gameId: string;
  version: 1;
  config: EngineConfig;
  engine: EngineInfo | null;
  status: 'running' | 'complete' | 'cancelled' | 'error';
  error?: string;
  createdAt: number;
  updatedAt?: number;
  completedAt?: number;
  durationMs?: number;
  positions: Record<number, PositionAnalysis>;
  moves: MoveAnalysis[];
  stats: { white: PlayerStats; black: PlayerStats };
  opening: OpeningInfo;
  criticalMoments: CriticalMoment[];
  progress: AnalysisProgress;
  analysisMethod: {
    accuracy: string;
    classification: string;
  };
}

export const ANALYSIS_VERSION = 1 as const;

export const ACCURACY_METHOD_NOTE =
  'KnightScope Accuracy is a win-probability estimate adapted from the open-source Lichess accuracy formula: expected score = 50 + 50·tanh(0.00184104·cp); each move is scored as 103.1668·e^(−0.04354·win-probability drop) − 3.1669, clamped to 0–100. It is not Chess.com’s proprietary accuracy metric.';

export const CLASSIFICATION_METHOD_NOTE =
  'Classifications weigh centipawn loss against the win-probability swing, whether a win or draw was thrown away, the number of legal moves, MultiPV alternatives and material sacrifices. Thresholds are heuristic guidance, not objective truth.';
