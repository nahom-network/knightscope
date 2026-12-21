import { uciToSan } from '@/lib/chess/moves';
import { treeFromRecord } from '@/lib/chess/game';
import type { GameRecord, GameTree } from '@/lib/chess/types';
import type { EngineClient } from '@/features/engine/engine-client';
import type { EngineConfig } from '@/features/engine/config';
import type { EngineEvaluation, EngineInfo } from '@/features/engine/types';
import { detectOpening } from '@/features/openings/detect';
import { classifyMove } from './classify';
import { extractCriticalMoments } from './critical';
import {
  ANALYSIS_VERSION,
  ACCURACY_METHOD_NOTE,
  CLASSIFICATION_METHOD_NOTE,
  type AnalysisProgress,
  type AnalysisRecord,
  type MoveAnalysis,
  type PositionAnalysis,
} from './types';
import { bestWhiteEval, lineViewsForPosition } from './lines';
import { computePlayerStats } from './stats';
import { evalToCp, winProbabilityDrop } from './evaluation';

export interface RunGameAnalysisOptions {
  game: GameRecord;
  config: EngineConfig;
  engine: EngineClient;
  signal?: AbortSignal;
  /** Previously saved positions to reuse (resume). Must belong to the same game and config. */
  seedPositions?: Record<number, PositionAnalysis>;
  onProgress?: (progress: AnalysisProgress) => void;
  onCheckpoint?: (record: AnalysisRecord) => void;
}

const QUICK_START = 2;
const QUICK_END = 62;
const DEEP_END = 92;
const CLASSIFY_END = 99;

/** Fields that determine whether a partial analysis can be resumed safely. */
export function analysisSignature(config: EngineConfig): string {
  return [
    config.quickDepth,
    config.quickMovetimeMs,
    config.deepDepth,
    config.deepMovetimeMs,
    config.deepMoves,
    config.multipv,
    config.skill,
  ].join('|');
}

export function canResumeAnalysis(record: AnalysisRecord | undefined | null, config: EngineConfig): boolean {
  if (!record || record.status === 'complete') return false;
  return analysisSignature(record.config) === analysisSignature(config) && Object.keys(record.positions ?? {}).length > 0;
}

function sideToMoveOf(fen: string): 'w' | 'b' {
  return fen.split(/\s+/)[1] === 'b' ? 'b' : 'w';
}

function toPositionAnalysis(ply: number, fen: string, evaluation: EngineEvaluation, pass: 'quick' | 'deep'): PositionAnalysis {
  const lines = [...evaluation.lines].sort((a, b) => a.multipv - b.multipv);
  if (lines.length === 0) {
    throw new Error(`Stockfish returned no evaluation for the position at ply ${ply}.`);
  }
  const bestMoveUci = evaluation.bestMove && evaluation.bestMove !== '0000' ? evaluation.bestMove.toLowerCase() : null;
  return {
    ply,
    fen,
    turn: sideToMoveOf(fen),
    depth: evaluation.depth,
    nodes: evaluation.nodes,
    nps: evaluation.nps,
    timeMs: evaluation.timeMs,
    lines,
    bestMoveUci,
    bestMoveSan: bestMoveUci ? uciToSan(fen, bestMoveUci) : null,
    pass,
    analyzedAt: Date.now(),
  };
}

function emptyRecord(
  game: GameRecord,
  config: EngineConfig,
  engine: EngineInfo | null,
  opening: AnalysisRecord['opening'],
  positions: Record<number, PositionAnalysis>,
  progress: AnalysisProgress,
  status: AnalysisRecord['status'],
  createdAt: number,
  error?: string,
): AnalysisRecord {
  return {
    gameId: game.id,
    version: ANALYSIS_VERSION,
    config,
    engine,
    status,
    ...(error ? { error } : {}),
    createdAt,
    positions: { ...positions },
    moves: [],
    stats: {
      white: computePlayerStats([], 'w'),
      black: computePlayerStats([], 'b'),
    },
    opening,
    criticalMoments: [],
    progress,
    analysisMethod: {
      accuracy: ACCURACY_METHOD_NOTE,
      classification: CLASSIFICATION_METHOD_NOTE,
    },
  };
}

