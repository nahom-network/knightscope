import { MOVE_CLASS_META, type ClassificationOutcome } from '@/features/game-analysis/classify';
import { cpForColor, evalForColor, formatEvalShort, isMateFor } from '@/features/game-analysis/evaluation';
import type { EngineLineView, MoveClass, WhiteEval } from '@/features/game-analysis/types';

export type CoachBotDifficulty = 'beginner' | 'club' | 'strong';

export interface CoachBotProfile {
  id: CoachBotDifficulty;
  label: string;
  name: string;
  rating: number;
  tagline: string;
  skill: number;
  depth: number;
  movetimeMs: number;
}

export const COACH_BOT_PROFILES: readonly CoachBotProfile[] = [
  {
    id: 'beginner',
    label: 'Beginner bot',
    name: 'Rookie Rook',
    rating: 650,
    tagline: 'Makes loose moves — good for practising your first attacks.',
    skill: 2,
    depth: 5,
    movetimeMs: 260,
  },
  {
    id: 'club',
    label: 'Club bot',
    name: 'Coach Bot',
    rating: 1250,
    tagline: 'Punishes obvious mistakes and plays sensible chess.',
    skill: 8,
    depth: 8,
    movetimeMs: 420,
  },
  {
    id: 'strong',
    label: 'Strong bot',
    name: 'Tactics Tiger',
    rating: 1800,
    tagline: 'Sharp and unforgiving — one blunder and it will make you pay.',
    skill: 14,
    depth: 11,
    movetimeMs: 700,
  },
] as const;

export function getCoachBotProfile(id: CoachBotDifficulty): CoachBotProfile {
  return COACH_BOT_PROFILES.find((profile) => profile.id === id) ?? COACH_BOT_PROFILES[1]!;
}

export interface BotCoachFeedbackInput {
  color: 'w' | 'b';
  moveNumber: number;
  san: string;
  outcome: ClassificationOutcome;
  linesBefore: EngineLineView[];
  evalBefore: WhiteEval;
  evalAfter: WhiteEval;
}

export interface BotCoachFeedback {
  classification: MoveClass;
  label: string;
  isBad: boolean;
  title: string;
  roast: string;
  explanation: string;
  betterMoveSan: string | null;
  betterMoveUci: string | null;
  sequenceSan: string[];
  sequenceText: string;
  whatIf: string;
  evalBefore: WhiteEval;
  evalAfter: WhiteEval;
  evalBeforeText: string;
  evalAfterText: string;
  mateIn: number | null;
  endsInMate: boolean;
}

const BAD_CLASSES: ReadonlySet<MoveClass> = new Set([
  'inaccuracy',
  'mistake',
  'blunder',
  'missed_win',
  'missed_opportunity',
]);

const GOOD_PRAISE: Partial<Record<MoveClass, string[]>> = {
  brilliant: [
    'Brilliant! {san} is a stunning move — even I didn’t see that coming.',
    'Whoa! {san} is a brilliant sacrifice. Take a bow!',
  ],
  great: [
    'Great move! {san} is clearly the strongest choice here.',
    'Fantastic — {san} is exactly what the position needed.',
  ],
  best: [
    'Nice one! {san} is the engine’s top choice. Keep that up.',
    'Top move! {san} is precisely what I wanted to see.',
  ],
  excellent: [
    'Very nice — {san} is excellent and keeps almost all of your advantage.',
    'Good eye! {san} is an excellent move.',
  ],
  good: [
    'Solid move. {san} is sensible and keeps the position healthy.',
    'That’s fine — {san} is a reasonable choice.',
  ],
  forced: [
    'Only move, so no choice there — {san} was forced.',
  ],
};

const ROASTS: Partial<Record<MoveClass, string[]>> = {
  blunder: [
    'Ouch! {san}? That is a blunder — even the bot is embarrassed for you.',
    'Seriously, {san}? The coach just fell out of his chair. That’s a blunder.',
    'Yikes — {san} is a blunder. I’m going to pretend I didn’t see that one.',
  ],
  missed_win: [
    'You had a win and played {san}?! That missed win is going to keep you up tonight.',
    'No way — {san} throws away a winning position. The bot is laughing at you.',
    'Embarrassing! {san} misses the win after you had the game in your hands.',
  ],
  missed_opportunity: [
    'You missed the chance! {san} lets a strong idea slip right past you.',
    'Come on — {san} misses a clear opportunity. The bot thanks you for the gift.',
    'That was your moment! {san} is a missed opportunity and the coach noticed.',
  ],
  mistake: [
    'Yikes — {san} is a mistake. The coach is embarrassed for you.',
    'Ouch. {san} is a mistake — the sort of move you’ll want to forget quickly.',
    'Hmm, {san} is a mistake. Even the pieces are looking away.',
  ],
  inaccuracy: [
    'Careful — {san} is an inaccuracy. Not embarrassing yet, but the coach is raising an eyebrow.',
    'Slightly sloppy: {san} gives away a little and the bot will notice.',
  ],
};

function pickLine(lines: string[], seed: number): string {
  if (lines.length === 0) return '';
  const index = Math.abs(seed) % lines.length;
  return lines[index] ?? lines[0] ?? '';
}

export function formatMoveSequence(sanMoves: string[], startMoveNumber: number, startColor: 'w' | 'b', limit = 9): string {
  const parts: string[] = [];
  let fullMove = Math.max(1, startMoveNumber);
  let turn: 'w' | 'b' = startColor;
  for (const san of sanMoves.slice(0, limit)) {
    if (turn === 'w') {
      parts.push(`${fullMove}. ${san}`);
      turn = 'b';
    } else {
      const last = parts[parts.length - 1];
      if (last && last.startsWith(`${fullMove}. `)) parts[parts.length - 1] = `${last} ${san}`;
      else parts.push(`${fullMove}... ${san}`);
      turn = 'w';
      fullMove += 1;
    }
  }
  return parts.join(' ');
}

