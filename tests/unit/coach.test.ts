import { describe, expect, it } from 'vitest';
import { buildCoachGameNotes, buildCoachLesson } from '@/features/coach/coach';
import { buildCoachSpeech } from '@/features/coach/speech';
import type { AnalysisRecord, MoveAnalysis } from '@/features/game-analysis/types';
import { START_FEN } from '@/lib/chess/fen';

function makeMove(overrides: Partial<MoveAnalysis> = {}): MoveAnalysis {
  return {
    ply: 1,
    moveNumber: 1,
    color: 'w',
    san: 'e4',
    uci: 'e2e4',
    fenBefore: START_FEN,
    fenAfter: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    evalBefore: { cp: 20, mate: null },
    evalAfter: { cp: 25, mate: null },
    cpBeforeWhite: 20,
    cpAfterWhite: 25,
    cpBeforeMover: 20,
    cpAfterMover: 25,
    cpLoss: 0,
    winProbDrop: 0,
    accuracy: 99,
    classification: 'best',
    tags: [],
    bestMoveUci: 'e2e4',
    bestMoveSan: 'e4',
    bestLine: {
      multipv: 1,
      moveUci: 'e2e4',
      moveSan: 'e4',
      scoreWhite: { cp: 25, mate: null },
      cpWhite: 25,
      pvUci: ['e2e4', 'e7e5'],
      pvSan: ['e4', 'e5'],
      depth: 14,
    },
    alternatives: [],
    explanation: 'e4 matches Stockfish’s top choice and takes central space.',
    isCritical: false,
    ...overrides,
  };
}

function makeAnalysis(overrides: Partial<AnalysisRecord> = {}): AnalysisRecord {
  return {
    gameId: 'g1',
    version: 1,
    config: {
      preset: 'normal',
      depth: 15,
      movetimeMs: 1600,
      multipv: 3,
      threads: 2,
      skill: 20,
      allowMultithread: true,
      quickDepth: 9,
      quickMovetimeMs: 180,
      deepDepth: 14,
      deepMovetimeMs: 700,
      deepMoves: 6,
    },
    engine: null,
    status: 'complete',
    createdAt: 1,
    positions: {},
    moves: [],
    stats: {
      white: { color: 'w', moves: 20, accuracy: 88.5, averageCentipawnLoss: 24, counts: {} as never, missedWins: 0, missedOpportunities: 0, missedDraws: 0, brilliantSacrifices: 0 },
      black: { color: 'b', moves: 20, accuracy: 76.2, averageCentipawnLoss: 48, counts: {} as never, missedWins: 0, missedOpportunities: 0, missedDraws: 0, brilliantSacrifices: 0 },
    },
    opening: { eco: 'C20', name: "King's Pawn Game", moves: ['e4', 'e5'], source: 'local-db' },
    criticalMoments: [
      {
        id: 'm1',
        kind: 'biggest_blunder',
        ply: 2,
        moveNumber: 1,
        color: 'b',
        san: 'f6',
        classification: 'blunder',
        title: 'Biggest swing',
        description: 'Black weakened the king and lost material.',
        evalBeforeWhite: { cp: 25, mate: null },
        evalAfterWhite: { cp: 300, mate: null },
        cpBeforeWhite: 25,
        cpAfterWhite: 300,
        swingCp: 275,
        bestMoveSan: 'e5',
      },
    ],
    progress: { stage: 'complete', current: 1, total: 1, percent: 100, label: 'Analysis complete' },
    analysisMethod: { accuracy: 'test', classification: 'test' },
    ...overrides,
  };
}

