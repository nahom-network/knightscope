import { Chess, type Square } from 'chess.js';
import { MOVE_CLASS_META } from '@/features/game-analysis/classify';
import { formatEvalShort } from '@/features/game-analysis/evaluation';
import type { AnalysisRecord, MoveAnalysis, MoveClass, OpeningInfo, WhiteEval } from '@/features/game-analysis/types';

export type CoachTone = 'lesson' | 'positive' | 'neutral' | 'caution' | 'critical';

export interface CoachLesson {
  tone: CoachTone;
  badge: string;
  /** Move classification when this lesson is about a classified move. */
  moveClass: MoveClass | null;
  title: string;
  concept: string;
  summary: string;
  cues: string[];
  question: string | null;
  answer: string | null;
  nextStep: string;
}

export interface CoachLessonInput {
  move: MoveAnalysis | null;
  ply: number;
  total: number;
  fenBefore?: string | null;
  fenAfter?: string | null;
  bestMoveUci?: string | null;
  bestMoveSan?: string | null;
  opening?: OpeningInfo | null;
  evalAfter?: WhiteEval | null;
  inVariation?: boolean;
}

export interface CoachGameNotes {
  opening: { title: string; body: string };
  strength: { title: string; body: string };
  focus: { title: string; body: string };
}

const POSITIVE_CLASSES: ReadonlySet<MoveAnalysis['classification']> = new Set(['brilliant', 'great', 'best', 'excellent']);
const CRITICAL_CLASSES: ReadonlySet<MoveAnalysis['classification']> = new Set([
  'mistake',
  'blunder',
  'missed_win',
  'missed_opportunity',
]);

function sideName(color: 'w' | 'b'): string {
  return color === 'w' ? 'White' : 'Black';
}

function pieceCount(fen: string | null | undefined): number {
  if (!fen) return 32;
  try {
    const chess = new Chess(fen);
    return chess.board().flat().filter(Boolean).length;
  } catch {
    return 32;
  }
}

function phaseConcept(ply: number, fenAfter: string | null | undefined): string {
  if (pieceCount(fenAfter) <= 12) return 'Endgame technique';
  if (ply <= 12) return 'Opening principles';
  return 'Middlegame planning';
}

function isBackRank(square: string | undefined, color: 'w' | 'b'): boolean {
  if (!square) return false;
  return color === 'w' ? square[1] === '1' : square[1] === '8';
}

interface MoveFeatures {
  pieceType: string | null;
  fromSquare: string | null;
  toSquare: string | null;
  isCastle: boolean;
  isCapture: boolean;
  isCheck: boolean;
  isMate: boolean;
  isPromotion: boolean;
  phase: string;
}

function extractFeatures(move: MoveAnalysis, fenBefore: string | null | undefined): MoveFeatures {
  const san = move.san;
  const fromSquare = move.uci.slice(0, 2);
  const toSquare = move.uci.slice(2, 4);
  let pieceType: string | null = null;
  if (fenBefore) {
    try {
      const chess = new Chess(fenBefore);
      pieceType = chess.get(fromSquare as Square)?.type ?? null;
    } catch {
      pieceType = null;
    }
  }
  return {
    pieceType,
    fromSquare,
    toSquare,
    isCastle: /^O-O/.test(san),
    isCapture: san.includes('x'),
    isCheck: san.includes('+') || san.includes('#'),
    isMate: san.includes('#'),
    isPromotion: san.includes('='),
    phase: phaseConcept(move.ply, move.fenAfter),
  };
}

function conceptForMove(move: MoveAnalysis, features: MoveFeatures): string {
  if (move.classification === 'brilliant' || move.tags.includes('sacrifice')) return 'Sacrifice & calculation';
  if (features.isMate || features.isCheck) return 'Tactics: checks & mate';
  if (features.isCapture) return 'Tactics: material';
  if (features.isCastle) return 'King safety';
  if (features.isPromotion) return 'Pawns & promotion';
  if (move.classification === 'inaccuracy' || CRITICAL_CLASSES.has(move.classification)) return 'Calculation & blunder check';
  if (features.pieceType === 'p' && (features.fromSquare?.[0] === 'd' || features.fromSquare?.[0] === 'e')) return 'Centre control';
  if (features.pieceType && features.pieceType !== 'p' && features.pieceType !== 'k' && isBackRank(features.fromSquare ?? undefined, move.color)) {
    return 'Piece development';
  }
  return features.phase;
}

