import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import {
  accuracyFromWinProbDrop,
  evalBarPercent,
  evalToCp,
  formatEvalShort,
  formatWhiteEval,
  winProbabilityDrop,
  winProbabilityWhite,
  whiteEvalFromUci,
  evalForColor,
  cpForColor,
} from '@/features/game-analysis/evaluation';
import { classifyMove, countLegalMoves, detectSacrifice } from '@/features/game-analysis/classify';
import { computePlayerStats, emptyClassCounts } from '@/features/game-analysis/stats';
import { extractCriticalMoments } from '@/features/game-analysis/critical';
import { parseUciMove } from '@/features/engine/types';
import type { EngineLineView, MoveClass, MoveAnalysis, WhiteEval } from '@/features/game-analysis/types';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function makeLine(pv: string[], scoreWhite: WhiteEval, multipv = 1, depth = 14): EngineLineView {
  return {
    multipv,
    moveUci: pv[0] ?? '',
    moveSan: pv[0] ?? '',
    scoreWhite,
    cpWhite: evalToCp(scoreWhite),
    pvUci: pv,
    pvSan: pv,
    depth,
  };
}

function makeInput(options: {
  fen: string;
  uci: string;
  evalBefore: WhiteEval;
  evalAfter: WhiteEval;
  lines: EngineLineView[];
}) {
  const parsed = parseUciMove(options.uci)!;
  const chess = new Chess(options.fen);
  const move = chess.move(parsed);
  return {
    ply: 1,
    color: move.color,
    san: move.san,
    uci: options.uci,
    fenBefore: options.fen,
    fenAfter: chess.fen(),
    evalBefore: options.evalBefore,
    evalAfter: options.evalAfter,
    linesBefore: options.lines,
    bestMoveUci: options.lines[0]?.moveUci ?? null,
  };
}

describe('evaluation math and formatting', () => {
  it('converts UCI scores to White POV and handles mate-0 checkmate', () => {
    expect(whiteEvalFromUci(45, null, 'w')).toEqual({ cp: 45, mate: null });
    expect(whiteEvalFromUci(45, null, 'b')).toEqual({ cp: -45, mate: null });
    expect(whiteEvalFromUci(null, 3, 'b')).toEqual({ cp: null, mate: -3, winner: 'b' });
    expect(whiteEvalFromUci(null, 3, 'w')).toEqual({ cp: null, mate: 3, winner: 'w' });
    expect(whiteEvalFromUci(null, 0, 'w')).toEqual({ cp: null, mate: 0, winner: 'b' });
    expect(whiteEvalFromUci(null, 0, 'b')).toEqual({ cp: null, mate: 0, winner: 'w' });
    expect(evalForColor({ cp: 100, mate: null }, 'b')).toEqual({ cp: -100, mate: null });
    expect(cpForColor(-150, 'b')).toBe(150);
  });

  it('formats centipawn and mate evaluations', () => {
    expect(formatEvalShort({ cp: 135, mate: null })).toBe('+1.35');
    expect(formatEvalShort({ cp: -85, mate: null })).toBe('-0.85');
    expect(formatEvalShort({ cp: 0, mate: null })).toBe('0.00');
    expect(formatEvalShort({ cp: null, mate: 5, winner: 'w' })).toBe('M5');
    expect(formatEvalShort({ cp: null, mate: -4, winner: 'b' })).toBe('-M4');
    expect(formatEvalShort({ cp: null, mate: 0, winner: 'w' })).toBe('#');
    expect(formatWhiteEval({ cp: 135, mate: null })).toBe('+1.35');
    expect(formatWhiteEval({ cp: null, mate: -3, winner: 'b' })).toBe('-M3');
    expect(evalToCp({ cp: null, mate: 0, winner: 'w' })).toBeGreaterThan(9900);
    expect(evalToCp({ cp: null, mate: 0, winner: 'b' })).toBeLessThan(-9900);
  });

  it('bounds the evaluation bar with a logistic win-probability curve', () => {
    expect(winProbabilityWhite(0)).toBeCloseTo(50, 6);
    expect(winProbabilityWhite(100)).toBeCloseTo(59.1, 1);
    expect(winProbabilityWhite(-100)).toBeCloseTo(40.9, 1);
    expect(evalBarPercent({ cp: 100, mate: null })).toBeLessThan(65);
    expect(evalBarPercent({ cp: 5000, mate: null })).toBeLessThan(100);
    expect(evalBarPercent({ cp: null, mate: 1, winner: 'w' })).toBe(100);
    expect(evalBarPercent({ cp: null, mate: 0, winner: 'b' })).toBe(0);
    expect(evalBarPercent({ cp: null, mate: 0, winner: 'draw' })).toBe(50);
    // Extra centipawns above +10 do not keep inflating the bar.
    expect(evalBarPercent({ cp: 5000, mate: null }) - evalBarPercent({ cp: 1000, mate: null })).toBeLessThan(2.5);
  });

  it('implements the documented accuracy curve', () => {
    expect(accuracyFromWinProbDrop(0)).toBeCloseTo(100, 3);
    expect(accuracyFromWinProbDrop(10)).toBeCloseTo(63.57, 1);
    expect(accuracyFromWinProbDrop(100)).toBe(0);
    expect(accuracyFromWinProbDrop(-5)).toBeCloseTo(100, 3);
    expect(winProbabilityDrop(0, -100)).toBeCloseTo(9.1, 1);
    expect(winProbabilityDrop(100, 50)).toBeGreaterThan(0);
    expect(winProbabilityDrop(-100, -200)).toBeGreaterThan(0);
  });
});