function positionVerdict(value: WhiteEval, color: 'w' | 'b'): string {
  if (value.mate !== null) {
    if (isMateFor(value, color)) return `a forced checkmate in ${Math.abs(value.mate)}`;
    return 'a lost position with mate against you';
  }
  const cp = cpForColor(value.cp ?? 0, color);
  if (cp >= 500) return 'completely winning';
  if (cp >= 150) return 'clearly better';
  if (cp >= 30) return 'slightly better';
  if (cp <= -500) return 'completely lost';
  if (cp <= -150) return 'much worse';
  if (cp <= -30) return 'slightly worse';
  return 'roughly equal';
}

export function buildBotCoachFeedback(input: BotCoachFeedbackInput): BotCoachFeedback {
  const { color, moveNumber, san, outcome, linesBefore, evalBefore, evalAfter } = input;
  const meta = MOVE_CLASS_META[outcome.classification];
  const isBad = BAD_CLASSES.has(outcome.classification);
  const bestLine = linesBefore[0] ?? null;
  const betterMoveSan = bestLine?.moveSan ?? outcome.bestMoveSan ?? null;
  const betterMoveUci = bestLine?.moveUci ?? null;
  const sequenceSan = (bestLine?.pvSan ?? []).slice(0, 9);
  const sequenceText = formatMoveSequence(sequenceSan, moveNumber, color);
  const evalBeforeForMover = evalForColor(evalBefore, color);
  const evalAfterForMover = evalForColor(evalAfter, color);
  const evalBeforeText = formatEvalShort(evalBeforeForMover);
  const evalAfterText = formatEvalShort(evalAfterForMover);
  const mateForMover = evalBefore.mate !== null && isMateFor(evalBefore, color);
  const mateIn = mateForMover ? Math.abs(evalBefore.mate ?? 0) : null;
  const endsInMate = sequenceSan.some((move) => move.includes('#')) || Boolean(betterMoveSan?.includes('#'));

  const seed = moveNumber * 17 + san.charCodeAt(0) + (color === 'w' ? 3 : 11);
  let title: string;
  let roast: string;

  if (isBad) {
    const templates = ROASTS[outcome.classification] ?? ROASTS.mistake ?? [];
    roast = pickLine(templates, seed).replaceAll('{san}', san);
    switch (outcome.classification) {
      case 'blunder':
        title = `Blunder! ${san}?`;
        break;
      case 'missed_win':
        title = `Missed win! ${san}?`;
        break;
      case 'missed_opportunity':
        title = `Missed chance: ${san}`;
        break;
      case 'mistake':
        title = `Mistake: ${san}`;
        break;
      default:
        title = `Inaccuracy: ${san}`;
        break;
    }
  } else {
    const templates = GOOD_PRAISE[outcome.classification] ?? GOOD_PRAISE.good ?? [];
    roast = pickLine(templates, seed).replaceAll('{san}', san);
    switch (outcome.classification) {
      case 'brilliant':
        title = `Brilliant! ${san}`;
        break;
      case 'great':
        title = `Great move: ${san}`;
        break;
      case 'best':
        title = `Best move: ${san}`;
        break;
      case 'excellent':
        title = `Excellent: ${san}`;
        break;
      case 'forced':
        title = `Forced move: ${san}`;
        break;
      default:
        title = `Good move: ${san}`;
        break;
    }
  }

  let whatIf: string;
  if (isBad) {
    if (betterMoveSan) {
      const linePart = sequenceText ? `The future line runs ${sequenceText}.` : '';
      if (mateIn !== null) {
        whatIf = `If you had played ${betterMoveSan} instead, you would have had a forced checkmate in ${mateIn}. ${linePart} Instead ${san} leaves you ${positionVerdict(evalAfter, color)}.`;
      } else if (endsInMate) {
        whatIf = `If you had played ${betterMoveSan} instead, look at this sequence: ${sequenceText || betterMoveSan}. It finishes with checkmate — you could have won on the spot! Instead ${san} leaves you ${positionVerdict(evalAfter, color)}.`;
      } else {
        whatIf = `If you had played ${betterMoveSan} instead, the game could have continued ${sequenceText || betterMoveSan}. That would have left you ${positionVerdict(evalBefore, color)} (${evalBeforeText} for you) instead of ${positionVerdict(evalAfter, color)} (${evalAfterText}).`;
      }
    } else {
      whatIf = `There was a better idea in this position. ${san} leaves you ${positionVerdict(evalAfter, color)} instead of ${positionVerdict(evalBefore, color)}.`;
    }
  } else if (betterMoveSan) {
    whatIf =
      mateIn !== null
        ? `Keep going! The coach’s line is ${sequenceText || betterMoveSan}, which starts a forced mate in ${mateIn}.`
        : `The coach’s preferred line is ${sequenceText || betterMoveSan}, keeping you ${positionVerdict(evalBefore, color)} (${evalBeforeText} for you).`;
  } else {
    whatIf = `You are ${positionVerdict(evalAfter, color)} after ${san} (${evalAfterText} for you).`;
  }

  return {
    classification: outcome.classification,
    label: meta.label,
    isBad,
    title,
    roast,
    explanation: outcome.explanation,
    betterMoveSan,
    betterMoveUci,
    sequenceSan,
    sequenceText,
    whatIf,
    evalBefore,
    evalAfter,
    evalBeforeText,
    evalAfterText,
    mateIn,
    endsInMate,
  };
}
