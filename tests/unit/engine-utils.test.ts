import { describe, expect, it } from 'vitest';
import { parseUciInfo } from '@/features/engine/engine-client';
import { parseUciMove, uciMovesEqual } from '@/features/engine/types';
import {
  ENGINE_PRESETS,
  DEFAULT_ENGINE_CONFIG,
  applyPreset,
  effectiveThreads,
  sanitizeEngineConfig,
  type EngineConfig,
} from '@/features/engine/config';
import { analysisSignature, canResumeAnalysis } from '@/features/game-analysis/analyze-game';
import { buildGraphPoints } from '@/features/game-analysis/graph-data';
import type { AnalysisRecord, PositionAnalysis } from '@/features/game-analysis/types';

describe('UCI parsing helpers', () => {
  it('parses centipawn info lines with nodes, nps, time and PV', () => {
    const parsed = parseUciInfo('info depth 14 seldepth 21 multipv 2 score cp -37 nodes 123456 nps 456789 hashfull 12 tbhits 0 time 270 pv d2d4 g8f6 c2c4 e7e6');
    expect(parsed).not.toBeNull();
    expect(parsed!.line).toMatchObject({
      multipv: 2,
      depth: 14,
      seldepth: 21,
      scoreCp: -37,
      mate: null,
      bound: null,
      nodes: 123456,
      nps: 456789,
      timeMs: 270,
      pv: ['d2d4', 'g8f6', 'c2c4', 'e7e6'],
    });
    expect(parsed!.nodes).toBe(123456);
  });

  it('parses mate and bound scores, plus terminal mate-0 / cp-0 lines', () => {
    const mate = parseUciInfo('info depth 8 seldepth 12 multipv 1 score mate -3 nodes 100 nps 1000 time 50 pv a2a3 b2b1q');
    expect(mate?.line.mate).toBe(-3);
    expect(mate?.line.scoreCp).toBeNull();
    const bound = parseUciInfo('info depth 4 score cp 25 lowerbound nodes 10 pv e2e4');
    expect(bound?.line.bound).toBe('lower');
    const checkmate = parseUciInfo('info depth 0 score mate 0');
    expect(checkmate).not.toBeNull();
    expect(checkmate!.line).toMatchObject({ depth: 0, mate: 0, pv: [] });
    const stalemate = parseUciInfo('info depth 0 score cp 0');
    expect(stalemate?.line).toMatchObject({ depth: 0, scoreCp: 0, mate: null, pv: [] });
  });

  it('ignores non-PV, string and malformed lines', () => {
    expect(parseUciInfo('info string NNUE evaluation using nn-abc.nnue')).toBeNull();
    expect(parseUciInfo('info currmove e2e4 currmovenumber 1')).toBeNull();
    expect(parseUciInfo('bestmove e2e4 ponder e7e5')).toBeNull();
    expect(parseUciInfo('info depth 3 nodes 500')).toBeNull();
    expect(parseUciInfo('')).toBeNull();
  });

  it('parses and compares UCI moves safely', () => {
    expect(parseUciMove('E2E4')).toEqual({ from: 'e2', to: 'e4' });
    expect(parseUciMove('a7a8q')).toEqual({ from: 'a7', to: 'a8', promotion: 'q' });
    expect(parseUciMove('e2e9')).toBeNull();
    expect(parseUciMove('O-O')).toBeNull();
    expect(uciMovesEqual('E2E4', 'e2e4')).toBe(true);
    expect(uciMovesEqual('e2e4', 'd2d4')).toBe(false);
    expect(uciMovesEqual(null, 'e2e4')).toBe(false);
  });
});

