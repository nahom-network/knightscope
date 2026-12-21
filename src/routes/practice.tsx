import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Check,
  CheckCircle2,
  ChevronRight,
  Eye,
  Lightbulb,
  LoaderCircle,
  RotateCcw,
  Sparkles,
  Star,
  Target,
  Trophy,
  XCircle,
} from 'lucide-react';
import { Chess } from 'chess.js';
import * as React from 'react';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { MoveClassIcon } from '@/components/analysis/move-class-icon';
import { PlayerBar } from '@/components/analysis/player-bar';
import { Chessboard, type BoardMove } from '@/components/chessboard/chessboard';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { CandidateLines } from '@/components/analysis/candidate-lines';
import { MOVE_CLASS_META } from '@/features/game-analysis/classify';
import { evalForColor, evalToCp, formatEvalShort, whiteEvalFromUci } from '@/features/game-analysis/evaluation';
import type { MoveAnalysis, WhiteEval } from '@/features/game-analysis/types';
import { useGameAnalysis } from '@/features/game-analysis/use-game-analysis';
import { useLiveEvaluation } from '@/features/engine/engine-hooks';
import { parseUciMove } from '@/features/engine/types';
import { useSettings } from '@/features/settings/settings-context';
import { gameDisplayInfo } from '@/lib/chess/game';
import { isLightSquare, parseFenBoard, pieceImageSrc, squareToDisplay, type Orientation } from '@/lib/chess/board';
import { applyUciMove, moveToUci } from '@/lib/chess/moves';
import { playMoveSound } from '@/lib/chess/sounds';
import { cn } from '@/lib/utils';

interface TrainingPosition {
  index: number;
  move: MoveAnalysis;
  beforeFen: string;
  beforeWhiteEval: MoveAnalysis['evalBefore'];
  bestLine: MoveAnalysis['bestLine'];
}

type Outcome = 'solving' | 'evaluating' | 'failed' | 'solved' | 'revealed';

interface Attempt {
  fen: string;
  san: string;
  uci: string;
  from: string;
  to: string;
}

interface PracticeHistory {
  solved: number[];
  firstTry: number[];
  revealed: number[];
}

function storageKey(gameId: string): string {
  return `knightscope:practice:v1:${gameId}`;
}

function loadHistory(gameId: string): PracticeHistory {
  try {
    const raw = window.localStorage.getItem(storageKey(gameId));
    if (!raw) return { solved: [], firstTry: [], revealed: [] };
    const parsed = JSON.parse(raw) as Partial<PracticeHistory>;
    const clean = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is number => Number.isInteger(item)) : []);
    return { solved: [...new Set(clean(parsed.solved))], firstTry: [...new Set(clean(parsed.firstTry))], revealed: [...new Set(clean(parsed.revealed))] };
  } catch {
    return { solved: [], firstTry: [], revealed: [] };
  }
}

function saveHistory(gameId: string, history: PracticeHistory): void {
  try {
    window.localStorage.setItem(storageKey(gameId), JSON.stringify(history));
  } catch {
    // Practice still works for this session when localStorage is unavailable.
  }
}

function buildTrainingPositions(moves: MoveAnalysis[]): TrainingPosition[] {
  const priority = (move: MoveAnalysis) =>
    move.cpLoss * 0.55 + move.winProbDrop * 22 + (move.classification === 'blunder' ? 120 : 0);
  const severe = moves.filter(
    (move) =>
      Boolean(move.bestMoveUci) &&
      ['blunder', 'mistake', 'missed_win', 'missed_opportunity'].includes(move.classification),
  );
  let chosen = [...severe].sort((a, b) => priority(b) - priority(a)).slice(0, 12);
  if (chosen.length === 0) {
    chosen = moves
      .filter((move) => Boolean(move.bestMoveUci) && move.classification === 'inaccuracy' && move.cpLoss >= 50)
      .sort((a, b) => priority(b) - priority(a))
      .slice(0, 4);
  }
  const seen = new Set<string>();
  const unique: MoveAnalysis[] = [];
  for (const move of chosen) {
    if (seen.has(move.fenBefore)) continue;
    seen.add(move.fenBefore);
    unique.push(move);
  }
  return unique
    .sort((a, b) => a.ply - b.ply)
    .map((move, index) => ({
      index,
      move,
      beforeFen: move.fenBefore,
      beforeWhiteEval: move.evalBefore,
      bestLine: move.bestLine,
    }));
}

function sideName(color: 'w' | 'b'): string {
  return color === 'w' ? 'White' : 'Black';
}