function buildCues(move: MoveAnalysis, features: MoveFeatures, tone: CoachTone): string[] {
  const cues: string[] = [];
  if (features.isMate) {
    cues.push('This is checkmate — the opposing king has no legal escape.');
  } else if (features.isCheck) {
    cues.push('The move gives check, forcing the opponent to answer the threat to their king immediately.');
  }
  if (features.isCapture) {
    cues.push('A capture changes the material balance; always check whether a recapture or tactical follow-up is available.');
  }
  if (features.isCastle) {
    cues.push('Castling moves the king to safety and connects the rooks, so they can work together.');
  }
  if (features.isPromotion) {
    cues.push('Promoting turns a pawn into a new piece — usually a queen, unless a knight creates a special fork or check.');
  }
  if (features.pieceType && features.pieceType !== 'p' && features.pieceType !== 'k' && isBackRank(features.fromSquare ?? undefined, move.color)) {
    cues.push('The piece leaves the back rank, becoming active while clearing space for the rook or king.');
  }
  if (features.pieceType === 'p' && (features.fromSquare?.[0] === 'd' || features.fromSquare?.[0] === 'e')) {
    cues.push('A central pawn move stakes a claim in the middle of the board and opens lines for your pieces.');
  }
  if (move.tags.includes('sacrifice')) {
    cues.push('Material is deliberately given up for activity or a forced tactical sequence — calculate the concrete line before trusting it.');
  }
  if (move.ply <= 10 && cues.length < 3) {
    cues.push('In the opening, aim to develop a new piece, control the centre, and castle before launching an attack.');
  }
  if (features.phase === 'Endgame technique' && cues.length < 3) {
    cues.push('With fewer pieces on the board, the king becomes an active fighting piece and passed pawns matter more.');
  }
  if (tone === 'critical' && move.bestMoveSan && cues.length < 3) {
    cues.push(`The engine preferred ${move.bestMoveSan}. Compare what that move does differently before moving on.`);
  }
  if (tone === 'critical' && cues.length < 3) {
    cues.push('Before committing to a move, scan for checks, captures and threats for both sides.');
  }
  if (cues.length === 0) {
    cues.push('Ask what your opponent’s best reply would be before committing to your plan.');
  }
  return cues.slice(0, 4);
}

function bestLineContinuation(move: MoveAnalysis): string {
  const pv = move.bestLine?.pvSan ?? [];
  if (pv.length <= 1) return '';
  return ` Stockfish’s main line continued ${pv.slice(1).join(' ')}.`;
}