describe('coach mode lessons', () => {
  it('starts with opening principles at ply 0 and names the detected opening', () => {
    const lesson = buildCoachLesson({
      move: null,
      ply: 0,
      total: 20,
      fenBefore: START_FEN,
      fenAfter: START_FEN,
      opening: { eco: 'C20', name: "King's Pawn Game", moves: ['e4'], source: 'local-db' },
    });
    expect(lesson.concept).toBe('Opening principles');
    expect(lesson.title).toContain("King's Pawn Game");
    expect(lesson.question).toBeTruthy();
    expect(lesson.answer).toContain('centre');
    expect(lesson.cues.length).toBeGreaterThanOrEqual(3);
  });

  it('reinforces strong moves and explains the central pawn idea', () => {
    const lesson = buildCoachLesson({
      move: makeMove(),
      ply: 1,
      total: 20,
      fenBefore: START_FEN,
      fenAfter: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    });
    expect(lesson.tone).toBe('positive');
    expect(lesson.title).toContain('e4');
    expect(lesson.cues.join(' ')).toMatch(/central pawn/i);
    expect(lesson.answer).toContain('central space');
  });

  it('creates a think-first question and hidden answer for a blunder', () => {
    const fenBefore = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    const lesson = buildCoachLesson({
      move: makeMove({
        ply: 3,
        moveNumber: 2,
        san: 'Qh5',
        uci: 'd1h5',
        fenBefore,
        classification: 'blunder',
        cpLoss: 420,
        evalBefore: { cp: 20, mate: null },
        evalAfter: { cp: -400, mate: null },
        bestMoveSan: 'Nf3',
        bestMoveUci: 'g1f3',
        explanation: 'Qh5 leaves the queen exposed and ignores development.',
        bestLine: null,
      }),
      ply: 3,
      total: 20,
      fenBefore,
      bestMoveSan: 'Nf3',
    });
    expect(lesson.tone).toBe('critical');
    expect(lesson.question).toMatch(/stronger move/i);
    expect(lesson.answer).toContain('Nf3');
    expect(lesson.summary).not.toContain('Nf3');
    expect(lesson.cues.join(' ')).toMatch(/check|capture|threat|Nf3/i);
  });

  it('adds tactical cues for captures, castling and live unclassified positions', () => {
    const captureFen = 'rnbqkbnr/pppp1ppp/8/4p3/8/5N2/PPPPPPPP/RNBQKB1R w KQkq - 0 2';
    const capture = buildCoachLesson({
      move: makeMove({ san: 'Nxe5', uci: 'f3e5', fenBefore: captureFen, classification: 'good' }),
      ply: 2,
      total: 20,
      fenBefore: captureFen,
    });
    expect(capture.cues.join(' ')).toMatch(/capture/i);

    const castleFen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
    const castle = buildCoachLesson({
      move: makeMove({ san: 'O-O', uci: 'e1g1', fenBefore: castleFen, classification: 'excellent' }),
      ply: 2,
      total: 20,
      fenBefore: castleFen,
    });
    expect(castle.concept).toBe('King safety');
    expect(castle.cues.join(' ')).toMatch(/Castling/i);

    const pending = buildCoachLesson({
      move: null,
      ply: 6,
      total: 20,
      bestMoveSan: 'Nf3',
      bestMoveUci: 'g1f3',
    });
    expect(pending.title).toContain('Nf3');
    expect(pending.question).toContain('Nf3');
  });

  it('explains explored variations and builds game notes', () => {
    const variation = buildCoachLesson({ move: null, ply: 4, total: 20, inVariation: true });
    expect(variation.badge).toBe('Exploring');
    expect(variation.summary).toMatch(/variation/i);

    const notes = buildCoachGameNotes(makeAnalysis());
    expect(notes.opening.body).toContain("King's Pawn Game");
    expect(notes.strength.body).toContain('White');
    expect(notes.strength.body).toContain('88.5%');
    expect(notes.focus.body).toContain('f6');
    expect(notes.focus.body).toContain('e5');
  });

  it('exposes move classifications for icons and builds coach speech text', () => {
    const lesson = buildCoachLesson({
      move: makeMove({ classification: 'blunder', bestMoveSan: 'Nf3' }),
      ply: 1,
      total: 20,
      fenBefore: START_FEN,
    });
    expect(lesson.moveClass).toBe('blunder');
    const speech = buildCoachSpeech(lesson);
    expect(speech).toContain(lesson.title);
    expect(speech).toContain(lesson.nextStep);
  });
});