function buildMoveAnalysis(tree: GameTree, positions: Record<number, PositionAnalysis>, moveIndex: number): MoveAnalysis {
  const move = tree.moves[moveIndex];
  if (!move) throw new Error(`Missing move at index ${moveIndex}`);
  const ply = moveIndex + 1;
  const before = positions[moveIndex];
  const after = positions[ply];
  if (!before || !after) throw new Error(`Missing evaluated position for move ${ply}.`);
  const evalBefore = bestWhiteEval(before);
  const evalAfter = bestWhiteEval(after);
  const linesBefore = lineViewsForPosition(before);
  const outcome = classifyMove({
    ply,
    color: move.color,
    san: move.san,
    uci: move.uci,
    fenBefore: move.fenBefore,
    fenAfter: move.fenAfter,
    evalBefore,
    evalAfter,
    linesBefore,
    bestMoveUci: before.bestMoveUci,
  });

  const fullmoveField = Number(move.fenBefore.split(/\s+/)[5]);
  return {
    ply,
    moveNumber: Number.isFinite(fullmoveField) && fullmoveField > 0 ? fullmoveField : Math.floor(moveIndex / 2) + 1,
    color: move.color,
    san: move.san,
    uci: move.uci,
    fenBefore: move.fenBefore,
    fenAfter: move.fenAfter,
    evalBefore,
    evalAfter,
    cpBeforeWhite: evalToCp(evalBefore),
    cpAfterWhite: evalToCp(evalAfter),
    cpBeforeMover: move.color === 'w' ? evalToCp(evalBefore) : -evalToCp(evalBefore),
    cpAfterMover: move.color === 'w' ? evalToCp(evalAfter) : -evalToCp(evalAfter),
    cpLoss: outcome.cpLoss,
    winProbDrop: outcome.winProbDrop,
    accuracy: outcome.accuracy,
    classification: outcome.classification,
    tags: outcome.tags,
    bestMoveUci: before.bestMoveUci,
    bestMoveSan: outcome.bestMoveSan,
    bestLine: linesBefore[0] ?? null,
    alternatives: linesBefore.slice(1),
    explanation: outcome.explanation,
    isCritical: outcome.isCritical,
  };
}

function isUsableSeed(seed: PositionAnalysis | undefined, fen: string, requiredPass?: 'deep'): seed is PositionAnalysis {
  if (!seed || seed.fen !== fen || seed.lines.length === 0) return false;
  if (requiredPass === 'deep') return seed.pass === 'deep';
  return true;
}

/**
 * Progressive, engine-driven game review:
 *   1. quick pass over every position (cache-friendly scratch scan)
 *   2. rank the most consequential moves from the quick pass
 *   3. deep MultiPV pass over the key positions around those moves
 *   4. classify every move, build stats, critical moments and the opening report
 *
 * Every evaluation comes from `engine.evaluate()`. If a search yields no score
 * the run fails loudly rather than inventing a number.
 */