export function buildCoachLesson(input: CoachLessonInput): CoachLesson {
  const { move, ply, total, fenBefore, fenAfter, bestMoveSan, opening, inVariation } = input;

  if (inVariation) {
    return {
      tone: 'lesson',
      badge: 'Exploring',
      moveClass: null,
      title: 'Love it — let’s test your idea!',
      concept: 'Calculation & exploration',
      summary:
        'Exploring a variation is exactly how strong players check their calculations. Don’t worry about the result yet: the original game stays untouched, so you can try ideas safely and compare them with what really happened.',
      cues: [
        'Tell yourself what your candidate move is trying to do: is it a check, a capture, a threat, or a defensive improvement?',
        'Right after you play it, guess your opponent’s best reply before extending the line.',
        'Use Undo or Back to game whenever you want to compare your idea with the real continuation.',
      ],
      question: 'What is the concrete goal of the move you are exploring?',
      answer: 'A good plan wins material, improves a badly placed piece, makes your king safer, or creates a specific threat your opponent has to answer.',
      nextStep: 'Keep building the line on the board, or press Back to game to compare with the real continuation.',
    };
  }

  if (!move) {
    if (ply === 0) {
      const namedOpening = opening && opening.name && opening.name !== 'Unknown opening';
      const openingText = namedOpening
        ? `This game is heading toward the ${opening.eco !== '—' ? `${opening.eco} ` : ''}${opening.name}${opening.variation ? ` (${opening.variation})` : ''}.`
        : 'This is the starting position, before either side has revealed their plan.';
      return {
        tone: 'lesson',
        badge: 'Start here',
        moveClass: null,
        title: namedOpening ? `Opening plan: ${opening.name}` : 'Let’s set the board before move one',
        concept: 'Opening principles',
        summary: `Welcome to the lesson! ${openingText} Instead of memorising moves, I’ll show you how both sides fight for the centre, develop their pieces and keep their kings safe — just like a coach sitting beside you.`,
        cues: [
          'Stake a claim in the centre with a pawn or piece — central control gives your pieces more squares.',
          'Develop knights and bishops before moving the same piece twice without a good reason.',
          'Castle early to tuck your king away and connect your rooks.',
        ],
        question: 'Quick check: what are the three classic goals of the opening?',
        answer: 'Control the centre, develop your minor pieces toward the centre, and castle your king to safety. Nail those three and you’ll be improving every game.',
        nextStep: total > 0 ? 'Press Play through the game at a comfortable speed, or click any move and I’ll talk you through it.' : 'Play a move on the board or import a game and we’ll start the lesson together.',
      };
    }

    const concept = phaseConcept(ply, fenAfter);
    return {
      tone: 'lesson',
      badge: 'Coach',
      moveClass: null,
      title: bestMoveSan ? `Let’s look for ${bestMoveSan}` : `Take a breath — let’s think about move ${Math.ceil(ply / 2)}`,
      concept,
      summary: bestMoveSan
        ? `I haven’t got a full grade for this move yet, but Stockfish is whispering that ${bestMoveSan} looks strong from the position before it. Before you peek, ask yourself what that move would improve.`
        : 'I don’t have a completed analysis for this move yet, but we can still train your chess brain together: look for checks, captures, threats and your worst-placed piece.',
      cues: [
        'Look at forcing moves first: checks, captures and direct threats.',
        'Then compare quieter moves that improve your worst-placed piece or keep your king safe.',
        'Before you commit, make sure no piece is left hanging and your opponent has no tactic.',
      ],
      question: bestMoveSan ? `Why do you think ${bestMoveSan} might be better than the move played?` : 'What would you check first in this position?',
      answer: bestMoveSan
        ? `Good eye — ${bestMoveSan} is Stockfish’s current top choice. Run the full-game review and I’ll give you the exact grade and explanation for the move played.`
        : 'Start with forcing moves, then check your opponent’s threats and your own weaknesses. That habit will save you a lot of games.',
      nextStep: 'Start or resume the full-game review and I’ll unlock the complete lesson for you.',
    };
  }

  const meta = MOVE_CLASS_META[move.classification];
  const features = extractFeatures(move, fenBefore);
  const concept = conceptForMove(move, features);
  const tone: CoachTone = POSITIVE_CLASSES.has(move.classification)
    ? 'positive'
    : CRITICAL_CLASSES.has(move.classification)
      ? 'critical'
      : move.classification === 'inaccuracy'
        ? 'caution'
        : 'neutral';
  const cues = buildCues(move, features, tone);
  const mover = sideName(move.color);
  const opponent = sideName(move.color === 'w' ? 'b' : 'w');

  if (tone === 'critical' || tone === 'caution') {
    const betterMove = move.bestMoveSan ?? bestMoveSan ?? null;
    const lossLabel = move.cpLoss >= 1000 ? '1000+' : `${Math.round(move.cpLoss)}`;
    const answer = betterMove
      ? `${betterMove} was the stronger choice. ${move.explanation}${bestLineContinuation(move)}`
      : `${move.explanation}${bestLineContinuation(move)}`;
    return {
      tone,
      badge: meta.label,
      moveClass: move.classification,
      title: tone === 'caution' ? `Almost — ${move.san} is a small slip` : `Let’s learn from ${move.san}`,
      concept,
      summary:
        tone === 'caution'
          ? `Nice try! ${move.san} is an inaccuracy — you let roughly ${lossLabel} centipawns slip (${formatEvalShort(move.evalBefore)} to ${formatEvalShort(move.evalAfter)} from White’s view). No panic: let’s spot the better idea together before I give it away.`
          : `Hmm, that one stings a little. ${move.san} is classified as ${meta.label.toLowerCase()} — it costs about ${lossLabel} centipawns (${formatEvalShort(move.evalBefore)} to ${formatEvalShort(move.evalAfter)} from White’s view). Don’t just move on: the best learning happens when you try to find ${mover}’s improvement yourself.`,
      cues,
      question: betterMove
        ? `Your turn: can you find ${mover}’s stronger move instead of ${move.san}?`
        : `Before we move on, what should ${mover} have checked before playing ${move.san}?`,
      answer,
      nextStep: `Try this exact position in Practice Your Mistakes, then replay the better idea. It is now ${opponent}’s turn to respond.`,
    };
  }

  if (tone === 'positive') {
    const topLine = move.bestMoveSan === move.san ? ' It also matches Stockfish’s top choice.' : '';
    return {
      tone,
      badge: meta.label,
      moveClass: move.classification,
      title: move.classification === 'brilliant' ? `Brilliant! ${move.san} is a stunner` : `Great move! Here’s why ${move.san} works`,
      concept,
      summary: `Excellent choice! ${move.san} is graded ${meta.label.toLowerCase()}. ${meta.description}${topLine} The evaluation stays healthy at ${formatEvalShort(move.evalAfter)} after the move.`,
      cues,
      question: `Before you move on — what makes ${move.san} such a strong choice here?`,
      answer: `Spot on. ${move.explanation}${bestLineContinuation(move)}`,
      nextStep: `Step forward and see how ${opponent} answers this idea, or peek at Stockfish’s line below.`,
    };
  }

  return {
    tone: 'neutral',
    badge: meta.label,
    moveClass: move.classification,
    title: `Nice and steady: understanding ${move.san}`,
    concept,
    summary: `This is a solid, sensible move. ${move.explanation} The evaluation stays around ${formatEvalShort(move.evalAfter)} — nothing flashy, just good chess.`,
    cues,
    question: `After ${move.san}, what should you check next?`,
    answer: `Look at ${opponent}’s forcing replies first — checks, captures and threats — then compare the engine’s main line to see the plan behind the move.`,
    nextStep: `Step forward and try to predict ${opponent}’s best response before you see it on the board.`,
  };
}

