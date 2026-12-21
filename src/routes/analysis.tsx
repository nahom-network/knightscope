import {
  Activity,
  AlertCircle,
  ArrowLeft,
  ArrowUpDown,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Copy,
  Download,
  Eraser,
  Eye,
  EyeOff,
  GitBranch,
  GraduationCap,
  ListVideo,
  Pause,
  Pencil,
  Play,
  Redo2,
  RotateCcw,
  Settings2,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Chess } from 'chess.js';
import * as React from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { CoachPanel } from '@/components/analysis/coach-panel';
import { EnginePanel, type EngineDisplay } from '@/components/analysis/engine-panel';
import { EngineSettingsPanel } from '@/components/analysis/engine-settings-panel';
import { MoveInsightCard } from '@/components/analysis/move-insight';
import { MoveList } from '@/components/analysis/move-list';
import { PlayerBar } from '@/components/analysis/player-bar';
import { ReviewControl } from '@/components/analysis/review-control';
import { Chessboard, type BoardMove } from '@/components/chessboard/chessboard';
import { EvalBar } from '@/components/evaluation/eval-bar';
import { EvaluationGraph } from '@/components/evaluation/evaluation-graph';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { buildCoachLesson } from '@/features/coach/coach';
import { buildGraphPoints } from '@/features/game-analysis/graph-data';
import { formatEvalShort, whiteEvalFromUci } from '@/features/game-analysis/evaluation';
import { cancelBatchAnalysis, useReviewRunnerState } from '@/features/game-analysis/review-runner';
import { useGameAnalysis } from '@/features/game-analysis/use-game-analysis';
import type { MoveAnalysis, PositionAnalysis, WhiteEval } from '@/features/game-analysis/types';
import { useLiveEvaluation } from '@/features/engine/engine-hooks';
import { PRESET_META } from '@/features/engine/config';
import { parseUciMove, type EngineEvaluation } from '@/features/engine/types';
import { detectOpening } from '@/features/openings/detect';
import { PLAYBACK_SPEEDS, playbackDelayMs } from '@/features/playback/playback';
import { useSettings } from '@/features/settings/settings-context';
import { gameDisplayInfo, gameStatusLabel, treeFromRecord, exportGamePgn, buildPgnFromMoves } from '@/lib/chess/game';
import { defaultBoardOrientation, gameStatusFromFen, type Orientation } from '@/lib/chess/board';
import { moveToUci } from '@/lib/chess/moves';
import { playMoveSound } from '@/lib/chess/sounds';
import { formatTimeControl, cn } from '@/lib/utils';

interface VariationMove {
  san: string;
  uci: string;
  from: string;
  to: string;
}

interface VariationState {
  basePly: number;
  moves: VariationMove[];
  fens: string[];
  cursor: number;
}

const ANNOTATION_COLORS = [
  { value: '#e6b450', label: 'Gold annotations' },
  { value: '#2fa37a', label: 'Green annotations' },
  { value: '#d96357', label: 'Red annotations' },
];

type MobileTab = 'moves' | 'engine' | 'review';

function positionFromEvaluation(evaluation: EngineEvaluation, fen: string, ply: number): PositionAnalysis {
  const turn = fen.trim().split(/\s+/)[1] === 'b' ? 'b' : 'w';
  const bestMoveUci = evaluation.bestMove && evaluation.bestMove !== '0000' ? evaluation.bestMove.toLowerCase() : null;
  let bestMoveSan: string | null = null;
  if (bestMoveUci) {
    try {
      const parsed = parseUciMove(bestMoveUci);
      const chess = new Chess(fen);
      const move = parsed ? chess.move(parsed) : null;
      bestMoveSan = move?.san ?? null;
    } catch {
      bestMoveSan = null;
    }
  }
  return {
    ply,
    fen,
    turn,
    depth: evaluation.depth,
    nodes: evaluation.nodes,
    nps: evaluation.nps,
    timeMs: evaluation.timeMs,
    lines: evaluation.lines,
    bestMoveUci,
    bestMoveSan,
    pass: 'live',
    analyzedAt: Date.now(),
  };
}

function evalFromPosition(position: PositionAnalysis | null): WhiteEval | null {
  const line = position?.lines[0];
  if (!position || !line) return null;
  return whiteEvalFromUci(line.scoreCp, line.mate, position.turn);
}

function sanitizeFilename(value: string): string {
  return value.replace(/[^a-z0-9_-]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'game';
}

async function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  document.execCommand('copy');
  document.body.removeChild(area);
}