export async function runGameAnalysis(options: RunGameAnalysisOptions): Promise<AnalysisRecord> {
  const { game, config, engine, signal, seedPositions, onProgress, onCheckpoint } = options;
  const tree = treeFromRecord(game);
  if (tree.moves.length === 0) throw new Error('There are no moves to analyze. Use the Analysis Board to explore this position.');
  if (tree.moves.length !== game.moves.length) throw new Error('The stored move list could not be replayed. Re-import the PGN.');

  const n = tree.moves.length;
  const createdAt = Date.now();
  const startedAt = performance.now();
  const opening = detectOpening({
    uciMoves: tree.moves.map((move) => move.uci),
    sanMoves: tree.moves.map((move) => move.san),
    headerEco: game.eco ?? game.headers.ECO,
    headerOpening: game.opening ?? game.headers.Opening,
  });
  const positions: Record<number, PositionAnalysis> = {};
  for (let ply = 0; ply <= n; ply += 1) {
    const seed = seedPositions?.[ply];
    const fen = tree.fens[ply];
    if (fen && isUsableSeed(seed, fen)) positions[ply] = seed;
  }

  let progress: AnalysisProgress = {
    stage: 'preparing',
    current: 0,
    total: n + 1,
    percent: 1,
    label: 'Warming up Stockfish',
    detail: 'Loading the WebAssembly engine and neural network…',
  };
  const emit = (next: AnalysisProgress, status: AnalysisRecord['status'] = 'running', engineInfo: EngineInfo | null = null) => {
    progress = next;
    onProgress?.(progress);
    onCheckpoint?.(emptyRecord(game, config, engineInfo, opening, positions, progress, status, createdAt));
  };

  emit(progress);
  let engineInfo: EngineInfo;
  try {
    engineInfo = await engine.init();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Stockfish failed to start.';
    emit({ ...progress, stage: 'error', label: 'Engine failed to start', detail: message }, 'error', null);
    throw error;
  }
  emit(
    {
      stage: 'preparing',
      current: 0,
      total: n + 1,
      percent: 1.5,
      label: 'Engine ready',
      detail: `${engineInfo.name} · ${engineInfo.backend === 'multi' ? `${engineInfo.threads} threads` : 'single-threaded'} · analyzing ${n} moves`,
    },
    'running',
    engineInfo,
  );

  // ── Stage 1: quick pass over every position ────────────────────────────────
  const totalPositions = n + 1;
  for (let ply = 0; ply <= n; ply += 1) {
    const fen = tree.fens[ply];
    if (!fen) throw new Error(`Unable to build the position at ply ${ply}.`);
    const basePercent = QUICK_START + (ply / totalPositions) * (QUICK_END - QUICK_START);
    const span = (QUICK_END - QUICK_START) / totalPositions;

    if (isUsableSeed(seedPositions?.[ply], fen)) {
      emit(
        {
          stage: 'quick-pass',
          current: ply + 1,
          total: totalPositions,
          percent: basePercent + span,
          label: `Quick pass · ${ply + 1} of ${totalPositions}`,
          detail: 'Reusing a saved evaluation from your previous run.',
        },
        'running',
        engineInfo,
      );
      continue;
    }

    const positionLabel = ply === 0 ? 'Starting position' : `After move ${Math.ceil(ply / 2)}${ply % 2 === 0 ? '…' : ''}`;
    emit(
      {
        stage: 'quick-pass',
        current: ply,
        total: totalPositions,
        percent: basePercent,
        label: `Quick pass · position ${ply + 1} of ${totalPositions}`,
        detail: `${positionLabel} · depth ${config.quickDepth} · up to ${config.quickMovetimeMs} ms`,
      },
      'running',
      engineInfo,
    );

    let lastShownDepth = -1;
    const evaluation = await engine.evaluate(fen, {
      depth: config.quickDepth,
      movetimeMs: config.quickMovetimeMs,
      multipv: 1,
      skill: config.skill,
      signal,
      onProgress: (searchProgress) => {
        if (searchProgress.depth === lastShownDepth) return;
        lastShownDepth = searchProgress.depth;
        const fraction = Math.min(0.96, searchProgress.depth / Math.max(1, config.quickDepth));
        emit(
          {
            stage: 'quick-pass',
            current: ply,
            total: totalPositions,
            percent: basePercent + span * fraction,
            label: `Quick pass · position ${ply + 1} of ${totalPositions}`,
            detail: `${positionLabel} · depth ${searchProgress.depth}/${config.quickDepth}`,
          },
          'running',
          engineInfo,
        );
      },
    });
    positions[ply] = toPositionAnalysis(ply, fen, evaluation, 'quick');
    emit(
      {
        stage: 'quick-pass',
        current: ply + 1,
        total: totalPositions,
        percent: basePercent + span,
        label: `Quick pass · position ${ply + 1} of ${totalPositions}`,
        detail: `${positionLabel} · depth ${evaluation.depth} · ${evaluation.nodes.toLocaleString('en-US')} nodes`,
      },
      'running',
      engineInfo,
    );
  }

  // ── Stage 2: identify critical positions from the quick pass ───────────────
  emit(
    {
      stage: 'preparing',
      current: 0,
      total: config.deepMoves * 2,
      percent: QUICK_END + 0.5,
      label: 'Choosing key moments',
      detail: 'Ranking evaluation swings to decide where to look deeper.',
    },
    'running',
    engineInfo,
  );

  const preliminary: Array<{ moveIndex: number; score: number; cpLoss: number; drop: number }> = [];
  if (config.deepMoves > 0) {
    for (let moveIndex = 0; moveIndex < n; moveIndex += 1) {
      try {
        const before = positions[moveIndex];
        const after = positions[moveIndex + 1];
        if (!before || !after) continue;
        const beforeCp = evalToCp(bestWhiteEval(before));
        const afterCp = evalToCp(bestWhiteEval(after));
        const color = tree.moves[moveIndex]?.color ?? 'w';
        const beforeMover = color === 'w' ? beforeCp : -beforeCp;
        const afterMover = color === 'w' ? afterCp : -afterCp;
        const loss = Math.max(0, Math.min(1000, beforeMover - afterMover));
        const drop = winProbabilityDrop(beforeMover, afterMover);
        if (loss >= 25 || drop >= 2) {
          preliminary.push({ moveIndex, score: loss * 0.5 + drop * 22, cpLoss: loss, drop });
        }
      } catch {
        // A position without a usable score will be surfaced in classification.
      }
    }
    preliminary.sort((a, b) => b.score - a.score);
  }

  const keyPlies = new Set<number>();
  for (const candidate of preliminary.slice(0, config.deepMoves)) {
    keyPlies.add(candidate.moveIndex);
    keyPlies.add(candidate.moveIndex + 1);
  }
  const sortedKeyPlies = [...keyPlies].sort((a, b) => a - b);

  // ── Stage 3: deep MultiPV pass over key positions ──────────────────────────
  if (sortedKeyPlies.length > 0) {
    const deepTotal = sortedKeyPlies.length;
    for (let index = 0; index < deepTotal; index += 1) {
      const ply = sortedKeyPlies[index] ?? 0;
      const fen = tree.fens[ply];
      if (!fen) continue;
      const basePercent = QUICK_END + 1 + (index / deepTotal) * (DEEP_END - QUICK_END - 1);
      const span = (DEEP_END - QUICK_END - 1) / deepTotal;
      const moveLabel = ply === 0 ? 'Starting position' : `Move ${Math.ceil(ply / 2)}${ply % 2 === 0 ? '…' : ''}`;

      if (isUsableSeed(seedPositions?.[ply], fen, 'deep')) {
        emit(
          {
            stage: 'deep-pass',
            current: index + 1,
            total: deepTotal,
            percent: basePercent + span,
            label: `Deep review · ${index + 1} of ${deepTotal}`,
            detail: 'Reusing a saved deep evaluation.',
          },
          'running',
          engineInfo,
        );
        continue;
      }

      emit(
        {
          stage: 'deep-pass',
          current: index,
          total: deepTotal,
          percent: basePercent,
          label: `Deep review · key position ${index + 1} of ${deepTotal}`,
          detail: `${moveLabel} · depth ${config.deepDepth} · top ${config.multipv} candidate${config.multipv > 1 ? 's' : ''}`,
        },
        'running',
        engineInfo,
      );

      let lastShownDepth = -1;
      const evaluation = await engine.evaluate(fen, {
        depth: config.deepDepth,
        movetimeMs: config.deepMovetimeMs,
        multipv: config.multipv,
        skill: config.skill,
        signal,
        onProgress: (searchProgress) => {
          if (searchProgress.depth === lastShownDepth) return;
          lastShownDepth = searchProgress.depth;
          const fraction = Math.min(0.96, searchProgress.depth / Math.max(1, config.deepDepth));
          emit(
            {
              stage: 'deep-pass',
              current: index,
              total: deepTotal,
              percent: basePercent + span * fraction,
              label: `Deep review · key position ${index + 1} of ${deepTotal}`,
              detail: `${moveLabel} · depth ${searchProgress.depth}/${config.deepDepth}`,
            },
            'running',
            engineInfo,
          );
        },
      });
      positions[ply] = toPositionAnalysis(ply, fen, evaluation, 'deep');
      emit(
        {
          stage: 'deep-pass',
          current: index + 1,
          total: deepTotal,
          percent: basePercent + span,
          label: `Deep review · key position ${index + 1} of ${deepTotal}`,
          detail: `${moveLabel} · depth ${evaluation.depth} · ${evaluation.nodes.toLocaleString('en-US')} nodes`,
        },
        'running',
        engineInfo,
      );
    }
  }
  void progress;

  // ── Stage 4: classify every move and assemble the report ───────────────────
  emit(
    {
      stage: 'classifying',
      current: 0,
      total: n,
      percent: DEEP_END + 0.5,
      label: 'Building your game report',
      detail: 'Classifying moves, computing accuracy and finding critical moments.',
    },
    'running',
    engineInfo,
  );

  const moves: MoveAnalysis[] = [];
  for (let moveIndex = 0; moveIndex < n; moveIndex += 1) {
    moves.push(buildMoveAnalysis(tree, positions, moveIndex));
    if (moveIndex % 4 === 3 || moveIndex === n - 1) {
      emit(
        {
          stage: 'classifying',
          current: moveIndex + 1,
          total: n,
          percent: DEEP_END + 0.5 + ((moveIndex + 1) / n) * (CLASSIFY_END - DEEP_END - 0.5),
          label: 'Building your game report',
          detail: `Classifying move ${Math.ceil((moveIndex + 1) / 2)} of ${Math.ceil(n / 2)}`,
        },
        'running',
        engineInfo,
      );
    }
  }

  const durationMs = Math.round(performance.now() - startedAt);
  const record: AnalysisRecord = {
    gameId: game.id,
    version: ANALYSIS_VERSION,
    config,
    engine: engineInfo,
    status: 'complete',
    createdAt,
    completedAt: Date.now(),
    durationMs,
    positions: { ...positions },
    moves,
    stats: {
      white: computePlayerStats(moves, 'w'),
      black: computePlayerStats(moves, 'b'),
    },
    opening,
    criticalMoments: extractCriticalMoments(moves),
    progress: {
      stage: 'complete',
      current: n,
      total: n,
      percent: 100,
      label: 'Analysis complete',
      detail: `${n} moves reviewed in ${(durationMs / 1000).toFixed(1)}s`,
    },
    analysisMethod: {
      accuracy: ACCURACY_METHOD_NOTE,
      classification: CLASSIFICATION_METHOD_NOTE,
    },
  };

  onProgress?.(record.progress);
  onCheckpoint?.(record);
  return record;
}