export function buildCoachGameNotes(analysis: AnalysisRecord): CoachGameNotes {
  const { opening, stats, criticalMoments } = analysis;
  const namedOpening = opening.name && opening.name !== 'Unknown opening';
  const openingBody = namedOpening
    ? `${opening.eco !== '—' ? `${opening.eco} · ` : ''}${opening.name}${opening.variation ? ` — ${opening.variation}` : ''}. Next time you reach this opening, compare both sides’ development and king safety in the first ten moves — that’s where games are won.`
    : 'No named opening was detected from the moves. That’s okay: focus on controlling the centre, developing your pieces and keeping your king safe in the early phase.';

  const countStrong = (counts: Partial<Record<MoveAnalysis['classification'], number>>) =>
    (counts.best ?? 0) + (counts.excellent ?? 0) + (counts.great ?? 0) + (counts.brilliant ?? 0);
  const whiteStrong = countStrong(stats.white.counts);
  const blackStrong = countStrong(stats.black.counts);
  const stronger = stats.white.accuracy >= stats.black.accuracy
    ? { name: 'White', stats: stats.white, strong: whiteStrong }
    : { name: 'Black', stats: stats.black, strong: blackStrong };
  const other = stronger.name === 'White' ? stats.black : stats.white;
  const strengthBody =
    stats.white.moves > 0 || stats.black.moves > 0
      ? `Great effort! ${stronger.name} finished with ${stronger.stats.accuracy.toFixed(1)}% accuracy and ${stronger.strong} top-tier move${stronger.strong === 1 ? '' : 's'}. The other side averaged ${other.averageCentipawnLoss.toFixed(0)} cp loss per move — pick one repeatable habit to improve instead of trying to fix everything at once.`
      : 'Not enough classified moves are stored yet to summarise strengths. Play through a full review and I’ll point out what went well.';

  const biggest = criticalMoments.find((moment) => moment.kind === 'biggest_blunder') ?? criticalMoments[0] ?? null;
  const focusBody = biggest
    ? `${biggest.moveNumber}${biggest.color === 'w' ? '.' : '…'} ${biggest.san}: ${biggest.description}${biggest.bestMoveSan ? ` Next time, look for ${biggest.bestMoveSan} in a similar position.` : ''}`
    : 'No major turning point was flagged in this game. Keep building the habit: review your quietest moves and ask whether each one improved a piece or weakened a square.';

  return {
    opening: { title: 'Opening lesson', body: openingBody },
    strength: { title: 'What went well', body: strengthBody },
    focus: { title: 'Focus for next game', body: focusBody },
  };
}