function MiniResultBoard({ fen, bestMoveUci }: { fen: string; bestMoveUci: string | null }) {
  const grid = React.useMemo(() => parseFenBoard(fen), [fen]);
  const arrow = React.useMemo(() => {
    if (!bestMoveUci || bestMoveUci.length < 4) return null;
    const from = squareToDisplay(bestMoveUci.slice(0, 2), 'white');
    const to = squareToDisplay(bestMoveUci.slice(2, 4), 'white');
    return { x1: from.col + 0.5, y1: from.row + 0.5, x2: to.col + 0.5, y2: to.row + 0.5 };
  }, [bestMoveUci]);
  const dx = arrow ? arrow.x2 - arrow.x1 : 0;
  const dy = arrow ? arrow.y2 - arrow.y1 : 0;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  return (
    <div className="relative aspect-square w-full overflow-hidden rounded-xl shadow-board" aria-hidden="true">
      <div className="grid h-full w-full grid-cols-8 grid-rows-8">
        {Array.from({ length: 8 }).flatMap((_, row) =>
          Array.from({ length: 8 }).map((__, col) => {
            const piece = grid[row]?.[col] ?? null;
            const light = isLightSquare(`${String.fromCharCode(97 + col)}${8 - row}`);
            return (
              <div key={`${row}-${col}`} className={cn('relative flex items-center justify-center', light ? 'bg-[var(--board-light)]' : 'bg-[var(--board-dark)]')}>
                {piece && <img src={pieceImageSrc(piece)} alt="" className="size-[88%] object-contain drop-shadow-sm" />}
              </div>
            );
          }),
        )}
      </div>
      {arrow && (
        <svg viewBox="0 0 8 8" className="pointer-events-none absolute inset-0 size-full" preserveAspectRatio="none">
          <line x1={arrow.x1 + ux * 0.25} y1={arrow.y1 + uy * 0.25} x2={arrow.x2 - ux * 0.3} y2={arrow.y2 - uy * 0.3} stroke="#d7a63f" strokeWidth={0.16} strokeLinecap="round" />
          <polygon
            points={`${arrow.x2 - ux * 0.12},${arrow.y2 - uy * 0.12} ${arrow.x2 - ux * 0.42 - uy * 0.17},${arrow.y2 - uy * 0.42 + ux * 0.17} ${arrow.x2 - ux * 0.42 + uy * 0.17},${arrow.y2 - uy * 0.42 - ux * 0.17}`}
            fill="#d7a63f"
          />
        </svg>
      )}
    </div>
  );
}

