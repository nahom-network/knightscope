import { describe, expect, it } from 'vitest';
import type { ClassificationOutcome } from '@/features/game-analysis/classify';
import type { EngineLineView, WhiteEval } from '@/features/game-analysis/types';
import { buildBotCoachFeedback, COACH_BOT_PROFILES, formatMoveSequence, getCoachBotProfile } from '@/features/coach/bot-coach';

function line(overrides: Partial<EngineLineView> = {}): EngineLineView {
  return {
    multipv: 1,
    moveUci: 'g1f3',
    moveSan: 'Nf3',
    scoreWhite: { cp: 35, mate: null },
    cpWhite: 35,
    pvUci: ['g1f3', 'b8c6', 'f1b5'],
    pvSan: ['Nf3', 'Nc6', 'Bb5'],
    depth: 12,
    ...overrides,
  };
}

function outcome(overrides: Partial<ClassificationOutcome>): ClassificationOutcome {
  return {
    classification: 'blunder',
    tags: ['blunder'],
    cpLoss: 350,
    winProbDrop: 28,
    accuracy: 22,
    explanation: 'Qh5 is a blunder. It loses material.',
    isCritical: true,
    bestMoveSan: 'Nf3',
    ...overrides,
  };
}

const BEFORE: WhiteEval = { cp: 40, mate: null };
const AFTER: WhiteEval = { cp: -380, mate: null };

describe('bot coach feedback', () => {
  it('formats move sequences with both colours and numbering', () => {
    expect(formatMoveSequence(['e4', 'e5', 'Nf3', 'Nc6'], 1, 'w')).toBe('1. e4 e5 2. Nf3 Nc6');
    expect(formatMoveSequence(['e5', 'Nf3'], 1, 'b')).toBe('1... e5 2. Nf3');
  });

  it('roasts a blunder and explains the better future line', () => {
    const feedback = buildBotCoachFeedback({
      color: 'w',
      moveNumber: 2,
      san: 'Qh5',
      outcome: outcome({}),
      linesBefore: [line()],
      evalBefore: BEFORE,
      evalAfter: AFTER,
    });
    expect(feedback.isBad).toBe(true);
    expect(feedback.classification).toBe('blunder');
    expect(feedback.title).toContain('Blunder');
    expect(feedback.title).toContain('Qh5');
    expect(feedback.roast.toLowerCase()).toMatch(/blunder|embarrass|chair|yikes/);
    expect(feedback.betterMoveSan).toBe('Nf3');
    expect(feedback.sequenceText).toContain('2. Nf3');
    expect(feedback.whatIf).toContain('If you had played Nf3');
    expect(feedback.whatIf).toContain('2. Nf3');
    expect(feedback.whatIf).toMatch(/instead of/);
    expect(feedback.evalBeforeText).toContain('+0.40');
    expect(feedback.evalAfterText).toContain('-3.80');
  });

  it('calls out a missed win and a forced checkmate sequence', () => {
    const feedback = buildBotCoachFeedback({
      color: 'w',
      moveNumber: 12,
      san: 'Qb4',
      outcome: outcome({ classification: 'missed_win', tags: ['missed_win', 'missed_mate'], bestMoveSan: 'Qh7+' }),
      linesBefore: [
        line({
          moveUci: 'd3h7',
          moveSan: 'Qh7+',
          pvSan: ['Qh7+', 'Kf8', 'Qh8#'],
          pvUci: ['d3h7', 'g8f8', 'h7h8'],
          scoreWhite: { cp: null, mate: 3, winner: 'w' },
        }),
      ],
      evalBefore: { cp: null, mate: 3, winner: 'w' },
      evalAfter: { cp: 20, mate: null },
    });
    expect(feedback.isBad).toBe(true);
    expect(feedback.title).toContain('Missed win');
    expect(feedback.mateIn).toBe(3);
    expect(feedback.endsInMate).toBe(true);
    expect(feedback.whatIf).toContain('forced checkmate in 3');
    expect(feedback.sequenceText).toContain('Qh8#');
    expect(feedback.roast.toLowerCase()).toMatch(/missed win|winning position|embarrass/);
  });

  it('spots a checkmate finish even without a mate score', () => {
    const feedback = buildBotCoachFeedback({
      color: 'b',
      moveNumber: 17,
      san: 'Nf6',
      outcome: outcome({ classification: 'blunder', bestMoveSan: 'Rd8#' }),
      linesBefore: [
        line({
          moveUci: 'd1d8',
          moveSan: 'Rd8#',
          pvSan: ['Rd8#'],
          pvUci: ['d1d8'],
          scoreWhite: { cp: 0, mate: null },
        }),
      ],
      evalBefore: { cp: 600, mate: null },
      evalAfter: { cp: -100, mate: null },
    });
    expect(feedback.endsInMate).toBe(true);
    expect(feedback.whatIf).toContain('checkmate');
    expect(feedback.whatIf).toContain('Rd8#');
  });

  it('praises good moves without roasting', () => {
    const feedback = buildBotCoachFeedback({
      color: 'w',
      moveNumber: 1,
      san: 'e4',
      outcome: outcome({ classification: 'best', tags: [], cpLoss: 0, winProbDrop: 0, bestMoveSan: 'e4', explanation: 'e4 is best.' }),
      linesBefore: [line({ moveSan: 'e4', moveUci: 'e2e4', pvSan: ['e4', 'e5', 'Nf3'] })],
      evalBefore: { cp: 25, mate: null },
      evalAfter: { cp: 25, mate: null },
    });
    expect(feedback.isBad).toBe(false);
    expect(feedback.title).toContain('Best move');
    expect(feedback.roast).toContain('e4');
    expect(feedback.whatIf).toContain('preferred line');
    expect(feedback.whatIf).toContain('1. e4 e5 2. Nf3');
  });

  it('exposes bot strength profiles', () => {
    expect(COACH_BOT_PROFILES).toHaveLength(3);
    expect(getCoachBotProfile('beginner').skill).toBeLessThan(getCoachBotProfile('strong').skill);
    expect(getCoachBotProfile('club').label).toContain('Club');
  });
});