function downloadText(filename: string, text: string, mime = 'application/x-chess-pgn') {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function AnalysisPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { engine: engineConfig, preferences, updatePreferences } = useSettings();
  const runner = useReviewRunnerState();
  const {
    game,
    analysis,
    loading,
    loadError,
    isAnalyzing,
    progress,
    engineDownload,
    engineError,
    canResume,
    startAnalysis,
    stopAnalysis,
  } = useGameAnalysis(id);

  const tree = React.useMemo(() => (game ? treeFromRecord(game) : null), [game]);
  const total = tree?.moves.length ?? 0;
  const hasMoves = total > 0;

  const [viewPly, setViewPly] = React.useState(0);
  const [variation, setVariation] = React.useState<VariationState | null>(null);
  const [orientation, setOrientation] = React.useState<Orientation>('white');
  const [playing, setPlaying] = React.useState(false);
  const [annotationMode, setAnnotationMode] = React.useState(false);
  const [annotationColor, setAnnotationColor] = React.useState(ANNOTATION_COLORS[0]!.value);
  const [clearAnnotationsToken, setClearAnnotationsToken] = React.useState(0);
  const [showHints, setShowHints] = React.useState(preferences.showEngineHints);
  const [liveOverride, setLiveOverride] = React.useState(false);
  const [mobileTab, setMobileTab] = React.useState<MobileTab>('moves');
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const autoStartedRef = React.useRef(false);
  const batchNavRef = React.useRef('');
  const batchDoneRef = React.useRef('');
  const batchTimerRef = React.useRef<number | null>(null);
  const detailsRef = React.useRef<HTMLDivElement>(null);
  const batchMode = searchParams.get('batch') === '1';

  const orientationGameRef = React.useRef<string | null>(null);

  // Reset navigation state whenever a different game is opened.
  React.useEffect(() => {
    const requestedPly = Number(searchParams.get('ply'));
    setViewPly(Number.isInteger(requestedPly) && requestedPly > 0 ? requestedPly : 0);
    setVariation(null);
    setPlaying(false);
    setAnnotationMode(false);
    setLiveOverride(false);
    setMobileTab('moves');
    orientationGameRef.current = null;
    autoStartedRef.current = false;
    batchNavRef.current = '';
    batchDoneRef.current = '';
  }, [id, searchParams]);

  React.useEffect(() => {
    setShowHints(preferences.showEngineHints);
  }, [preferences.showEngineHints]);

  // Put the analyzed player at the bottom of the board unless they flip it themselves.
  React.useEffect(() => {
    if (!game || game.id !== id || orientationGameRef.current === game.id) return;
    orientationGameRef.current = game.id;
    setOrientation(defaultBoardOrientation(game));
  }, [game, id]);

  React.useEffect(() => {
    if (tree && viewPly > tree.moves.length) setViewPly(tree.moves.length);
  }, [tree, viewPly]);
  const baseFen = variation ? (variation.fens[0] ?? tree?.fens[variation.basePly] ?? '') : (tree?.fens[viewPly] ?? tree?.fens[Math.min(viewPly, total)] ?? '');
  const currentFen = variation ? (variation.fens[variation.cursor] ?? baseFen) : baseFen;
  const status = React.useMemo(() => gameStatusFromFen(currentFen), [currentFen]);
  const storedPosition = !variation ? analysis?.positions[viewPly] : undefined;
  const shouldUseLive = Boolean(game) && Boolean(currentFen) && (variation !== null || !storedPosition || liveOverride);
  const live = useLiveEvaluation(currentFen || null, engineConfig, shouldUseLive);

  const livePosition = React.useMemo(
    () => (shouldUseLive && live.evaluation ? positionFromEvaluation(live.evaluation, currentFen, variation ? variation.basePly + variation.cursor : viewPly) : null),
    [shouldUseLive, live.evaluation, currentFen, variation, viewPly],
  );

  let displayPosition: PositionAnalysis | null = null;
  let displaySource: 'stored' | 'live' | 'none' = 'none';
  let pending = false;
  let pendingLabel: string | undefined;
  let liveError: string | null = null;

  if (shouldUseLive) {
    if (livePosition) {
      displayPosition = livePosition;
      displaySource = 'live';
    } else {
      pending = live.status === 'loading' || live.status === 'searching';
      pendingLabel =
        live.status === 'loading'
          ? 'Loading Stockfish WebAssembly…'
          : live.status === 'searching'
            ? 'Stockfish is calculating this position…'
            : 'Waiting for Stockfish…';
      if (live.status === 'error') liveError = live.error ?? 'Stockfish could not analyze this position.';
    }
  } else if (storedPosition) {
    displayPosition = storedPosition;
    displaySource = 'stored';
  }

  if (!displayPosition && !pending && !liveError && isAnalyzing) {
    pending = true;
    pendingLabel = 'Waiting for the review pass to reach this position…';
  }

  const currentEval = evalFromPosition(displayPosition);
  const evalPending = !currentEval && (pending || isAnalyzing);

  const engineDisplay: EngineDisplay = {
    fen: currentFen,
    position: displayPosition,
    source: displaySource,
    pending,
    pendingLabel,
    progress: shouldUseLive ? live.progress : null,
    download: engineDownload ?? live.download,
    engineInfo: live.engineInfo ?? analysis?.engine ?? null,
    error: shouldUseLive ? liveError : null,
    onRetry: shouldUseLive ? live.retry : undefined,
  };

  const activeByPly = React.useMemo(() => {
    const map: Record<number, MoveAnalysis> = {};
    for (const move of analysis?.moves ?? []) map[move.ply] = move;
    return map;
  }, [analysis?.moves]);

  const insightMove = variation ? null : (activeByPly[viewPly] ?? null);

  const opening = React.useMemo(() => {
    if (analysis?.opening) return analysis.opening;
    if (!tree || !game) return null;
    return detectOpening({
      uciMoves: tree.moves.map((move) => move.uci),
      sanMoves: tree.moves.map((move) => move.san),
      headerEco: game.eco ?? game.headers.ECO,
      headerOpening: game.opening ?? game.headers.Opening,
    });
  }, [analysis?.opening, tree, game]);

  const graphPoints = React.useMemo(
    () =>
      buildGraphPoints(
        analysis?.positions ?? {},
        analysis?.moves ?? [],
        (analysis?.criticalMoments ?? []).map((moment) => moment.ply),
        total,
      ),
    [analysis?.positions, analysis?.moves, analysis?.criticalMoments, total],
  );

  const coachLesson = React.useMemo(
    () =>
      buildCoachLesson({
        move: variation ? null : insightMove,
        ply: variation ? variation.basePly + variation.cursor : viewPly,
        total,
        fenBefore: variation ? variation.fens[Math.max(0, variation.cursor - 1)] : tree?.fens[Math.max(0, viewPly - 1)],
        fenAfter: currentFen,
        bestMoveUci: displayPosition?.bestMoveUci ?? null,
        bestMoveSan: displayPosition?.bestMoveSan ?? null,
        opening,
        evalAfter: currentEval,
        inVariation: Boolean(variation),
      }),
    [variation, insightMove, viewPly, total, tree, currentFen, displayPosition?.bestMoveUci, displayPosition?.bestMoveSan, opening, currentEval],
  );

  // Auto-start a review when arriving from a "Analyze" action.
  React.useEffect(() => {
    if (!game || loading || autoStartedRef.current) return;
    if (searchParams.get('autostart') !== '1' || !preferences.autoAnalyze) return;
    if (!hasMoves) {
      autoStartedRef.current = true;
      return;
    }
    if (
      analysis?.status === 'complete' ||
      isAnalyzing ||
      (batchMode && (runner.active?.gameId === game.id || runner.queue.some((entry) => entry.id === game.id)))
    ) {
      autoStartedRef.current = true;
      return;
    }
    autoStartedRef.current = true;
    void startAnalysis({ resume: canResume });
  }, [game, loading, searchParams, preferences.autoAnalyze, hasMoves, analysis?.status, isAnalyzing, canResume, startAnalysis, batchMode, runner.active?.gameId, runner.queue]);

  // Batch navigation is a convenience while you stay in the workspace; the runner itself
  // keeps analysing in the background even after you navigate to a review or coach lesson.
  const runnerActiveId = runner.active?.gameId ?? null;
  const runnerActiveTitle = runner.active?.title ?? '';
  const runnerNextId = runnerActiveId && runnerActiveId !== id ? runnerActiveId : runner.queue.find((entry) => entry.id !== id)?.id ?? null;
  const runnerNextTitle = runnerActiveId && runnerActiveId !== id ? runnerActiveTitle : runner.queue.find((entry) => entry.id !== id)?.title ?? '';
  const lastFinished = runner.lastFinished?.gameId === id ? runner.lastFinished : null;
  const lastFinishedAt = lastFinished?.at ?? null;

  React.useEffect(
    () => () => {
      if (batchTimerRef.current !== null) {
        window.clearTimeout(batchTimerRef.current);
        batchTimerRef.current = null;
      }
    },
    [id],
  );

  React.useEffect(() => {
    if (!batchMode || analysis?.status !== 'complete' || isAnalyzing) return;
    if (runnerNextId) {
      const key = `${id}:${runnerNextId}`;
      if (batchNavRef.current !== key) {
        batchNavRef.current = key;
        toast.info(`Up next: ${runnerNextTitle}`, { description: 'Background analysis continues while you browse or use Coach mode.' });
      }
      if (batchTimerRef.current === null) {
        batchTimerRef.current = window.setTimeout(() => {
          batchTimerRef.current = null;
          navigate(`/analysis/${runnerNextId}?autostart=1&batch=1`);
        }, 1400);
      }
      return;
    }
    if (lastFinishedAt) {
      const key = `${id}:${lastFinishedAt}`;
      if (batchDoneRef.current === key) return;
      batchDoneRef.current = key;
      if (lastFinished?.status === 'complete') {
        toast.success('Batch review complete', { description: 'Every queued game has been reviewed locally.' });
      }
    }
  }, [batchMode, analysis?.status, isAnalyzing, id, runnerNextId, runnerNextTitle, lastFinishedAt, lastFinished?.status, navigate]);

  // Pause autoplay when the tab is hidden; batch reviews keep running in the Worker.
  React.useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') setPlaying(false);
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  // Move sounds follow board navigation, autoplay and explored variations.
  const previousPlyRef = React.useRef(0);
  const previousGameRef = React.useRef(id);
  React.useEffect(() => {
    const gameChanged = previousGameRef.current !== id;
    previousGameRef.current = id;
    const previous = previousPlyRef.current;
    previousPlyRef.current = viewPly;
    if (gameChanged || !preferences.soundEnabled || variation || !tree || viewPly <= 0 || viewPly === previous) return;
    const move = tree.moves[viewPly - 1];
    const fenBefore = tree.fens[viewPly - 1];
    if (move && fenBefore) playMoveSound(fenBefore, move, true);
  }, [id, viewPly, variation, tree, preferences.soundEnabled]);

  const previousVariationRef = React.useRef('');
  React.useEffect(() => {
    const signature = variation ? `${variation.basePly}:${variation.moves.length}:${variation.cursor}` : '';
    const previous = previousVariationRef.current;
    previousVariationRef.current = signature;
    if (!variation || signature === previous || !preferences.soundEnabled) return;
    const cursor = variation.cursor;
    if (cursor <= 0) return;
    const move = variation.moves[cursor - 1];
    const fenBefore = variation.fens[cursor - 1];
    if (move && fenBefore) playMoveSound(fenBefore, move, true);
  }, [variation, preferences.soundEnabled]);

  // Auto-play through the main line at the chosen speed.
  React.useEffect(() => {
    if (!playing) return;
    if (variation || viewPly >= total) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => setViewPly((ply) => Math.min(total, ply + 1)), playbackDelayMs(preferences.playbackSpeed));
    return () => window.clearTimeout(timer);
  }, [playing, viewPly, total, variation, preferences.playbackSpeed]);

  const lastMove = React.useMemo(() => {
    if (variation) {
      const last = variation.cursor > 0 ? variation.moves[variation.cursor - 1] : undefined;
      return last ? { from: last.from, to: last.to } : null;
    }
    const move = viewPly > 0 ? tree?.moves[viewPly - 1] : undefined;
    return move ? { from: move.from, to: move.to } : null;
  }, [variation, viewPly, tree]);

  const goToPly = (ply: number) => {
    setPlaying(false);
    setVariation(null);
    setLiveOverride(false);
    setViewPly(Math.max(0, Math.min(total, ply)));
  };

  const goFirst = () => goToPly(0);
  const goLast = () => goToPly(total);

  const stepBack = () => {
    setPlaying(false);
    if (variation) {
      if (variation.cursor > 0) {
        setVariation({ ...variation, cursor: variation.cursor - 1, fens: variation.fens });
      } else {
        const base = variation.basePly;
        setVariation(null);
        setLiveOverride(false);
        setViewPly(base);
      }
      return;
    }
    setLiveOverride(false);
    setViewPly((ply) => Math.max(0, ply - 1));
  };

  const stepForward = () => {
    setPlaying(false);
    if (variation) {
      if (variation.cursor < variation.moves.length) {
        setVariation({ ...variation, cursor: variation.cursor + 1 });
      }
      return;
    }
    setViewPly((ply) => Math.min(total, ply + 1));
  };

  const exitVariation = () => {
    if (!variation) return;
    const base = variation.basePly;
    setVariation(null);
    setLiveOverride(false);
    setViewPly(base);
  };

  const togglePlay = () => {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (total === 0) return;
    if (variation) {
      const start = Math.min(variation.basePly, Math.max(0, total - 1));
      setVariation(null);
      setViewPly(start);
    } else if (viewPly >= total) {
      setViewPly(0);
    }
    setPlaying(true);
  };

  const handleBoardMove = (move: BoardMove) => {
    setPlaying(false);
    let applied: ReturnType<Chess['move']> | null = null;
    let nextFen = '';
    try {
      const chess = new Chess(currentFen);
      applied = chess.move({ from: move.from, to: move.to, ...(move.promotion ? { promotion: move.promotion } : {}) });
      if (!applied) return;
      nextFen = chess.fen();
    } catch {
      return;
    }
    const entry: VariationMove = { san: applied.san, uci: moveToUci(applied), from: move.from, to: move.to };

    if (!variation) {
      const originalNext = tree?.moves[viewPly];
      if (originalNext && originalNext.uci === entry.uci) {
        setLiveOverride(false);
        setViewPly((ply) => Math.min(total, ply + 1));
        return;
      }
      setVariation({ basePly: viewPly, moves: [entry], fens: [currentFen, nextFen], cursor: 1 });
      setLiveOverride(false);
      return;
    }

    const keptMoves = [...variation.moves.slice(0, variation.cursor), entry];
    const keptFens = [...variation.fens.slice(0, variation.cursor + 1), nextFen];
    setVariation({ basePly: variation.basePly, moves: keptMoves, fens: keptFens, cursor: keptMoves.length });
  };

  const playUci = (uci: string) => {
    const parsed = parseUciMove(uci);
    if (!parsed) return;
    handleBoardMove({ from: parsed.from, to: parsed.to, ...(parsed.promotion ? { promotion: parsed.promotion } : {}) });
  };

  // Keyboard navigation for the whole workspace (ignored while typing or inside dialogs).
  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        stepBack();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        stepForward();
      } else if (event.key === 'Home') {
        event.preventDefault();
        goFirst();
      } else if (event.key === 'End') {
        event.preventDefault();
        goLast();
      } else if (event.key.toLowerCase() === 'f') {
        setOrientation((value) => (value === 'white' ? 'black' : 'white'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const buildCurrentPgn = (): string => {
    if (!game) return '';
    if (variation) {
      return buildPgnFromMoves(
        variation.fens[0] ?? game.initialFen,
        variation.moves.slice(0, variation.cursor).map((move) => move.san),
        { Event: 'KnightScope variation', White: info?.white ?? 'White', Black: info?.black ?? 'Black', Result: '*' },
      );
    }
    if (game.moves.length === 0) {
      return buildPgnFromMoves(game.initialFen, [], { Event: 'KnightScope position study', White: 'Position', Black: 'Study', Result: '*' });
    }
    return exportGamePgn(game);
  };

  const handleCopyFen = async () => {
    if (!currentFen) return;
    try {
      await copyText(currentFen);
      toast.success('FEN copied to clipboard');
    } catch {
      toast.error('Could not access the clipboard. Select the FEN manually from the board editor.');
    }
  };

  const handleCopyPgn = async () => {
    const pgn = buildCurrentPgn();
    if (!pgn) return;
    try {
      await copyText(pgn);
      toast.success(variation ? 'Variation PGN copied' : 'PGN copied to clipboard');
    } catch {
      toast.error('Could not access the clipboard.');
    }
  };

  const handleDownloadPgn = () => {
    if (!game) return;
    const pgn = buildCurrentPgn();
    if (!pgn) return;
    const label = variation ? 'variation' : game.moves.length === 0 ? 'position' : 'game';
    downloadText(`knightscope-${label}-${sanitizeFilename(info?.white ?? '')}-${sanitizeFilename(info?.black ?? '')}.pgn`, pgn);
    toast.success('PGN downloaded');
  };

  const info = game ? gameDisplayInfo(game) : null;

  if (loading) {
    return (
      <div className="mx-auto max-w-[1480px] px-4 py-6 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <Skeleton className="h-9 w-9 rounded-full" />
          <div className="space-y-2">
            <Skeleton className="h-6 w-64" />
            <Skeleton className="h-3.5 w-40" />
          </div>
        </div>
        <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1.18fr)_minmax(270px,0.72fr)_minmax(310px,0.8fr)]">
          <div className="space-y-3">
            <Skeleton className="aspect-square w-full rounded-[18px]" />
            <Skeleton className="h-12 w-full rounded-2xl" />
          </div>
          <Skeleton className="h-[420px] w-full rounded-2xl" />
          <Skeleton className="hidden h-[420px] w-full rounded-2xl xl:block" />
        </div>
      </div>
    );
  }

  if (loadError || !game || !tree || !info) {
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center px-4 py-24 text-center sm:px-6">
        <span className="flex size-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
          <AlertCircle className="size-7" />
        </span>
        <h1 className="mt-5 font-display text-3xl font-semibold tracking-tight">We couldn’t open that analysis</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{loadError ?? 'This game is not stored on this device.'}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button asChild>
            <Link to="/analyze">Import a game</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/games">My saved games</Link>
          </Button>
        </div>
      </div>
    );
  }

  const topPlayer = orientation === 'white' ? { color: 'b' as const, name: info.black, rating: info.blackElo } : { color: 'w' as const, name: info.white, rating: info.whiteElo };
  const bottomPlayer = orientation === 'white' ? { color: 'w' as const, name: info.white, rating: info.whiteElo } : { color: 'b' as const, name: info.black, rating: info.blackElo };
  const topActive = !status.isGameOver && status.turn === topPlayer.color;
  const bottomActive = !status.isGameOver && status.turn === bottomPlayer.color;

  const variationOriginal = variation ? tree.moves[variation.basePly] : undefined;
  const originalAfterPos = variation ? analysis?.positions[variation.basePly + 1] : undefined;
  const originalAfterEval = evalFromPosition(originalAfterPos ?? null);
  const variationPlyLabel = (idx: number) => {
    const ply = (variation?.basePly ?? 0) + idx + 1;
    return ply % 2 === 1 ? `${Math.ceil(ply / 2)}.` : `${Math.ceil(ply / 2)}...`;
  };

  const reviewControlNode = hasMoves ? (
    <ReviewControl
      gameId={game.id}
      hasMoves={hasMoves}
      analysis={analysis}
      isAnalyzing={isAnalyzing}
      progress={progress}
      canResume={canResume}
      engineError={engineError}
      config={engineConfig}
      onStart={(options) => void startAnalysis(options)}
      onStop={stopAnalysis}
      onOpenSettings={() => setSettingsOpen(true)}
    />
  ) : null;

  const enginePanelNode = (
    <EnginePanel
      display={engineDisplay}
      onPlayUci={status.isGameOver ? undefined : playUci}
      onOpenSettings={() => setSettingsOpen(true)}
      onAnalyzeLive={storedPosition && !variation && !liveOverride && !isAnalyzing ? () => setLiveOverride(true) : undefined}
    />
  );

  const reviewTabNode = hasMoves ? (
    <div className="space-y-4">
      {reviewControlNode}
      {analysis?.status === 'complete' && (
        <>
          <section className="rounded-2xl border border-border/80 bg-card p-4 shadow-soft sm:p-5" aria-label="Accuracy summary">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold">Accuracy snapshot</h3>
              <Link to={`/review/${game.id}`} className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
                Full report
                <ChevronRight className="size-3.5" />
              </Link>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              {[
                { label: info.white, stats: analysis.stats.white, tone: 'bg-[#f6f1e6] text-[#1a2a22] border-black/10' },
                { label: info.black, stats: analysis.stats.black, tone: 'bg-[#17241e] text-[#f6f1e6] border-white/10' },
              ].map((row) => (
                <div key={row.label} className="rounded-xl border border-border/70 bg-elevated/55 p-3">
                  <div className="flex items-center gap-2">
                    <span className={cn('size-3 rounded-full border', row.tone)} aria-hidden="true" />
                    <p className="truncate text-[0.75rem] font-bold">{row.label}</p>
                  </div>
                  <p className="mt-2 font-display text-3xl font-semibold leading-none tracking-tight">{row.stats.moves > 0 ? `${row.stats.accuracy.toFixed(1)}%` : '—'}</p>
                  <p className="mt-1 text-[0.66rem] text-muted-foreground">accuracy · {row.stats.averageCentipawnLoss.toFixed(0)} avg cp loss</p>
                  <p className="mt-2 text-[0.68rem] text-muted-foreground">
                    {row.stats.counts.blunder} blunder{row.stats.counts.blunder === 1 ? '' : 's'} · {row.stats.counts.mistake} mistake{row.stats.counts.mistake === 1 ? '' : 's'} · {row.stats.counts.missed_win} missed win{row.stats.counts.missed_win === 1 ? '' : 's'}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {analysis.criticalMoments.length > 0 && (
            <section className="rounded-2xl border border-border/80 bg-card p-4 shadow-soft sm:p-5" aria-label="Critical moments">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold">Critical moments</h3>
                <span className="text-[0.66rem] font-semibold text-muted-foreground">{analysis.criticalMoments.length} found</span>
              </div>
              <div className="mt-3 space-y-1.5">
                {analysis.criticalMoments.slice(0, 4).map((moment) => (
                  <button
                    key={moment.id}
                    type="button"
                    onClick={() => goToPly(moment.ply)}
                    className={cn(
                      'flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors hover:bg-secondary/70',
                      viewPly === moment.ply ? 'border-primary/40 bg-primary/8' : 'border-border/70 bg-elevated/50',
                    )}
                  >
                    <span className="shrink-0 rounded-md bg-foreground px-1.5 py-0.5 font-mono text-[0.66rem] font-bold text-background">
                      {moment.moveNumber}
                      {moment.color === 'w' ? '.' : '…'}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[0.78rem] font-bold text-foreground">{moment.title}</span>
                      <span className="mt-0.5 block truncate text-[0.68rem] text-muted-foreground">{moment.description}</span>
                    </span>
                    <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="rounded-2xl border border-border/80 bg-card p-4 shadow-soft sm:p-5" aria-label="Evaluation graph">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold">Evaluation graph</h3>
              <span className="text-[0.66rem] font-semibold text-muted-foreground">Click any point to jump the board</span>
            </div>
            <EvaluationGraph
              points={graphPoints}
              selectedPly={viewPly}
              onSelectPly={goToPly}
              totalMoves={total}
              height={228}
              className="mt-2"
            />
          </section>
        </>
      )}
      {analysis && analysis.status !== 'complete' && !isAnalyzing && Object.keys(analysis.positions).length > 0 && (
        <p className="rounded-xl border border-border/70 bg-elevated/50 px-3.5 py-3 text-xs leading-relaxed text-muted-foreground">
          {Object.keys(analysis.positions).length} position evaluations are saved locally. Resume the review to finish classifications, accuracy and critical moments.
        </p>
      )}
    </div>
  ) : null;

  const movesTabNode = (
    <div className="space-y-4">
      <section className="rounded-2xl border border-border/80 bg-card p-3 shadow-soft sm:p-4" aria-label="Moves">
        <div className="mb-2 flex items-center justify-between gap-2 px-1">
          <div>
            <h2 className="text-sm font-bold">Moves</h2>
            <p className="text-[0.66rem] text-muted-foreground">
              {total > 0 ? `${Math.ceil(total / 2)} moves · ${info.resultLabel}` : 'No moves yet · play on the board to start a line'}
            </p>
          </div>
          {viewPly > 0 && !variation && (
            <span className="rounded-md bg-secondary px-2 py-0.5 font-mono text-[0.66rem] font-bold text-muted-foreground">
              {Math.ceil(viewPly / 2)} {viewPly % 2 === 1 ? '.' : '…'}
            </span>
          )}
        </div>
        <div className="thin-scrollbar max-h-[min(42vh,430px)] overflow-y-auto pr-1">
          <MoveList
            sans={game.moves}
            byPly={activeByPly}
            activePly={variation ? -1 : viewPly}
            onSelectPly={goToPly}
            pendingNote={isAnalyzing && (analysis?.moves.length ?? 0) === 0}
          />
        </div>
      </section>
      {preferences.coachMode && (
        <CoachPanel
          lesson={coachLesson}
          practiceHref={analysis?.status === 'complete' ? `/practice/${game.id}` : undefined}
          voiceEnabled={preferences.coachVoice && preferences.soundEnabled}
        />
      )}
      <MoveInsightCard move={insightMove} ply={viewPly} />
    </div>
  );

  const engineTabNode = (
    <div className="space-y-4">
      {!isAnalyzing && analysis?.status !== 'complete' && reviewControlNode}
      {enginePanelNode}
      {isAnalyzing && reviewControlNode}
      {analysis?.status === 'complete' && reviewControlNode}
    </div>
  );

  const tabs: Array<{ id: MobileTab; label: string }> = hasMoves
    ? [
        { id: 'moves', label: 'Moves' },
        { id: 'engine', label: 'Engine' },
        { id: 'review', label: 'Review' },
      ]
    : [
        { id: 'moves', label: 'Line' },
        { id: 'engine', label: 'Engine' },
      ];

  const handleTabClick = (tab: MobileTab) => {
    setMobileTab(tab);
    if (tab !== 'moves') detailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="mx-auto max-w-[1480px] px-4 pb-10 pt-5 sm:px-6 lg:px-8 lg:pt-7 xl:pb-14">
      {/* Header */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
        <div className="min-w-0 xl:flex-1">
          <div className="flex flex-wrap items-center gap-1.5 text-[0.72rem] font-semibold text-muted-foreground">
            <Link to="/games" className="inline-flex items-center gap-1 rounded-md px-1 py-0.5 transition-colors hover:text-foreground">
              <ArrowLeft className="size-3.5" />
              My games
            </Link>
            <ChevronRight className="size-3 text-muted-foreground/50" />
            <span>Analysis workspace</span>
            <span className="ml-1 rounded-md bg-primary/10 px-2 py-0.5 text-[0.62rem] font-bold uppercase tracking-[0.1em] text-primary">Local engine</span>
          </div>
          <h1 className="mt-2 break-words font-display text-[clamp(1.65rem,3.2vw,2.35rem)] font-semibold leading-[1.08] tracking-[-0.03em]">
            {info.title}
          </h1>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[0.74rem] text-muted-foreground">
            <span
              className={cn(
                'rounded-md border px-2 py-0.5 font-mono text-[0.7rem] font-bold',
                game.result === '1-0'
                  ? 'border-primary/25 bg-primary/10 text-primary'
                  : game.result === '0-1'
                    ? 'border-foreground/15 bg-foreground/8 text-foreground'
                    : 'border-gold/30 bg-gold/12 text-[#8b6526] dark:text-gold',
              )}
            >
              {game.result === '*' ? 'Unfinished' : game.result}
            </span>
            <span>{info.dateLabel}</span>
            <span className="hidden sm:inline">·</span>
            <span className="truncate">{info.event}</span>
            <span className="hidden sm:inline">·</span>
            <span>{formatTimeControl(game.timeControl, game.timeClass)}</span>
            {opening && opening.name !== 'Unknown opening' && (
              <>
                <span className="hidden sm:inline">·</span>
                <span className="max-w-[22rem] truncate rounded-md bg-secondary px-2 py-0.5 font-semibold text-foreground" title={opening.name}>
                  {opening.eco !== '—' ? `${opening.eco} · ` : ''}
                  {opening.name}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant={preferences.coachMode ? 'default' : 'outline'}
            size="sm"
            onClick={() => updatePreferences({ coachMode: !preferences.coachMode })}
            aria-pressed={preferences.coachMode}
            className="h-9"
          >
            <GraduationCap className="size-3.5" />
            Coach mode
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => void handleCopyFen()} className="h-9 bg-card">
            <Copy className="size-3.5" />
            <span className="hidden sm:inline">Copy FEN</span>
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => void handleCopyPgn()} className="h-9 bg-card">
            <Copy className="size-3.5" />
            <span className="hidden sm:inline">{variation ? 'Copy variation' : 'Copy PGN'}</span>
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={handleDownloadPgn} className="h-9 bg-card" aria-label="Download PGN" title="Download PGN">
            <Download className="size-3.5" />
          </Button>
          <Button type="button" variant="outline" size="icon" onClick={() => setSettingsOpen(true)} className="size-9 bg-card" aria-label="Engine settings" title="Engine settings">
            <Settings2 className="size-4" />
          </Button>
          {hasMoves && analysis?.status === 'complete' && (
            <>
              <Button asChild size="sm" variant="gold" className="ml-1 h-9">
                <Link to={`/practice/${game.id}`}>Practice</Link>
              </Button>
              <Button asChild size="sm" className="h-9">
                <Link to={`/review/${game.id}`}>Full review</Link>
              </Button>
            </>
          )}
        </div>
      </div>

      {isAnalyzing && progress && (
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-primary/25 bg-primary/6 px-4 py-3">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <span className="size-2.5 shrink-0 animate-pulse rounded-full bg-primary" />
            <div className="min-w-0">
              <p className="truncate text-[0.8rem] font-bold text-foreground">{progress.label}</p>
              <p className="truncate text-[0.7rem] text-muted-foreground">{progress.detail}</p>
            </div>
          </div>
          <div className="hidden w-40 sm:block">
            <Progress value={progress.percent} label="Analysis progress" />
          </div>
          <span className="font-mono text-xs font-bold text-primary">{Math.round(progress.percent)}%</span>
          <Button type="button" variant="outline" size="sm" onClick={stopAnalysis} className="h-8 bg-card">
            Stop
          </Button>
        </div>
      )}

      {batchMode && runnerNextId && analysis?.status === 'complete' && !isAnalyzing && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-gold/35 bg-gold/8 px-4 py-3 text-sm">
          <span className="inline-flex items-center gap-2 font-semibold text-foreground">
            <ListVideo className="size-4 text-gold" />
            Batch queue: {runner.queue.filter((entry) => entry.id !== id).length + (runnerActiveId && runnerActiveId !== id ? 1 : 0)} more game
            {runner.queue.filter((entry) => entry.id !== id).length + (runnerActiveId && runnerActiveId !== id ? 1 : 0) === 1 ? '' : 's'} waiting. Reviews
            continue in the background while you keep browsing…
          </span>
          <button
            type="button"
            onClick={() => {
              if (batchTimerRef.current !== null) {
                window.clearTimeout(batchTimerRef.current);
                batchTimerRef.current = null;
              }
              cancelBatchAnalysis();
              toast.info('Batch queue cancelled');
            }}
            className="text-xs font-bold text-primary underline-offset-4 hover:underline"
          >
            Cancel queue
          </button>
        </div>
      )}

      {/* Workspace grid */}
      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1.18fr)_minmax(270px,0.72fr)_minmax(310px,0.82fr)]">
        {/* Board column */}
        <section className="min-w-0" aria-label="Board and move controls">
          <div className="rounded-[1.5rem] border border-border/80 bg-card p-3 shadow-soft sm:p-4">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2.5 sm:gap-x-3">
              <PlayerBar name={topPlayer.name} rating={topPlayer.rating} color={topPlayer.color} active={topActive} className="mb-1.5" />
              <div aria-hidden="true" />
              <Chessboard
                fen={currentFen}
                orientation={orientation}
                onMove={handleBoardMove}
                interactive={!status.isGameOver}
                lastMove={lastMove}
                showCoordinates={preferences.showCoordinates}
                annotationMode={annotationMode}
                annotationColor={annotationColor}
                bestMoveUci={showHints && displayPosition && !status.isGameOver ? displayPosition.bestMoveUci : null}
                clearAnnotationsToken={clearAnnotationsToken}
                boardLabel={`Chessboard for ${info.title}`}
              />
              <EvalBar value={currentEval} pending={evalPending} orientation={orientation} />
              <PlayerBar name={bottomPlayer.name} rating={bottomPlayer.rating} color={bottomPlayer.color} active={bottomActive} className="mt-1.5" />
              <div aria-hidden="true" />
            </div>

            {/* Board controls */}
            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-0.5 rounded-full border border-border/80 bg-elevated/70 p-1" role="group" aria-label="Move navigation">
                <ControlButton label="First move (Home)" onClick={goFirst} disabled={total === 0 || (!variation && viewPly === 0)}>
                  <ChevronsLeft className="size-4" />
                </ControlButton>
                <ControlButton label="Previous move (←)" onClick={stepBack} disabled={variation ? variation.cursor === 0 && variation.basePly === 0 : viewPly === 0}>
                  <ChevronLeft className="size-4" />
                </ControlButton>
                <ControlButton label={playing ? 'Pause autoplay' : 'Play through the game'} onClick={togglePlay} disabled={total === 0} active={playing}>
                  {playing ? <Pause className="size-4 fill-current" /> : <Play className="size-4 translate-x-[1px] fill-current" />}
                </ControlButton>
                <ControlButton label="Next move (→)" onClick={stepForward} disabled={variation ? variation.cursor >= variation.moves.length : viewPly >= total}>
                  <ChevronRight className="size-4" />
                </ControlButton>
                <ControlButton label="Last move (End)" onClick={goLast} disabled={total === 0 || (!variation && viewPly === total)}>
                  <ChevronsRight className="size-4" />
                </ControlButton>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <div className="flex items-center gap-0.5 rounded-full border border-border/80 bg-elevated/70 p-1" role="group" aria-label="Playback speed">
                  {PLAYBACK_SPEEDS.map((speed) => (
                    <button
                      key={speed.value}
                      type="button"
                      aria-label={`Playback speed ${speed.label} (${speed.name})`}
                      aria-pressed={preferences.playbackSpeed === speed.value}
                      title={`${speed.name} — ${(speed.delayMs / 1000).toFixed(2).replace(/0$/, '')}s per move`}
                      onClick={() => updatePreferences({ playbackSpeed: speed.value })}
                      className={cn(
                        'flex h-7 items-center justify-center rounded-full px-2 font-mono text-[0.64rem] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        preferences.playbackSpeed === speed.value
                          ? 'bg-primary text-primary-foreground'
                          : 'text-muted-foreground hover:bg-card hover:text-foreground',
                      )}
                    >
                      {speed.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-0.5 rounded-full border border-border/80 bg-elevated/70 p-1" role="group" aria-label="Annotations">
                  {ANNOTATION_COLORS.map((color) => (
                    <button
                      key={color.value}
                      type="button"
                      aria-label={color.label}
                      title={color.label}
                      onClick={() => {
                        setAnnotationColor(color.value);
                        setAnnotationMode(true);
                      }}
                      className={cn(
                        'flex size-7 items-center justify-center rounded-full transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        annotationMode && annotationColor === color.value && 'ring-2 ring-foreground/50 ring-offset-1 ring-offset-card',
                      )}
                    >
                      <span className="size-4 rounded-full border border-black/10" style={{ backgroundColor: color.value }} />
                    </button>
                  ))}
                  <button
                    type="button"
                    aria-label={annotationMode ? 'Turn off arrow drawing' : 'Draw arrows and highlight squares'}
                    title={annotationMode ? 'Arrow mode on — drag to draw, tap to highlight' : 'Arrow mode — draw arrows and highlight squares'}
                    aria-pressed={annotationMode}
                    onClick={() => setAnnotationMode((value) => !value)}
                    className={cn(
                      'flex size-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-card hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      annotationMode && 'bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground',
                    )}
                  >
                    <Pencil className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Clear arrows and highlights"
                    title="Clear arrows and highlights (or press Escape on the board)"
                    onClick={() => setClearAnnotationsToken((value) => value + 1)}
                    className="flex size-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-card hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Eraser className="size-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-0.5 rounded-full border border-border/80 bg-elevated/70 p-1" role="group" aria-label="Variation history">
                  <ControlButton label="Undo explored move" onClick={stepBack} disabled={!variation || variation.cursor === 0}>
                    <Undo2 className="size-4" />
                  </ControlButton>
                  <ControlButton label="Redo explored move" onClick={stepForward} disabled={!variation || variation.cursor >= variation.moves.length}>
                    <Redo2 className="size-4" />
                  </ControlButton>
                </div>

                <div className="flex items-center gap-0.5 rounded-full border border-border/80 bg-elevated/70 p-1">
                  <ControlButton label={showHints ? 'Hide best-move arrow' : 'Show best-move arrow'} onClick={() => setShowHints((value) => !value)} active={showHints}>
                    {showHints ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
                  </ControlButton>
                  <ControlButton
                    label={preferences.soundEnabled ? 'Mute move sounds' : 'Enable move sounds'}
                    onClick={() => updatePreferences({ soundEnabled: !preferences.soundEnabled })}
                    active={preferences.soundEnabled}
                  >
                    {preferences.soundEnabled ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
                  </ControlButton>
                  <ControlButton label="Flip board (F)" onClick={() => setOrientation((value) => (value === 'white' ? 'black' : 'white'))}>
                    <ArrowUpDown className="size-4" />
                  </ControlButton>
                </div>
              </div>
            </div>

            {/* Variation panel */}
            {variation && (
              <div className="mt-3.5 rounded-2xl border border-gold/30 bg-gold/8 p-3.5 sm:p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="inline-flex items-center gap-1.5 text-[0.68rem] font-bold uppercase tracking-[0.13em] text-[#8b6526] dark:text-gold">
                      <GitBranch className="size-3.5" />
                      Exploring a variation · original game untouched
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-1">
                      {variation.moves.map((move, index) => {
                        const plyInLine = index + 1;
                        const active = variation.cursor === plyInLine;
                        return (
                          <button
                            key={`${move.uci}-${index}`}
                            type="button"
                            onClick={() => setVariation({ ...variation, cursor: plyInLine })}
                            className={cn(
                              'rounded-lg px-2 py-1 font-mono text-[0.78rem] font-bold transition-colors',
                              active ? 'bg-foreground text-background' : 'bg-card/70 text-foreground hover:bg-card',
                            )}
                          >
                            <span className="mr-1 text-[0.62rem] font-medium opacity-55">{variationPlyLabel(index)}</span>
                            {move.san}
                          </button>
                        );
                      })}
                      {variation.cursor === 0 && <span className="rounded-lg bg-card/70 px-2 py-1 text-[0.74rem] font-semibold text-muted-foreground">Starting point</span>}
                    </div>
                  </div>
                  <Button type="button" size="sm" variant="outline" onClick={exitVariation} className="h-8 shrink-0 bg-card">
                    <RotateCcw className="size-3.5" />
                    Back to game
                  </Button>
                </div>

                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <div className="rounded-xl border border-border/70 bg-card/80 px-3 py-2.5">
                    <p className="text-[0.62rem] font-bold uppercase tracking-[0.1em] text-muted-foreground">Original game continuation</p>
                    <p className="mt-1 text-[0.8rem] font-semibold text-foreground">
                      {variationOriginal ? (
                        <>
                          <span className="font-mono">{variationPlyLabel(0)} {variationOriginal.san}</span>
                          <span className="ml-2 font-mono text-muted-foreground">{originalAfterEval ? formatShortEval(originalAfterEval) : 'not yet evaluated'}</span>
                        </>
                      ) : (
                        'The original game ends here.'
                      )}
                    </p>
                  </div>
                  <div className="rounded-xl border border-primary/25 bg-card/80 px-3 py-2.5">
                    <p className="text-[0.62rem] font-bold uppercase tracking-[0.1em] text-primary">Your alternative line</p>
                    <p className="mt-1 text-[0.8rem] font-semibold text-foreground">
                      <span className="font-mono">{variationPlyLabel(0)} {variation.moves[0]?.san}</span>
                      <span className="ml-2 font-mono text-muted-foreground">{currentEval ? formatShortEval(currentEval) : evalPending ? 'calculating…' : 'not evaluated'}</span>
                    </p>
                  </div>
                </div>
                <p className="mt-2 text-[0.68rem] leading-relaxed text-muted-foreground">
                  Keep moving pieces to extend your line, use Undo/Redo to step through it, or click <span className="font-semibold text-foreground">Back to game</span> to return to the original position.
                </p>
              </div>
            )}

            {!variation && status.isGameOver && (
              <div className="mt-3.5 flex items-center gap-2 rounded-xl border border-border/80 bg-elevated/60 px-3.5 py-2.5 text-[0.78rem] font-semibold text-foreground">
                <CheckCircle2 className="size-4 text-primary" />
                {gameStatusLabel(status.isCheckmate, status.isStalemate, status.isDraw)}
                {info.result !== '*' ? ` · ${info.resultLabel}` : ''}
              </div>
            )}
          </div>
        </section>

        {/* Moves column — desktop XL only */}
        <div className="hidden min-w-0 flex-col gap-4 xl:flex">{movesTabNode}</div>

        {/* Tabbed panel — below XL (phones, tablets, small laptops) */}
        <div ref={detailsRef} className="min-w-0 scroll-mt-20 xl:hidden">
          <div
            className="mb-3 grid gap-1 rounded-full border border-border/70 bg-secondary/70 p-1"
            style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
            role="tablist"
            aria-label="Analysis sections"
          >
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={mobileTab === tab.id}
                onClick={() => handleTabClick(tab.id)}
                className={cn(
                  'flex h-9 items-center justify-center gap-1.5 rounded-full text-[0.8rem] font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  mobileTab === tab.id ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {tab.label}
                {tab.id === 'review' && analysis?.status === 'complete' && <span className="size-1.5 rounded-full bg-primary" />}
                {tab.id === 'engine' && (live.status === 'loading' || live.status === 'searching') && <span className="size-1.5 animate-pulse rounded-full bg-gold" />}
              </button>
            ))}
          </div>
          {mobileTab === 'moves' && movesTabNode}
          {mobileTab === 'engine' && engineTabNode}
          {mobileTab === 'review' && reviewTabNode}
        </div>

        {/* Engine column — desktop XL only */}
        <div className="hidden min-w-0 xl:block">
          <div className="flex flex-col gap-4">
            {!isAnalyzing && analysis?.status !== 'complete' && reviewControlNode}
            {enginePanelNode}
            {isAnalyzing && reviewControlNode}
            {analysis?.status === 'complete' && reviewControlNode}
          </div>
        </div>
      </div>

      {/* Sticky mobile/tablet section navigation */}
      <nav
        className="sticky bottom-0 z-30 -mx-4 mt-6 border-t border-border/80 bg-card/92 px-4 pb-[max(0.55rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur-xl sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 xl:hidden"
        aria-label="Workspace sections"
      >
        <div className="mx-auto grid max-w-md gap-1 rounded-full border border-border/70 bg-secondary/70 p-1" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleTabClick(tab.id)}
              aria-current={mobileTab === tab.id ? 'true' : undefined}
              className={cn(
                'flex h-9 items-center justify-center gap-1.5 rounded-full text-[0.78rem] font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                mobileTab === tab.id ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {tab.label}
              {tab.id === 'review' && analysis?.status === 'complete' && <span className="size-1.5 rounded-full bg-gold" />}
            </button>
          ))}
        </div>
      </nav>

      <p className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-center text-[0.68rem] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <Activity className="size-3.5 text-primary" />
          Keyboard: ← → move · Home/End jump · F flip
        </span>
        <span>Drag or right-drag on the board to draw arrows and highlight squares.</span>
        <span>
          This review uses {engineConfig.preset === 'custom' ? 'custom engine settings' : `the ${PRESET_META[engineConfig.preset].label} preset`}. Accuracy is KnightScope’s
          win-probability estimate, not Chess.com’s proprietary formula.{' '}
          <button type="button" onClick={() => navigate(`/review/${game.id}`)} className="font-semibold text-primary underline-offset-4 hover:underline">
            Read the full review
          </button>
          .
        </span>
      </p>

      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Engine settings</DialogTitle>
            <DialogDescription>
              Tune how Stockfish works on this device. Settings apply to the live board immediately and to the next full-game review.
            </DialogDescription>
          </DialogHeader>
          <EngineSettingsPanel disabled={isAnalyzing} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function formatShortEval(value: WhiteEval): string {
  return formatEvalShort(value);
}

function ControlButton({
  label,
  onClick,
  disabled,
  active,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-card hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-35 sm:size-9',
        active && 'bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground',
      )}
    >
      {children}
    </button>
  );
}