describe('engine configuration', () => {
  it('ships Quick, Normal and Deep presets with increasing depth and time', () => {
    expect(ENGINE_PRESETS.quick.quickDepth).toBeLessThan(ENGINE_PRESETS.normal.quickDepth);
    expect(ENGINE_PRESETS.normal.quickDepth).toBeLessThan(ENGINE_PRESETS.deep.quickDepth);
    expect(ENGINE_PRESETS.quick.deepMovetimeMs).toBeLessThan(ENGINE_PRESETS.normal.deepMovetimeMs);
    expect(ENGINE_PRESETS.normal.deepDepth).toBeLessThanOrEqual(ENGINE_PRESETS.deep.deepDepth);
    expect(DEFAULT_ENGINE_CONFIG.preset).toBe('normal');
    expect(DEFAULT_ENGINE_CONFIG.skill).toBe(20);
  });

  it('applies presets while retaining thread and strength preferences', () => {
    const current: Partial<EngineConfig> = { threads: 4, skill: 16, allowMultithread: true };
    const quick = applyPreset('quick', current);
    expect(quick).toMatchObject({ preset: 'quick', threads: 4, skill: 16, ...ENGINE_PRESETS.quick });
    const deep = applyPreset('deep', current);
    expect(deep.preset).toBe('deep');
    expect(deep.multipv).toBe(ENGINE_PRESETS.deep.multipv);
  });

  it('sanitizes out-of-range or malformed configuration values', () => {
    const fixed = sanitizeEngineConfig({ preset: 'nonsense' as never, depth: 999, movetimeMs: -50, multipv: 99, threads: 0, skill: 42, quickDepth: 1 });
    expect(fixed.preset).toBe('normal');
    expect(fixed.depth).toBe(24);
    expect(fixed.movetimeMs).toBe(200);
    expect(fixed.multipv).toBe(5);
    expect(fixed.threads).toBe(1);
    expect(fixed.skill).toBe(20);
    expect(fixed.quickDepth).toBe(5);
    expect(sanitizeEngineConfig(null).preset).toBe('normal');
  });

  it('resolves effective threads for single-threaded fallback', () => {
    // In jsdom the page is not cross-origin isolated, so no SharedArrayBuffer.
    expect(effectiveThreads({ allowMultithread: true, threads: 4 })).toEqual({ threads: 1, multithread: false });
    expect(effectiveThreads({ allowMultithread: false, threads: 4 })).toEqual({ threads: 1, multithread: false });
  });
});

function pos(fen: string, turn: 'w' | 'b', cp: number): PositionAnalysis {
  return {
    ply: 0,
    fen,
    turn,
    depth: 12,
    nodes: 1000,
    nps: 10000,
    timeMs: 100,
    lines: [{ multipv: 1, depth: 12, seldepth: 14, scoreCp: cp, mate: null, bound: null, nodes: 1000, nps: 10000, timeMs: 100, pv: ['e2e4'] }],
    bestMoveUci: 'e2e4',
    bestMoveSan: 'e4',
    pass: 'quick',
    analyzedAt: 1,
  };
}

describe('resumable analysis and graph data', () => {
  const record = { status: 'cancelled', config: DEFAULT_ENGINE_CONFIG, positions: { 0: pos('fen0', 'w', 20) } } as unknown as AnalysisRecord;

  it('resumes only when the saved analysis is incomplete and settings match', () => {
    expect(canResumeAnalysis(record, DEFAULT_ENGINE_CONFIG)).toBe(true);
    expect(canResumeAnalysis({ ...record, status: 'complete' }, DEFAULT_ENGINE_CONFIG)).toBe(false);
    expect(canResumeAnalysis({ ...record, positions: {} }, DEFAULT_ENGINE_CONFIG)).toBe(false);
    expect(canResumeAnalysis(record, applyPreset('quick', DEFAULT_ENGINE_CONFIG))).toBe(false);
    expect(canResumeAnalysis({ ...record, config: { ...DEFAULT_ENGINE_CONFIG, threads: 4 } }, DEFAULT_ENGINE_CONFIG)).toBe(true);
    expect(analysisSignature(DEFAULT_ENGINE_CONFIG)).toBe(analysisSignature({ ...DEFAULT_ENGINE_CONFIG, threads: 8 }));
    expect(analysisSignature(DEFAULT_ENGINE_CONFIG)).not.toBe(analysisSignature({ ...DEFAULT_ENGINE_CONFIG, multipv: 4 }));
  });

  it('builds graph points with bounded mate values and skips missing positions', () => {
    const points = buildGraphPoints(
      {
        0: pos('start', 'w', 25),
        1: pos('after-e4', 'b', 40),
        3: {
          ...pos('mate', 'b', 0),
          lines: [{ multipv: 1, depth: 10, seldepth: 12, scoreCp: null, mate: 0, bound: null, nodes: 1, nps: 1, timeMs: 1, pv: [] }],
          bestMoveUci: null,
        },
      },
      [],
      [],
      3,
    );
    expect(points.map((point) => point.ply)).toEqual([0, 1, 3]);
    expect(points[1]).toMatchObject({ graphValue: -0.4, evalWhite: { cp: -40, mate: null } });
    expect(points[2]!.graphValue).toBe(8.35);
    expect(points[2]!.kind).toBe('checkmate');
    expect(points[2]!.evalWhite.winner).toBe('w');
    expect(points[0]!.label).toBe('Start');
  });
});