export function PracticePage() {
  const { id } = useParams<{ id: string }>();
  const { engine: engineConfig, preferences } = useSettings();
  const { game, analysis, loading, loadError, isAnalyzing } = useGameAnalysis(id);
  const completed = analysis?.status === 'complete' ? analysis : null;
  const info = game ? gameDisplayInfo(game) : null;
  const positions = React.useMemo(() => buildTrainingPositions(completed?.moves ?? []), [completed?.moves]);

  const [currentIndex, setCurrentIndex] = React.useState(0);
  const [outcome, setOutcome] = React.useState<Outcome>('solving');
  const [attempt, setAttempt] = React.useState<Attempt | null>(null);
  const [attemptCount, setAttemptCount] = React.useState(0);
  const [attemptError, setAttemptError] = React.useState<string | null>(null);
  const [attemptResult, setAttemptResult] = React.useState<{ cpLoss: number; evalMover: number; evalWhite: WhiteEval; isTopMove: boolean } | null>(null);
  const [orientation, setOrientation] = React.useState<Orientation>('white');
  const [history, setHistory] = React.useState<PracticeHistory>({ solved: [], firstTry: [], revealed: [] });
  const [finished, setFinished] = React.useState(false);
  const problem = positions[currentIndex] ?? null;

  React.useEffect(() => {
    if (!id) return;
    setHistory(loadHistory(id));
    setCurrentIndex(0);
    setOutcome('solving');
    setAttempt(null);
    setAttemptCount(0);
    setAttemptResult(null);
    setAttemptError(null);
    setFinished(false);
  }, [id, completed?.completedAt]);

  React.useEffect(() => {
    if (problem) setOrientation(problem.move.color === 'w' ? 'white' : 'black');
  }, [problem]);

  const live = useLiveEvaluation(attempt?.fen ?? null, engineConfig, outcome === 'evaluating' && Boolean(attempt));

  const recordSolved = React.useCallback(
    (index: number, firstTry: boolean) => {
      setHistory((prev) => {
        if (prev.solved.includes(index)) return prev;
        const next: PracticeHistory = {
          solved: [...prev.solved, index],
          firstTry: firstTry ? [...new Set([...prev.firstTry, index])] : prev.firstTry,
          revealed: prev.revealed.filter((item) => item !== index),
        };
        if (id) saveHistory(id, next);
        return next;
      });
    },
    [id],
  );

  const recordRevealed = React.useCallback(
    (index: number) => {
      setHistory((prev) => {
        if (prev.revealed.includes(index) || prev.solved.includes(index)) return prev;
        const next = { ...prev, revealed: [...prev.revealed, index] };
        if (id) saveHistory(id, next);
        return next;
      });
    },
    [id],
  );

  // Evaluate the user's attempt once Stockfish reports on it.
  React.useEffect(() => {
    if (outcome !== 'evaluating' || !attempt || !problem) return;
    if (live.status === 'error') {
      setAttemptError(live.error ?? 'Stockfish could not evaluate that move.');
      setOutcome('failed');
      return;
    }
    if (live.status !== 'done' || !live.evaluation) return;
    const bestLine = live.evaluation.lines[0];
    if (!bestLine) {
      setAttemptError('Stockfish returned no evaluation for that move.');
      setOutcome('failed');
      return;
    }
    const attemptTurn = attempt.fen.trim().split(/\s+/)[1] === 'b' ? 'b' : 'w';
    const attemptWhite = whiteEvalFromUci(bestLine.scoreCp, bestLine.mate, attemptTurn);
    const attemptMover = evalToCp(evalForColor(attemptWhite, problem.move.color));
    const beforeMover = evalToCp(evalForColor(problem.beforeWhiteEval, problem.move.color));
    const loss = Math.max(0, Math.min(1000, beforeMover - attemptMover));
    const isTopMove = attempt.uci === problem.move.bestMoveUci;
    const good = isTopMove || loss <= 35;
    setAttemptResult({ cpLoss: loss, evalMover: attemptMover, evalWhite: attemptWhite, isTopMove });
    if (good) {
      recordSolved(problem.index, attemptCount <= 0);
      setOutcome('solved');
    } else {
      setOutcome('failed');
    }
  }, [outcome, attempt, problem, live.status, live.evaluation, live.error, attemptCount, recordSolved]);

  const resetPositionState = (nextIndex: number) => {
    setCurrentIndex(nextIndex);
    setOutcome('solving');
    setAttempt(null);
    setAttemptCount(0);
    setAttemptResult(null);
    setAttemptError(null);
    live.retry();
  };

  const handleBoardMove = (move: BoardMove) => {
    if (!problem || outcome !== 'solving') return;
    try {
      const chess = new Chess(problem.beforeFen);
      const applied = chess.move({ from: move.from, to: move.to, ...(move.promotion ? { promotion: move.promotion } : {}) });
      if (!applied) return;
      playMoveSound(problem.beforeFen, { from: move.from, to: move.to, ...(move.promotion ? { promotion: move.promotion } : {}) }, preferences.soundEnabled);
      setAttemptError(null);
      setAttemptResult(null);
      setAttempt({ fen: chess.fen(), san: applied.san, uci: moveToUci(applied), from: move.from, to: move.to });
      setAttemptCount((count) => count + 1);
      setOutcome('evaluating');
    } catch {
      // The board only sends legal moves; ignore any race.
    }
  };

  const tryAgain = () => {
    setAttempt(null);
    setOutcome('solving');
    setAttemptResult(null);
    setAttemptError(null);
    live.retry();
  };

  const revealSolution = () => {
    if (!problem) return;
    const best = problem.move.bestMoveUci ? parseUciMove(problem.move.bestMoveUci) : null;
    if (best) {
      playMoveSound(
        problem.beforeFen,
        { from: best.from, to: best.to, ...(best.promotion ? { promotion: best.promotion } : {}) },
        preferences.soundEnabled,
      );
    }
    recordRevealed(problem.index);
    setOutcome('revealed');
  };

  const goToNext = () => {
    if (currentIndex < positions.length - 1) {
      resetPositionState(currentIndex + 1);
    } else {
      const solvedOrSeen = new Set([...history.solved, ...history.revealed, ...(problem ? [problem.index] : [])]);
      const remaining = positions.filter((item) => !solvedOrSeen.has(item.index)).length;
      if (remaining === 0) {
        setFinished(true);
      } else {
        toast.info(`${remaining} position${remaining === 1 ? ' is' : 's are'} still open. Solve or reveal ${remaining === 1 ? 'it' : 'them'} from the list to finish the session.`);
      }
    }
  };

  const resetProgress = () => {
    if (!id) return;
    const empty: PracticeHistory = { solved: [], firstTry: [], revealed: [] };
    saveHistory(id, empty);
    setHistory(empty);
    setFinished(false);
    resetPositionState(0);
    toast.success('Practice progress reset');
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-[1240px] px-4 py-8 sm:px-6 lg:px-8">
        <Skeleton className="h-4 w-44" />
        <Skeleton className="mt-4 h-24 w-full rounded-3xl" />
        <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          <Skeleton className="aspect-square w-full max-w-[620px] rounded-[18px]" />
          <Skeleton className="h-[430px] w-full rounded-2xl" />
        </div>
      </div>
    );
  }

  if (loadError || !game || !info) {
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center px-4 py-24 text-center sm:px-6">
        <span className="flex size-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
          <AlertCircle className="size-7" />
        </span>
        <h1 className="mt-5 font-display text-3xl font-semibold tracking-tight">Practice isn’t available for this game</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{loadError ?? 'The game is not saved in this browser.'}</p>
        <div className="mt-6 flex gap-2">
          <Button asChild><Link to="/games">My games</Link></Button>
          <Button asChild variant="outline"><Link to="/analyze">Import a game</Link></Button>
        </div>
      </div>
    );
  }

  if (!completed) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center sm:px-6">
        <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-gold/15 text-[#9a712e] dark:text-gold">
          {isAnalyzing ? <LoaderCircle className="size-7 animate-spin" /> : <Target className="size-7" />}
        </span>
        <h1 className="mt-5 font-display text-3xl font-semibold tracking-tight">Practice needs a finished review first</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          KnightScope builds your training positions from the mistakes in the full game review. Finish the review for {info.white} vs {info.black}, then come back to solve them.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button asChild size="lg"><Link to={`/analysis/${game.id}?autostart=1`}>Analyze this game</Link></Button>
          <Button asChild size="lg" variant="outline"><Link to={`/review/${game.id}`}>Open review</Link></Button>
        </div>
      </div>
    );
  }

  const solvedSet = new Set(history.solved);
  const revealedSet = new Set(history.revealed);
  const firstTrySet = new Set(history.firstTry);
  const solvedCount = positions.filter((item) => solvedSet.has(item.index)).length;
  const firstTryCount = positions.filter((item) => firstTrySet.has(item.index)).length;
  const coveredCount = positions.filter((item) => solvedSet.has(item.index) || revealedSet.has(item.index)).length;
  const percent = positions.length > 0 ? (solvedCount / positions.length) * 100 : 0;

  const header = (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-1.5 text-[0.74rem] font-semibold text-muted-foreground">
        <Link to={`/review/${game.id}`} className="inline-flex items-center gap-1 rounded-md px-1 py-0.5 transition-colors hover:text-foreground">
          <ArrowLeft className="size-3.5" />
          Full review
        </Link>
        <span className="text-muted-foreground/40">/</span>
        <span>Practice your mistakes</span>
      </div>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-[0.66rem] font-bold uppercase tracking-[0.18em] text-primary">Practice your mistakes</p>
          <h1 className="mt-2 font-display text-[clamp(2rem,4.6vw,3.35rem)] font-semibold leading-[1.02] tracking-[-0.035em]">
            Find the move you missed.
          </h1>
          <p className="mt-2.5 max-w-2xl text-[0.93rem] leading-relaxed text-muted-foreground">
            {info.white} vs {info.black} · {info.resultLabel}. Each position comes from a moment where the evaluation slipped. The engine’s best move stays hidden until you have tried.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button asChild variant="outline" size="sm" className="h-9 bg-card">
            <Link to={`/analysis/${game.id}`}>Analysis board</Link>
          </Button>
          <Button asChild variant="outline" size="sm" className="h-9 bg-card">
            <Link to="/games">My games</Link>
          </Button>
        </div>
      </div>
    </div>
  );

  if (positions.length === 0 || !problem) {
    return (
      <div className="mx-auto max-w-[1240px] px-4 pb-16 pt-6 sm:px-6 lg:px-8">
        {header}
        <div className="mx-auto mt-10 max-w-xl rounded-[1.75rem] border border-border/80 bg-card p-8 text-center shadow-soft">
          <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <CheckCircle2 className="size-7" />
          </span>
          <h2 className="mt-5 font-display text-2xl font-semibold tracking-tight">No training positions in this game</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {completed.moves.length === 0
              ? 'This study has no moves to practice.'
              : 'KnightScope found no mistake-level errors (or clear missed opportunities) to turn into exercises. That is a good sign — enjoy the clean scoresheet!'}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button asChild><Link to={`/review/${game.id}`}>Read the full review</Link></Button>
            <Button asChild variant="outline"><Link to="/analyze">Analyze another game</Link></Button>
          </div>
        </div>
      </div>
    );
  }

  const move = problem.move;
  const meta = MOVE_CLASS_META[move.classification];
  const solutionFen = move.bestMoveUci ? (applyUciMove(problem.beforeFen, move.bestMoveUci) ?? move.fenAfter) : move.fenAfter;
  const boardFen = outcome === 'solving' || (outcome === 'failed' && !attempt) || outcome === 'evaluating' ? (attempt?.fen ?? problem.beforeFen) : outcome === 'revealed' ? solutionFen : (attempt?.fen ?? problem.beforeFen);
  const boardLastMove = outcome === 'solving' ? null : outcome === 'revealed' && move.bestMoveUci ? { from: move.bestMoveUci.slice(0, 2), to: move.bestMoveUci.slice(2, 4) } : attempt ? { from: attempt.from, to: attempt.to } : null;
  const sideToMoveColor = move.color;
  const bottomPlayer = sideToMoveColor === 'w' ? { name: info.white, rating: info.whiteElo, color: 'w' as const } : { name: info.black, rating: info.blackElo, color: 'b' as const };
  const topPlayer = sideToMoveColor === 'w' ? { name: info.black, rating: info.blackElo, color: 'b' as const } : { name: info.white, rating: info.whiteElo, color: 'w' as const };
  const lastProblem = currentIndex === positions.length - 1;
  const movePrefix = `${move.moveNumber}${move.color === 'w' ? '.' : '…'}`;
  const allCovered = coveredCount === positions.length;
  const currentCovered = solvedSet.has(problem.index) || revealedSet.has(problem.index);

  return (
    <div className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[420px] bg-[radial-gradient(ellipse_at_top,rgba(23,105,76,0.11),transparent_68%)]" aria-hidden="true" />
      <div className="mx-auto max-w-[1240px] px-4 pb-16 pt-6 sm:px-6 lg:px-8 lg:pb-24">
        {header}

        {finished && allCovered && (
          <div className="mt-6 flex flex-col gap-4 rounded-[1.5rem] border border-gold/35 bg-gradient-to-r from-gold/14 via-card to-primary/8 p-5 shadow-soft sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div className="flex items-start gap-3.5">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-gold/20 text-[#8b6526] dark:text-gold">
                <Trophy className="size-5" />
              </span>
              <div>
                <p className="text-[0.64rem] font-bold uppercase tracking-[0.15em] text-primary">Session complete</p>
                <h2 className="mt-1 font-display text-[1.6rem] font-semibold leading-tight tracking-tight">
                  You solved {solvedCount} of {positions.length} positions{solvedCount > 0 ? ` — ${firstTryCount} on the first try.` : '.'}
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                  Revisit any position from the list, or return to the review to see how these moments shaped the game.
                </p>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={resetProgress} className="bg-card">
                <RotateCcw className="size-3.5" />
                Practice again
              </Button>
              <Button asChild size="sm">
                <Link to={`/review/${game.id}`}>Back to review</Link>
              </Button>
            </div>
          </div>
        )}

        <div className="mt-6 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          {/* Trainer */}
          <section className="min-w-0 rounded-[1.5rem] border border-border/80 bg-card p-3 shadow-soft sm:p-4" aria-label="Training board">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 px-1">
              <div>
                <p className="text-[0.62rem] font-bold uppercase tracking-[0.15em] text-primary">
                  Position {currentIndex + 1} of {positions.length}
                </p>
                <h2 className="mt-0.5 font-display text-xl font-semibold leading-tight tracking-tight">
                  {sideName(move.color)} to move · find a better move than {movePrefix} {move.san}
                </h2>
              </div>
              <div className="flex items-center gap-1.5">
                {currentCovered && (
                  <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[0.64rem] font-bold', solvedSet.has(problem.index) ? 'bg-primary/12 text-primary' : 'bg-gold/15 text-[#8b6526] dark:text-gold')}>
                    {solvedSet.has(problem.index) ? <Check className="size-3" strokeWidth={3} /> : <Eye className="size-3" />}
                    {solvedSet.has(problem.index) ? 'Solved before' : 'Solution seen'}
                  </span>
                )}
                <Button type="button" variant="ghost" size="icon-sm" onClick={() => setOrientation((value) => (value === 'white' ? 'black' : 'white'))} aria-label="Flip board" title="Flip board">
                  <ArrowUpDown className="size-4" />
                </Button>
              </div>
            </div>

            <div className="mx-auto w-full max-w-[620px]">
              <PlayerBar name={topPlayer.name} rating={topPlayer.rating} color={topPlayer.color} className="mb-1.5" />
              <Chessboard
                fen={boardFen}
                orientation={orientation}
                interactive={outcome === 'solving'}
                onMove={handleBoardMove}
                lastMove={boardLastMove}
                bestMoveUci={outcome === 'revealed' ? move.bestMoveUci : null}
                boardLabel={`Practice position ${currentIndex + 1}. ${outcome === 'solving' ? 'Find a better move.' : 'Review the result.'}`}
              />
              <PlayerBar
                name={bottomPlayer.name}
                rating={bottomPlayer.rating}
                color={bottomPlayer.color}
                active={outcome === 'solving'}
                className="mt-1.5"
              />
            </div>

            {/* Feedback */}
            <div className="mt-4">
              {outcome === 'solving' && (
                <div className="rounded-2xl border border-border/80 bg-elevated/55 p-4 sm:p-5">
                  <div className="flex items-start gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <Target className="size-4.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[0.95rem] font-bold">Your turn: find the stronger move.</h3>
                      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                        In the game, {sideName(move.color)} played <span className="font-mono font-bold text-foreground">{movePrefix} {move.san}</span>, classified as{' '}
                        <span className="inline-flex items-center gap-1 font-semibold text-foreground">
                          <MoveClassIcon classification={move.classification} className="size-3.5" />
                          {meta.label.toLowerCase()}
                        </span>
                        . Move a piece on the board and Stockfish will evaluate your attempt locally. The best move is hidden until you solve it or ask to see it.
                      </p>
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <Button type="button" variant="outline" size="sm" onClick={revealSolution} className="bg-card">
                          <Lightbulb className="size-3.5 text-gold" />
                          I’m stuck — show the best move
                        </Button>
                        <span className="text-[0.7rem] text-muted-foreground">Revealing a solution does not count as a solve.</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {outcome === 'evaluating' && (
                <div className="rounded-2xl border border-primary/25 bg-primary/6 p-4 sm:p-5" role="status" aria-live="polite">
                  <div className="flex items-start gap-3">
                    <LoaderCircle className="mt-0.5 size-5 shrink-0 animate-spin text-primary" />
                    <div>
                      <h3 className="text-[0.95rem] font-bold">Stockfish is checking {attempt?.san}…</h3>
                      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                        {live.status === 'loading'
                          ? 'Warming up the local engine.'
                          : live.progress
                            ? `Searching locally · depth ${live.progress.depth}${live.progress.nodes ? ` · ${live.progress.nodes.toLocaleString('en-US')} nodes` : ''}`
                            : 'Evaluating your move on this device.'}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {outcome === 'failed' && (
                <div className="rounded-2xl border border-destructive/25 bg-destructive/7 p-4 sm:p-5" role="alert">
                  <div className="flex items-start gap-3">
                    <XCircle className="mt-0.5 size-5 shrink-0 text-destructive" />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[0.95rem] font-bold">{attemptError ? 'That move could not be evaluated' : `Not quite — ${attempt?.san ?? 'that move'} isn’t the improvement.`}</h3>
                      {attemptError ? (
                        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{attemptError}</p>
                      ) : attemptResult ? (
                        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                          You played <span className="font-mono font-bold text-foreground">{attempt?.san}</span>. It gives up{' '}
                          <span className="font-mono font-bold text-foreground">{attemptResult.cpLoss >= 1000 ? '1000+' : Math.round(attemptResult.cpLoss)} centipawns</span>{' '}
                          compared with the engine’s best move in this position and evaluates at{' '}
                          <span className="font-mono font-bold text-foreground">{formatEvalShort(attemptResult.evalWhite)}</span> (White’s perspective). There is a stronger move here — try again.
                        </p>
                      ) : null}
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button type="button" size="sm" onClick={tryAgain}>
                          <RotateCcw className="size-3.5" />
                          Try again
                        </Button>
                        <Button type="button" variant="outline" size="sm" onClick={revealSolution} className="bg-card">
                          <Lightbulb className="size-3.5 text-gold" />
                          Show the best move
                        </Button>
                      </div>
                      <p className="mt-2 text-[0.7rem] text-muted-foreground">Press Try again to reset the board to the original position.</p>
                    </div>
                  </div>
                </div>
              )}

              {(outcome === 'solved' || outcome === 'revealed') && (
                <div className={cn('rounded-2xl border p-4 sm:p-5', outcome === 'solved' ? 'border-primary/30 bg-primary/7' : 'border-gold/35 bg-gold/8')}>
                  <div className="flex items-start gap-3">
                    <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-xl', outcome === 'solved' ? 'bg-primary text-primary-foreground' : 'bg-gold/25 text-[#8b6526] dark:text-gold')}>
                      {outcome === 'solved' ? <Check className="size-5" strokeWidth={3} /> : <Lightbulb className="size-5" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-[0.98rem] font-bold">
                          {outcome === 'solved'
                            ? attemptResult?.isTopMove
                              ? 'Solved — that’s the engine’s top move!'
                              : 'Solved — that’s a strong alternative!'
                            : 'The engine’s choice'}
                        </h3>
                        {outcome === 'solved' && firstTrySet.has(problem.index) && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-gold/20 px-2 py-0.5 text-[0.62rem] font-bold text-[#8b6526] dark:text-gold">
                            <Star className="size-3 fill-current" />
                            First try
                          </span>
                        )}
                        {outcome === 'solved' && attemptCount > 1 && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-primary/12 px-2 py-0.5 text-[0.62rem] font-bold text-primary">
                            Solved on attempt {attemptCount}
                          </span>
                        )}
                      </div>

                      {outcome === 'solved' && attempt && attemptResult && (
                        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                          You played <span className="font-mono font-bold text-foreground">{attempt.san}</span>. The resulting position evaluates at{' '}
                          <span className="font-mono font-bold text-foreground">{formatEvalShort(attemptResult.evalWhite)}</span>{' '}
                          from White’s perspective — within {attemptResult.cpLoss >= 1000 ? '1000+' : Math.round(attemptResult.cpLoss)} centipawns of the engine’s best move
                          {attemptResult.isTopMove ? ' (exact match).' : '.'}
                        </p>
                      )}

                      <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,220px)_minmax(0,1fr)]">
                        <div>
                          <MiniResultBoard fen={solutionFen} bestMoveUci={move.bestMoveUci} />
                          <p className="mt-1.5 text-center text-[0.66rem] font-semibold text-muted-foreground">Gold arrow: engine’s top move</p>
                        </div>
                        <div className="min-w-0">
                          <p className="text-[0.64rem] font-bold uppercase tracking-[0.13em] text-muted-foreground">Engine’s move</p>
                          <p className="mt-1 flex flex-wrap items-baseline gap-2">
                            <span className="font-mono text-[1.15rem] font-bold text-foreground">{move.bestMoveSan}</span>
                            {move.bestLine && <span className="font-mono text-[0.8rem] font-bold text-primary">{formatEvalShort(move.bestLine.scoreWhite)}</span>}
                          </p>
                          {move.bestLine && move.bestLine.pvSan.length > 1 && (
                            <p className="mt-1.5 text-[0.8rem] leading-relaxed text-muted-foreground">
                              <span className="font-semibold text-foreground">Main line:</span> {move.bestLine.pvSan.slice(1).join(' ')}
                            </p>
                          )}
                          <div className="mt-3 rounded-xl border border-border/70 bg-card/80 p-3">
                            <p className="text-[0.62rem] font-bold uppercase tracking-[0.13em] text-muted-foreground">Why it’s better</p>
                            <p className="mt-1 text-[0.8rem] leading-relaxed text-muted-foreground">{move.explanation}</p>
                          </div>
                          <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[0.72rem] text-muted-foreground">
                            <span className="rounded-lg border border-border bg-card px-2 py-1 font-mono font-bold text-foreground">
                              In the game: {movePrefix} {move.san}
                            </span>
                            <span className="font-mono font-semibold">{formatEvalShort(move.evalBefore)} → {formatEvalShort(move.evalAfter)}</span>
                            <span className={cn('inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[0.64rem] font-bold', meta.chipClass)}>
                              <MoveClassIcon classification={move.classification} className="size-3" />
                              {meta.label}
                            </span>
                          </div>
                        </div>
                      </div>

                      {move.alternatives.length > 0 && (
                        <details className="group mt-3 rounded-xl border border-border/70 bg-card/70 px-3 py-2.5">
                          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-[0.76rem] font-bold text-foreground">
                            <span>Other engine candidates</span>
                            <ChevronRight className="size-3.5 text-muted-foreground transition-transform group-open:rotate-90" />
                          </summary>
                          <div className="mt-2.5">
                            <CandidateLines
                              lines={[move.bestLine, ...move.alternatives].filter((line): line is NonNullable<typeof line> => Boolean(line))}
                              compact
                            />
                          </div>
                        </details>
                      )}

                      <div className="mt-4 flex flex-wrap items-center gap-2">
                        <Button type="button" onClick={goToNext}>
                          {lastProblem ? 'Finish session' : 'Next position'}
                          <ArrowRight className="size-4" />
                        </Button>
                        {outcome === 'revealed' && (
                          <Button type="button" variant="outline" onClick={tryAgain} className="bg-card">
                            <RotateCcw className="size-3.5" />
                            Try it yourself
                          </Button>
                        )}
                        {solvedSet.has(problem.index) && outcome === 'revealed' && (
                          <span className="text-[0.7rem] text-muted-foreground">You already solved this one — it stays counted.</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Sidebar */}
          <aside className="min-w-0 space-y-4">
            <section className="rounded-[1.5rem] border border-border/80 bg-card p-5 shadow-soft" aria-label="Practice score">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[0.64rem] font-bold uppercase tracking-[0.15em] text-muted-foreground">Your score</p>
                  <p className="mt-1.5 font-display text-[2.6rem] font-semibold leading-none tracking-tight">
                    {solvedCount}<span className="text-[1.5rem] text-muted-foreground"> / {positions.length}</span>
                  </p>
                  <p className="mt-1 text-[0.78rem] text-muted-foreground">positions solved</p>
                </div>
                <span className="flex size-11 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <Trophy className="size-5" />
                </span>
              </div>
              <div className="mt-4">
                <div className="mb-1.5 flex items-center justify-between text-[0.68rem] font-semibold text-muted-foreground">
                  <span>Progress</span>
                  <span>{Math.round(percent)}%</span>
                </div>
                <Progress value={percent} label="Positions solved" />
              </div>
              <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl border border-border/70 bg-elevated/55 px-2 py-2.5">
                  <dt className="text-[0.6rem] font-semibold text-muted-foreground">First try</dt>
                  <dd className="mt-0.5 font-mono text-base font-bold text-primary">{firstTryCount}</dd>
                </div>
                <div className="rounded-xl border border-border/70 bg-elevated/55 px-2 py-2.5">
                  <dt className="text-[0.6rem] font-semibold text-muted-foreground">After retry</dt>
                  <dd className="mt-0.5 font-mono text-base font-bold text-foreground">{Math.max(0, solvedCount - firstTryCount)}</dd>
                </div>
                <div className="rounded-xl border border-border/70 bg-elevated/55 px-2 py-2.5">
                  <dt className="text-[0.6rem] font-semibold text-muted-foreground">Solutions seen</dt>
                  <dd className="mt-0.5 font-mono text-base font-bold text-foreground">{revealedSet.size}</dd>
                </div>
              </dl>
              <div className="mt-4 flex items-center justify-between gap-2">
                <p className="text-[0.7rem] leading-relaxed text-muted-foreground">Progress is saved in this browser for this game.</p>
                <button
                  type="button"
                  onClick={resetProgress}
                  disabled={history.solved.length === 0 && history.revealed.length === 0 && history.firstTry.length === 0}
                  className="inline-flex shrink-0 items-center gap-1 text-[0.72rem] font-semibold text-muted-foreground underline-offset-4 hover:text-foreground hover:underline disabled:opacity-40"
                >
                  <RotateCcw className="size-3" />
                  Reset
                </button>
              </div>
            </section>

            <section className="rounded-[1.5rem] border border-border/80 bg-card p-4 shadow-soft" aria-label="Training positions">
              <div className="mb-2 flex items-center justify-between gap-2 px-1">
                <h2 className="text-sm font-bold">Training positions</h2>
                <span className="text-[0.66rem] font-semibold text-muted-foreground">{coveredCount} of {positions.length} seen</span>
              </div>
              <ol className="space-y-1.5">
                {positions.map((item) => {
                  const solved = solvedSet.has(item.index);
                  const seen = revealedSet.has(item.index);
                  const active = item.index === currentIndex;
                  const m = MOVE_CLASS_META[item.move.classification];
                  const prefix = `${item.move.moveNumber}${item.move.color === 'w' ? '.' : '…'}`;
                  return (
                    <li key={item.index}>
                      <button
                        type="button"
                        onClick={() => resetPositionState(item.index)}
                        aria-current={active ? 'true' : undefined}
                        className={cn(
                          'flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          active ? 'border-primary/45 bg-primary/8' : 'border-transparent hover:bg-secondary/60',
                        )}
                      >
                        <span
                          className={cn(
                            'flex size-7 shrink-0 items-center justify-center rounded-lg font-mono text-[0.7rem] font-bold',
                            solved ? 'bg-primary text-primary-foreground' : seen ? 'bg-gold/25 text-[#8b6526] dark:text-gold' : active ? 'bg-foreground text-background' : 'bg-secondary text-muted-foreground',
                          )}
                        >
                          {solved ? <Check className="size-3.5" strokeWidth={3} /> : seen ? <Eye className="size-3.5" /> : item.index + 1}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-mono text-[0.8rem] font-bold text-foreground">
                            {prefix} {item.move.san}
                          </span>
                          <span className="mt-0.5 flex items-center gap-1 truncate text-[0.68rem] text-muted-foreground">
                            <MoveClassIcon classification={item.move.classification} className="size-3" />
                            {sideName(item.move.color)} · {m.label} · {item.move.cpLoss >= 1000 ? '1000+' : Math.round(item.move.cpLoss)} cp lost
                          </span>
                        </span>
                        {firstTrySet.has(item.index) && <Star className="size-3.5 shrink-0 fill-gold text-gold" aria-label="Solved on the first try" />}
                        <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/50" />
                      </button>
                    </li>
                  );
                })}
              </ol>
              <div className="mt-3 flex items-center gap-2 rounded-xl border border-border/70 bg-elevated/50 px-3 py-2.5 text-[0.7rem] leading-relaxed text-muted-foreground">
                <Sparkles className="size-3.5 shrink-0 text-gold" />
                Positions are ordered as they occurred in the game. Each attempt is evaluated by Stockfish on this device.
              </div>
            </section>

            <section className="rounded-[1.5rem] border border-border/80 bg-elevated/50 p-4 text-[0.75rem] leading-relaxed text-muted-foreground">
              <p className="font-bold text-foreground">What counts as solved?</p>
              <p className="mt-1">
                Playing the engine’s top move, or any move that keeps within 35 centipawns of it. There is often more than one good way to play a position.
              </p>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}