describe('move classification', () => {
  const e4Line = makeLine(['e2e4'], { cp: 20, mate: null });

  it('classifies a forced move when only one legal move exists', () => {
    const fen = '4k3/8/8/8/8/8/1r6/K7 w - - 0 1';
    expect(countLegalMoves(fen)).toBe(1);
    const outcome = classifyMove(
      makeInput({
        fen,
        uci: 'a1b2',
        evalBefore: { cp: -300, mate: null },
        evalAfter: { cp: -300, mate: null },
        lines: [makeLine(['a1b2'], { cp: -300, mate: null })],
      }),
    );
    expect(outcome.classification).toBe('forced');
    expect(outcome.tags).toContain('only_legal_move');
    expect(outcome.explanation).toMatch(/only legal move/i);
  });

  it('marks the engine top move as Best and near-equal alternatives as Excellent', () => {
    const best = classifyMove(
      makeInput({ fen: START, uci: 'e2e4', evalBefore: { cp: 20, mate: null }, evalAfter: { cp: 20, mate: null }, lines: [e4Line] }),
    );
    expect(best.classification).toBe('best');
    expect(best.cpLoss).toBe(0);

    const alternative = classifyMove(
      makeInput({
        fen: START,
        uci: 'd2d4',
        evalBefore: { cp: 20, mate: null },
        evalAfter: { cp: 15, mate: null },
        lines: [e4Line],
      }),
    );
    expect(alternative.classification).toBe('excellent');
    expect(alternative.cpLoss).toBe(5);
  });

  it('distinguishes inaccuracy, mistake and blunder using loss and win-probability swing', () => {
    const inaccuracy = classifyMove(
      makeInput({ fen: START, uci: 'd2d4', evalBefore: { cp: 20, mate: null }, evalAfter: { cp: -50, mate: null }, lines: [e4Line] }),
    );
    expect(inaccuracy.classification).toBe('inaccuracy');

    const mistake = classifyMove(
      makeInput({ fen: START, uci: 'd2d4', evalBefore: { cp: 50, mate: null }, evalAfter: { cp: -80, mate: null }, lines: [e4Line] }),
    );
    expect(mistake.classification).toBe('mistake');

    const blunder = classifyMove(
      makeInput({ fen: START, uci: 'd2d4', evalBefore: { cp: 0, mate: null }, evalAfter: { cp: -400, mate: null }, lines: [e4Line] }),
    );
    expect(blunder.classification).toBe('blunder');
    expect(blunder.isCritical).toBe(true);
  });

  it('does not exaggerate a large centipawn change in an already-decided position', () => {
    // Going from −8.0 to −12.0 barely changes the expected result, so it is not a blunder or mistake.
    const outcome = classifyMove(
      makeInput({
        fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        uci: 'd2d4',
        evalBefore: { cp: -800, mate: null },
        evalAfter: { cp: -1200, mate: null },
        lines: [makeLine(['e2e4'], { cp: -800, mate: null })],
      }),
    );
    expect(outcome.cpLoss).toBe(400);
    expect(outcome.winProbDrop).toBeLessThan(6);
    expect(outcome.classification).toBe('good');
    expect(outcome.explanation).toMatch(/already much worse|difficult position/i);
  });

  it('recognises a missed win and a missed opportunity', () => {
    const missedWin = classifyMove(
      makeInput({ fen: START, uci: 'd2d4', evalBefore: { cp: 300, mate: null }, evalAfter: { cp: 50, mate: null }, lines: [e4Line] }),
    );
    expect(missedWin.classification).toBe('missed_win');
    expect(missedWin.tags).toContain('missed_win');

    const missedOpportunity = classifyMove(
      makeInput({ fen: START, uci: 'd2d4', evalBefore: { cp: 150, mate: null }, evalAfter: { cp: 20, mate: null }, lines: [e4Line] }),
    );
    expect(missedOpportunity.classification).toBe('missed_opportunity');
    expect(missedOpportunity.tags).toContain('missed_opportunity');
  });

  it('labels a best move as Great when every alternative is clearly worse', () => {
    const lines = [
      makeLine(['e2e4'], { cp: 150, mate: null }, 1),
      makeLine(['d2d4'], { cp: -50, mate: null }, 2),
    ];
    const outcome = classifyMove(
      makeInput({ fen: START, uci: 'e2e4', evalBefore: { cp: 150, mate: null }, evalAfter: { cp: 150, mate: null }, lines }),
    );
    expect(outcome.classification).toBe('great');
    expect(outcome.tags).toContain('only_move');
    expect(outcome.explanation).toMatch(/next-best candidate/i);
  });

  it('does not call an ordinary engine-best move brilliant', () => {
    const outcome = classifyMove(
      makeInput({ fen: START, uci: 'e2e4', evalBefore: { cp: 30, mate: null }, evalAfter: { cp: 30, mate: null }, lines: [e4Line] }),
    );
    expect(outcome.classification).toBe('best');
    expect(outcome.classification).not.toBe('brilliant');
  });

  it('detects a real queen sacrifice in the engine PV and labels it Brilliant', () => {
    const operaFen = 'r3kb1r/3n1ppp/4q3/4p3/4P3/1Q6/PPP2PPP/2KR3R w kq - 2 16';
    const sacrifice = detectSacrifice(operaFen, ['b3b8', 'd7b8', 'd1d8'], 'w');
    expect(sacrifice.sacrificed).toBe(true);
    expect(sacrifice.maxDrop).toBeGreaterThanOrEqual(9);

    const queenSac = makeLine(['b3b8', 'd7b8', 'd1d8'], { cp: null, mate: 2, winner: 'w' }, 1);
    const alternative = makeLine(['b5d7'], { cp: 450, mate: null }, 2);
    const outcome = classifyMove(
      makeInput({
        fen: operaFen,
        uci: 'b3b8',
        evalBefore: { cp: null, mate: 3, winner: 'w' },
        evalAfter: { cp: null, mate: 2, winner: 'w' },
        lines: [queenSac, alternative],
      }),
    );
    expect(outcome.classification).toBe('brilliant');
    expect(outcome.tags).toContain('sacrifice');
    expect(outcome.explanation).toMatch(/sound sacrifice/i);
  });

  it('does not call a move a mistake when it stays comfortably winning', () => {
    const outcome = classifyMove(
      makeInput({
        fen: START,
        uci: 'd2d4',
        evalBefore: { cp: 900, mate: null },
        evalAfter: { cp: 600, mate: null },
        lines: [makeLine(['e2e4'], { cp: 900, mate: null })],
      }),
    );
    expect(outcome.cpLoss).toBe(300);
    expect(outcome.winProbDrop).toBeGreaterThan(5);
    expect(outcome.classification).toBe('good');
    expect(outcome.explanation).toMatch(/stays comfortably winning/i);
  });

  it('aggregates player stats with mean accuracy, capped cp loss and counts', () => {
    const base = (ply: number, color: 'w' | 'b', classification: MoveClass, accuracy: number, cpLoss: number, tags: string[] = []): MoveAnalysis => ({
      ply,
      moveNumber: Math.ceil(ply / 2),
      color,
      san: 'e4',
      uci: 'e2e4',
      fenBefore: START,
      fenAfter: START,
      evalBefore: { cp: 0, mate: null },
      evalAfter: { cp: 0, mate: null },
      cpBeforeWhite: 0,
      cpAfterWhite: 0,
      cpBeforeMover: 0,
      cpAfterMover: 0,
      cpLoss,
      winProbDrop: 0,
      accuracy,
      classification,
      tags,
      bestMoveUci: 'e2e4',
      bestMoveSan: 'e4',
      bestLine: null,
      alternatives: [],
      explanation: '',
      isCritical: false,
    });
    const moves = [
      base(1, 'w', 'best', 100, 0),
      base(2, 'b', 'mistake', 70, 130),
      base(3, 'w', 'blunder', 30, 400, ['missed_win', 'missed_draw']),
      base(4, 'b', 'missed_win', 50, 250, ['missed_win']),
      base(5, 'w', 'missed_opportunity', 80, 90),
      base(6, 'b', 'brilliant', 100, 0, ['sacrifice']),
    ];
    const white = computePlayerStats(moves, 'w');
    const black = computePlayerStats(moves, 'b');
    expect(white.moves).toBe(3);
    expect(white.accuracy).toBeCloseTo((100 + 30 + 80) / 3, 5);
    expect(white.averageCentipawnLoss).toBeCloseTo((0 + 400 + 90) / 3, 5);
    expect(white.counts.blunder).toBe(1);
    expect(white.counts.missed_opportunity).toBe(1);
    expect(white.missedWins).toBe(1);
    expect(white.missedDraws).toBe(1);
    expect(black.moves).toBe(3);
    expect(black.missedWins).toBe(1);
    expect(black.counts.brilliant).toBe(1);
    expect(black.brilliantSacrifices).toBe(1);
    expect(emptyClassCounts().best).toBe(0);
    const empty = computePlayerStats(moves, 'w');
    expect(empty.moves).toBeGreaterThan(0);
    expect(computePlayerStats([], 'w').accuracy).toBe(0);
  });

  it('extracts a deduplicated set of critical moments', () => {
    const moment = (ply: number, color: 'w' | 'b', classification: MoveClass, cpLoss: number, tags: string[] = [], drop = 20): MoveAnalysis => ({
      ply,
      moveNumber: Math.ceil(ply / 2),
      color,
      san: 'Qh5',
      uci: 'd1h5',
      fenBefore: START,
      fenAfter: START,
      evalBefore: { cp: 100, mate: null },
      evalAfter: { cp: -200, mate: null },
      cpBeforeWhite: 100,
      cpAfterWhite: -200,
      cpBeforeMover: 100,
      cpAfterMover: -200,
      cpLoss,
      winProbDrop: drop,
      accuracy: 20,
      classification,
      tags,
      bestMoveUci: 'g1f3',
      bestMoveSan: 'Nf3',
      bestLine: null,
      alternatives: [],
      explanation: '',
      isCritical: true,
    });
    const moves = [
      moment(1, 'w', 'best', 0, [], 0),
      moment(2, 'b', 'mistake', 130),
      moment(3, 'w', 'missed_win', 260, ['missed_win']),
      moment(4, 'b', 'missed_opportunity', 90),
      moment(5, 'w', 'blunder', 350),
      moment(6, 'b', 'blunder', 190, ['missed_draw']),
    ];
    const moments = extractCriticalMoments(moves);
    expect(moments.length).toBeGreaterThan(0);
    expect(new Set(moments.map((m) => m.ply)).size).toBe(moments.length);
    expect(moments.some((m) => m.kind === 'biggest_blunder')).toBe(true);
    expect(moments.some((m) => m.kind === 'missed_win')).toBe(true);
    expect(moments.some((m) => m.kind === 'missed_draw')).toBe(true);
    expect(extractCriticalMoments([])).toEqual([]);
  });
});
