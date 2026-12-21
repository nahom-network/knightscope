import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  BookOpen,
  Download,
  FileDown,
  GraduationCap,
  LoaderCircle,
  ShieldCheck,
  Target,
  Volume2,
  VolumeX,
} from 'lucide-react';
import * as React from 'react';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { CoachGameNotesCard, CoachPanel } from '@/components/analysis/coach-panel';
import { MOVE_CLASS_ICONS, MoveClassIcon } from '@/components/analysis/move-class-icon';
import { MoveInsightCard } from '@/components/analysis/move-insight';
import { MoveList } from '@/components/analysis/move-list';
import { PlayerBar } from '@/components/analysis/player-bar';
import { Chessboard } from '@/components/chessboard/chessboard';
import { EvalBar } from '@/components/evaluation/eval-bar';
import { EvaluationGraph } from '@/components/evaluation/evaluation-graph';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { buildCoachGameNotes, buildCoachLesson } from '@/features/coach/coach';
import { MOVE_CLASS_META, MOVE_CLASS_ORDER } from '@/features/game-analysis/classify';
import { formatEvalShort, whiteEvalFromUci } from '@/features/game-analysis/evaluation';
import { buildGraphPoints } from '@/features/game-analysis/graph-data';
import type { CriticalMomentKind, MoveAnalysis, PlayerStats, WhiteEval } from '@/features/game-analysis/types';
import { useGameAnalysis } from '@/features/game-analysis/use-game-analysis';
import { downloadReviewReport } from '@/features/game-review/report';
import { downloadText } from '@/lib/download';
import { gameDisplayInfo, exportGamePgn, treeFromRecord } from '@/lib/chess/game';
import { defaultBoardOrientation, gameStatusFromFen, type Orientation } from '@/lib/chess/board';
import { playMoveSound } from '@/lib/chess/sounds';
import { useSettings } from '@/features/settings/settings-context';
import { markReviewViewed } from '@/lib/storage/repository';
import { cn, formatTimeControl } from '@/lib/utils';

const MOMENT_LABELS: Record<CriticalMomentKind, string> = {
  first_mistake: 'First turning point',
  biggest_blunder: 'Biggest swing',
  turning_point: 'Momentum shift',
  missed_win: 'Missed win',
  missed_draw: 'Missed draw',
  missed_opportunity: 'Missed opportunity',
  great_defense: 'Strong defense',
};

function evalFromPositionLines(lines: { scoreCp: number | null; mate: number | null }[], turn: 'w' | 'b'): WhiteEval | null {
  const best = lines[0];
  if (!best) return null;
  return whiteEvalFromUci(best.scoreCp, best.mate, turn);
}

function PlayerStatsCard({
  color,
  name,
  rating,
  stats,
}: {
  color: 'w' | 'b';
  name: string;
  rating?: number;
  stats: PlayerStats;
}) {
  return (
    <article className="rounded-[1.5rem] border border-border/80 bg-card p-5 shadow-soft sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span
            className={cn(
              'flex size-10 items-center justify-center rounded-2xl border text-xs font-extrabold',
              color === 'w' ? 'border-black/10 bg-[#f6f1e6] text-[#1a2a22]' : 'border-white/10 bg-[#17241e] text-[#f6f1e6]',
            )}
          >
            {name.charAt(0).toUpperCase() || (color === 'w' ? 'W' : 'B')}
          </span>
          <div>
            <p className="text-[0.66rem] font-bold uppercase tracking-[0.14em] text-muted-foreground">{color === 'w' ? 'White' : 'Black'}</p>
            <h3 className="max-w-[15rem] truncate text-[1.05rem] font-bold leading-tight">{name}</h3>
          </div>
          {rating !== undefined && <span className="rounded-lg bg-secondary px-2 py-1 font-mono text-[0.7rem] font-bold text-muted-foreground">{rating}</span>}
        </div>
        <div className="text-right">
          <p className="text-[0.62rem] font-bold uppercase tracking-[0.14em] text-muted-foreground">Accuracy</p>
          <p className="font-display text-[2.6rem] font-semibold leading-none tracking-tight text-primary">
            {stats.moves > 0 ? `${stats.accuracy.toFixed(1)}%` : '—'}
          </p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2">
        <div className="rounded-xl border border-border/70 bg-elevated/55 px-3 py-2.5">
          <p className="text-[0.62rem] font-semibold text-muted-foreground">Avg cp loss</p>
          <p className="mt-0.5 font-mono text-[1rem] font-bold">{stats.moves > 0 ? Math.round(stats.averageCentipawnLoss) : '—'}</p>
        </div>
        <div className="rounded-xl border border-border/70 bg-elevated/55 px-3 py-2.5">
          <p className="text-[0.62rem] font-semibold text-muted-foreground">Moves</p>
          <p className="mt-0.5 font-mono text-[1rem] font-bold">{stats.moves}</p>
        </div>
        <div className="rounded-xl border border-border/70 bg-elevated/55 px-3 py-2.5">
          <p className="text-[0.62rem] font-semibold text-muted-foreground">Missed wins</p>
          <p className="mt-0.5 font-mono text-[1rem] font-bold">{stats.missedWins}</p>
        </div>
      </div>

      <ul className="mt-4 grid grid-cols-1 gap-x-5 sm:grid-cols-2">
        {MOVE_CLASS_ORDER.map((id) => {
          const meta = MOVE_CLASS_META[id];
          const Icon = MOVE_CLASS_ICONS[id];
          const count = stats.counts[id] as number;
          return (
            <li
              key={id}
              className={cn(
                'flex items-center justify-between gap-2 border-b border-border/55 py-2 text-[0.8rem] last:border-b-0',
                count === 0 && 'opacity-45',
              )}
            >
              <span className="inline-flex items-center gap-2">
                <span className={cn('flex size-6 items-center justify-center rounded-lg border', meta.chipClass)}>
                  <Icon className="size-3" />
                </span>
                <span className="font-semibold">{meta.label}</span>
              </span>
              <span className="font-mono text-[0.82rem] font-bold tabular-nums">{count}</span>
            </li>
          );
        })}
      </ul>

      {stats.missedDraws > 0 && (
        <p className="mt-3 rounded-xl border border-gold/25 bg-gold/8 px-3 py-2 text-[0.74rem] leading-relaxed text-muted-foreground">
          Also conceded {stats.missedDraws} drawing position{stats.missedDraws === 1 ? '' : 's'} that slipped into a lost evaluation.
        </p>
      )}
    </article>
  );
}

export function ReviewPage() {
  const { id } = useParams<{ id: string }>();
  const { preferences, updatePreferences } = useSettings();
  const { game, analysis, loading, loadError, isAnalyzing, progress } = useGameAnalysis(id);
  const tree = React.useMemo(() => (game ? treeFromRecord(game) : null), [game]);
  const total = tree?.moves.length ?? 0;
  const completed = analysis?.status === 'complete' ? analysis : null;
  const info = game ? gameDisplayInfo(game) : null;

  const [selectedPly, setSelectedPly] = React.useState(0);
  const [orientation, setOrientation] = React.useState<Orientation>('white');
  const initializedRef = React.useRef<string>('');

  React.useEffect(() => {
    if (!completed) return;
    const key = `${completed.gameId}:${completed.completedAt ?? completed.createdAt}`;
    if (initializedRef.current === key) return;
    initializedRef.current = key;
    const biggest = completed.criticalMoments.find((moment) => moment.kind === 'biggest_blunder') ?? completed.criticalMoments[0];
    setSelectedPly(biggest?.ply ?? Math.min(total, 1));
  }, [completed, total]);

  const orientationGameRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    orientationGameRef.current = null;
    setSelectedPly(0);
    initializedRef.current = '';
  }, [id]);

  React.useEffect(() => {
    if (!game || game.id !== id || orientationGameRef.current === game.id) return;
    orientationGameRef.current = game.id;
    setOrientation(defaultBoardOrientation(game));
  }, [game, id]);

  React.useEffect(() => {
    if (!completed || !game) return;
    void markReviewViewed(game.id).catch(() => undefined);
  }, [completed, game]);

  const activeByPly = React.useMemo(() => {
    const map: Record<number, MoveAnalysis> = {};
    for (const move of completed?.moves ?? []) map[move.ply] = move;
    return map;
  }, [completed?.moves]);

  const graphPoints = React.useMemo(
    () =>
      buildGraphPoints(
        completed?.positions ?? {},
        completed?.moves ?? [],
        (completed?.criticalMoments ?? []).map((moment) => moment.ply),
        total,
      ),
    [completed?.positions, completed?.moves, completed?.criticalMoments, total],
  );

  const selectedMove = activeByPly[selectedPly] ?? null;
  const selectedPosition = completed?.positions[selectedPly] ?? null;
  const selectedPoint = graphPoints.find((point) => point.ply === selectedPly) ?? null;
  const selectedEval = selectedMove ? selectedMove.evalAfter : selectedPosition ? evalFromPositionLines(selectedPosition.lines, selectedPosition.turn) : null;
  const selectedFen = selectedMove?.fenAfter ?? selectedPosition?.fen ?? tree?.fens[selectedPly] ?? '';
  const selectedLastMove = selectedPly > 0 && tree?.moves[selectedPly - 1] ? { from: tree.moves[selectedPly - 1]!.from, to: tree.moves[selectedPly - 1]!.to } : null;
  const selectedStatus = selectedFen ? gameStatusFromFen(selectedFen) : null;
  const finalPosition = completed?.positions[total];
  const finalEval = finalPosition ? evalFromPositionLines(finalPosition.lines, finalPosition.turn) : null;

  const coachLesson = React.useMemo(
    () =>
      buildCoachLesson({
        move: selectedMove,
        ply: selectedPly,
        total,
        fenBefore: selectedPly > 0 ? tree?.fens[selectedPly - 1] : tree?.fens[0],
        fenAfter: selectedFen,
        bestMoveUci: selectedPosition?.bestMoveUci ?? null,
        bestMoveSan: selectedPosition?.bestMoveSan ?? null,
        opening: completed?.opening ?? null,
        evalAfter: selectedEval,
      }),
    [
      selectedMove,
      selectedPly,
      total,
      tree,
      selectedFen,
      selectedPosition?.bestMoveUci,
      selectedPosition?.bestMoveSan,
      completed?.opening,
      selectedEval,
    ],
  );

  const soundReadyRef = React.useRef(false);
  const previousReviewPlyRef = React.useRef(selectedPly);
  const reviewGameRef = React.useRef(id);
  React.useEffect(() => {
    const gameChanged = reviewGameRef.current !== id;
    reviewGameRef.current = id;
    const previous = previousReviewPlyRef.current;
    previousReviewPlyRef.current = selectedPly;
    if (!soundReadyRef.current || gameChanged) {
      soundReadyRef.current = true;
      return;
    }
    if (!preferences.soundEnabled || !tree || selectedPly <= 0 || selectedPly === previous) return;
    const move = tree.moves[selectedPly - 1];
    const fenBefore = tree.fens[selectedPly - 1];
    if (move && fenBefore) playMoveSound(fenBefore, move, true);
  }, [id, selectedPly, tree, preferences.soundEnabled]);

  const selectPly = (ply: number, scrollOnMobile = false) => {
    setSelectedPly(ply);
    if (scrollOnMobile && window.innerWidth < 1024) {
      window.setTimeout(() => document.getElementById('review-board')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 20);
    }
  };

  const handleExportReport = () => {
    if (!game || !completed) return;
    try {
      downloadReviewReport(game, completed);
      toast.success('Review report exported as a standalone HTML file');
    } catch {
      toast.error('The report could not be generated in this browser.');
    }
  };

  const handleExportPgn = () => {
    if (!game) return;
    try {
      downloadText(`knightscope-${game.white}-vs-${game.black}.pgn`.replace(/[^a-z0-9._-]+/gi, '-').toLowerCase(), exportGamePgn(game));
      toast.success('Analyzed PGN exported');
    } catch {
      toast.error('The PGN could not be exported.');
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-[1240px] px-4 py-8 sm:px-6 lg:px-8">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="mt-4 h-[310px] w-full rounded-[2rem]" />
        <div className="mt-6 grid gap-5 lg:grid-cols-2">
          <Skeleton className="h-[420px] w-full rounded-[1.5rem]" />
          <Skeleton className="h-[420px] w-full rounded-[1.5rem]" />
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
        <h1 className="mt-5 font-display text-3xl font-semibold tracking-tight">This review can’t be opened</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{loadError ?? 'The game is not saved in this browser.'}</p>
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

  if (!completed) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-14 sm:px-6">
        <div className="rounded-[1.75rem] border border-border/80 bg-card p-6 text-center shadow-soft sm:p-10">
          <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-gold/15 text-[#9a712e] dark:text-gold">
            {isAnalyzing ? <LoaderCircle className="size-7 animate-spin" /> : <Target className="size-7" />}
          </span>
          <p className="mt-5 text-[0.66rem] font-bold uppercase tracking-[0.16em] text-primary">Full game review</p>
          <h1 className="mt-2 font-display text-[clamp(1.8rem,4vw,2.6rem)] font-semibold leading-tight tracking-tight">
            {info.white} vs {info.black}
          </h1>
          {isAnalyzing && progress ? (
            <>
              <p className="mt-4 text-sm font-semibold text-foreground">{progress.label}</p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{progress.detail}</p>
              <div className="mt-5">
                <Progress value={progress.percent} label="Review progress" />
              </div>
              <p className="mt-2 font-mono text-xs font-bold text-primary">{Math.round(progress.percent)}%</p>
            </>
          ) : (
            <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-muted-foreground">
              {analysis && Object.keys(analysis.positions).length > 0
                ? `${Object.keys(analysis.positions).length} position evaluations are saved, but the report is not complete yet. Resume the review in the workspace to unlock accuracy, classifications, critical moments and the full report.`
                : 'This game has not been analyzed yet. Run a full review in the workspace — Stockfish will do the work locally in your browser.'}
            </p>
          )}
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button asChild size="lg">
              <Link to={`/analysis/${game.id}?autostart=1`}>
                {isAnalyzing ? 'Open live workspace' : 'Analyze game'}
                <ArrowRight className="size-4" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link to="/games">Back to My games</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const white = completed.stats.white;
  const black = completed.stats.black;
  const opening = completed.opening;
  const engineInfo = completed.engine;

  return (
    <div className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-[radial-gradient(ellipse_at_top,rgba(23,105,76,0.12),transparent_64%)]" aria-hidden="true" />

      <div className="mx-auto max-w-[1240px] px-4 pb-16 pt-6 sm:px-6 lg:px-8 lg:pb-24">
        {/* Breadcrumb + actions */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 text-[0.74rem] font-semibold text-muted-foreground">
            <Link to="/games" className="inline-flex items-center gap-1 rounded-md px-1 py-0.5 transition-colors hover:text-foreground">
              <ArrowLeft className="size-3.5" />
              My games
            </Link>
            <span className="text-muted-foreground/40">/</span>
            <span>Full review</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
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
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => updatePreferences({ soundEnabled: !preferences.soundEnabled })}
              aria-label={preferences.soundEnabled ? 'Mute move sounds' : 'Enable move sounds'}
              title={preferences.soundEnabled ? 'Mute move sounds' : 'Enable move sounds'}
              className="h-9 bg-card"
            >
              {preferences.soundEnabled ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}
            </Button>
            <Button asChild variant="ghost" size="sm" className="h-9">
              <Link to={`/analysis/${game.id}`}>Open analysis board</Link>
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={handleExportPgn} className="h-9 bg-card">
              <FileDown className="size-3.5" />
              Export PGN
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={handleExportReport} className="h-9 bg-card">
              <Download className="size-3.5" />
              Export report
            </Button>
          </div>
        </div>

        {/* Hero */}
        <section className="relative mt-4 overflow-hidden rounded-[2rem] bg-[#0f261e] px-5 py-7 text-[#f4f0e6] shadow-lift sm:px-8 sm:py-9 lg:px-11 lg:py-11" aria-label="Game overview">
          <div className="pointer-events-none absolute inset-0 opacity-[0.055]" aria-hidden="true">
            <div
              className="h-full w-full"
              style={{
                backgroundImage:
                  'linear-gradient(45deg, transparent 46%, #f4efe5 46%, #f4efe5 54%, transparent 54%), linear-gradient(45deg, transparent 46%, #f4efe5 46%, #f4efe5 54%, transparent 54%)',
                backgroundSize: '70px 70px',
                backgroundPosition: '0 0, 35px 35px',
              }}
            />
          </div>
          <div className="pointer-events-none absolute -right-24 -top-28 size-[380px] rounded-full bg-gold/18 blur-[90px]" aria-hidden="true" />
          <div className="pointer-events-none absolute -bottom-32 left-1/4 size-[320px] rounded-full bg-[#2a8a68]/25 blur-[90px]" aria-hidden="true" />

          <div className="relative grid gap-9 lg:grid-cols-[1.08fr_0.92fr] lg:items-center lg:gap-12">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/30 bg-gold/12 px-2.5 py-1 text-[0.65rem] font-bold uppercase tracking-[0.15em] text-gold">
                  Full game review
                </span>
                <span className="rounded-full border border-white/12 bg-white/[0.05] px-2.5 py-1 text-[0.65rem] font-bold uppercase tracking-[0.13em] text-[#b7cdbf]">
                  Verified data · local Stockfish
                </span>
              </div>
              <h1 className="mt-4 font-display text-[clamp(2.15rem,5vw,3.7rem)] font-semibold leading-[0.98] tracking-[-0.038em] text-[#f7f3e9]">
                {info.white}
                <span className="mx-2.5 font-normal text-gold/85 sm:mx-4">vs</span>
                {info.black}
              </h1>
              <div className="mt-4 flex flex-wrap items-center gap-2 text-[0.78rem] font-semibold text-[#c9dad0]">
                <span className="rounded-lg border border-white/15 bg-white/[0.07] px-2.5 py-1 font-mono font-bold text-[#f7f3e9]">{game.result === '*' ? 'Unfinished' : game.result}</span>
                <span>{info.resultLabel}</span>
                <span className="text-white/25">·</span>
                <span>{info.dateLabel}</span>
                <span className="text-white/25">·</span>
                <span className="capitalize">{formatTimeControl(game.timeControl, game.timeClass)}</span>
                <span className="text-white/25">·</span>
                <span>{info.moveCount} moves</span>
              </div>

              <div className="mt-6 grid gap-2.5 sm:grid-cols-2">
                <div className="rounded-2xl border border-white/10 bg-white/[0.055] p-3.5">
                  <p className="flex items-center gap-1.5 text-[0.62rem] font-bold uppercase tracking-[0.14em] text-[#9ab3a5]">
                    <BookOpen className="size-3.5 text-gold" />
                    Opening identified
                  </p>
                  <p className="mt-1.5 text-[0.9rem] font-bold leading-snug text-[#f5f1e7]">
                    {opening.eco !== '—' && <span className="mr-1.5 font-mono text-gold">{opening.eco}</span>}
                    {opening.name}
                  </p>
                  {opening.variation && <p className="mt-0.5 text-[0.76rem] text-[#b7cdbf]">{opening.variation}</p>}
                </div>
                <div className="rounded-2xl border border-white/10 bg-white/[0.055] p-3.5">
                  <p className="text-[0.62rem] font-bold uppercase tracking-[0.14em] text-[#9ab3a5]">Final evaluation</p>
                  <p className="mt-1.5 font-mono text-[1.05rem] font-bold text-gold">
                    {finalEval ? (finalEval.mate === 0 ? 'Checkmate · #' : formatEvalShort(finalEval)) : '—'}
                  </p>
                  <p className="mt-0.5 text-[0.74rem] leading-relaxed text-[#b7cdbf]">
                    {finalEval?.mate === 0
                      ? game.result === '1-0' || game.result === '0-1'
                        ? `${game.result === '1-0' ? 'White' : 'Black'} delivered checkmate.`
                        : 'The final position is checkmate.'
                      : finalEval
                        ? (finalEval.cp ?? 0) > 30
                          ? `White finished ahead by ${((finalEval.cp ?? 0) / 100).toFixed(2)} pawns.`
                          : (finalEval.cp ?? 0) < -30
                            ? `Black finished ahead by ${(Math.abs(finalEval.cp ?? 0) / 100).toFixed(2)} pawns.`
                            : 'The game finished roughly balanced.'
                        : 'No final evaluation available.'}
                  </p>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-2">
                <Button asChild variant="gold" size="lg">
                  <Link to={`/practice/${game.id}`}>
                    <Target className="size-4" />
                    Practice your mistakes
                  </Link>
                </Button>
                <Button asChild variant="outline" size="lg" className="border-white/20 bg-transparent text-[#f4f0e6] hover:border-white/35 hover:bg-white/8">
                  <Link to={`/analysis/${game.id}`}>Explore interactively</Link>
                </Button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              {[
                { label: `White · ${info.white}${info.whiteElo ? ` (${info.whiteElo})` : ''}`, stats: white, accent: '#f4efe5', bar: 'bg-[#f4efe5]' },
                { label: `Black · ${info.black}${info.blackElo ? ` (${info.blackElo})` : ''}`, stats: black, accent: '#d4ab62', bar: 'bg-gold' },
              ].map((row) => (
                <div key={row.label} className="rounded-[1.35rem] border border-white/12 bg-white/[0.06] p-4 backdrop-blur-sm sm:p-5">
                  <p className="truncate text-[0.66rem] font-bold uppercase tracking-[0.12em] text-[#a9c0b2]">{row.label}</p>
                  <div className="mt-2.5 flex items-baseline gap-2">
                    <span className="font-display text-[3.1rem] font-semibold leading-none tracking-tight text-[#f7f3e9]">
                      {row.stats.moves > 0 ? row.stats.accuracy.toFixed(1) : '—'}
                    </span>
                    {row.stats.moves > 0 && <span className="font-display text-xl text-[#b7cdbf]">%</span>}
                  </div>
                  <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div className={cn('h-full rounded-full transition-[width] duration-700', row.bar)} style={{ width: `${row.stats.accuracy}%` }} />
                  </div>
                  <dl className="mt-4 grid grid-cols-3 gap-2 text-[0.68rem]">
                    <div>
                      <dt className="text-[#93aa9c]">Avg cp loss</dt>
                      <dd className="mt-0.5 font-mono text-[0.86rem] font-bold text-[#f5f1e7]">{Math.round(row.stats.averageCentipawnLoss)}</dd>
                    </div>
                    <div>
                      <dt className="text-[#93aa9c]">Blunders</dt>
                      <dd className="mt-0.5 font-mono text-[0.86rem] font-bold text-[#f5f1e7]">{row.stats.counts.blunder}</dd>
                    </div>
                    <div>
                      <dt className="text-[#93aa9c]">Mistakes</dt>
                      <dd className="mt-0.5 font-mono text-[0.86rem] font-bold text-[#f5f1e7]">{row.stats.counts.mistake}</dd>
                    </div>
                  </dl>
                </div>
              ))}
              <div className="sm:col-span-2 lg:col-span-1 xl:col-span-2">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.68rem] leading-relaxed text-[#93aa9c]">
                  <ShieldCheck className="size-3.5 text-[#7fd4ae]" />
                  Engine: {engineInfo ? `${engineInfo.name} · ${engineInfo.backend === 'multi' ? `${engineInfo.threads} threads` : 'single-threaded'}` : 'Stockfish WASM'}
                  {completed.durationMs ? ` · reviewed in ${(completed.durationMs / 1000).toFixed(1)}s` : ''}
                  {analysisSignatureLabel(completed.config.preset)}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Player statistics */}
        <section className="mt-10" aria-label="Player statistics">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-[0.66rem] font-bold uppercase tracking-[0.18em] text-primary">The numbers behind the result</p>
              <h2 className="mt-2 font-display text-[clamp(1.8rem,3.6vw,2.6rem)] font-semibold leading-tight tracking-[-0.03em]">Player statistics</h2>
            </div>
            <p className="max-w-md text-xs leading-relaxed text-muted-foreground sm:text-right">
              Accuracy uses KnightScope’s documented win-probability formula. Average centipawn loss is shown separately so you can read both signals.
            </p>
          </div>
          <div className="mt-5 grid gap-4 lg:grid-cols-2">
            <PlayerStatsCard color="w" name={info.white} rating={info.whiteElo} stats={white} />
            <PlayerStatsCard color="b" name={info.black} rating={info.blackElo} stats={black} />
          </div>
          <p className="mt-3 text-[0.72rem] leading-relaxed text-muted-foreground">
            Classification counts are exclusive; “missed wins” in the top row counts every move tagged as a missed win, including blunders and mistakes where a win was thrown away.
            <Link to="/settings" className="ml-1 font-semibold text-primary underline-offset-4 hover:underline">Tune engine strength and depth</Link>.
          </p>
        </section>

        {preferences.coachMode && (
          <div className="mt-10">
            <CoachGameNotesCard notes={buildCoachGameNotes(completed)} />
          </div>
        )}

        {/* Moment by moment */}
        <section className="mt-14" aria-label="Evaluation graph and board">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-[0.66rem] font-bold uppercase tracking-[0.18em] text-primary">Moment by moment</p>
              <h2 className="mt-2 font-display text-[clamp(1.8rem,3.6vw,2.6rem)] font-semibold leading-tight tracking-[-0.03em]">Where the game turned</h2>
            </div>
            <p className="max-w-md text-xs leading-relaxed text-muted-foreground sm:text-right">
              Click a point on the graph, a move in the list or a critical moment. The board, evaluation bar and explanation stay in sync.
            </p>
          </div>

          <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1.16fr)_minmax(0,0.84fr)] lg:grid-rows-[auto_1fr]">
            {/* Graph */}
            <div className="order-2 rounded-[1.5rem] border border-border/80 bg-card p-4 shadow-soft sm:p-5 lg:order-none lg:col-start-1 lg:row-start-1">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold">Interactive evaluation graph</h3>
                  <p className="mt-0.5 text-[0.7rem] text-muted-foreground">White advantage above zero · Black advantage below zero</p>
                </div>
                <div className="flex items-center gap-3 text-[0.66rem] font-semibold text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-[#2b7f61]" />White ahead</span>
                  <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-[#b6463b]" />Black ahead</span>
                </div>
              </div>
              <EvaluationGraph points={graphPoints} selectedPly={selectedPly} onSelectPly={(ply) => selectPly(ply)} totalMoves={total} height={300} />
              {selectedPoint && (
                <div className="mt-2 flex flex-col gap-2 rounded-2xl border border-border/70 bg-elevated/60 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-lg bg-primary/10 px-2.5 py-1 font-mono text-xs font-bold text-primary">{selectedPoint.label}</span>
                    <span className="rounded-lg bg-secondary px-2.5 py-1 font-mono text-xs font-bold text-foreground">{formatEvalShort(selectedPoint.evalWhite)}</span>
                    {selectedMove && (
                      <span className={cn('inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[0.68rem] font-bold', MOVE_CLASS_META[selectedMove.classification].chipClass)}>
                        <MoveClassIcon classification={selectedMove.classification} className="size-3.5" />
                        {MOVE_CLASS_META[selectedMove.classification].label}
                      </span>
                    )}
                  </div>
                  <span className="text-[0.7rem] text-muted-foreground">Mate scores sit on the graph edge and are labelled in the tooltip.</span>
                </div>
              )}
            </div>

            {/* Board */}
            <div id="review-board" className="order-1 scroll-mt-24 lg:order-none lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start">
              <div className="rounded-[1.5rem] border border-border/80 bg-card p-3 shadow-soft sm:p-4 lg:sticky lg:top-24">
                <div className="mb-2 flex items-center justify-between gap-2 px-1">
                  <div>
                    <p className="text-[0.62rem] font-bold uppercase tracking-[0.14em] text-primary">Synchronised board</p>
                    <h3 className="mt-0.5 font-display text-lg font-semibold leading-tight tracking-tight">{selectedPoint?.label ?? 'Select a move'}</h3>
                  </div>
                  <Button type="button" variant="ghost" size="icon-sm" onClick={() => setOrientation((value) => (value === 'white' ? 'black' : 'white'))} aria-label="Flip board" title="Flip board">
                    <ArrowUpDown className="size-4" />
                  </Button>
                </div>

                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2.5 sm:gap-x-3">
                  <PlayerBar
                    name={orientation === 'white' ? info.black : info.white}
                    rating={orientation === 'white' ? info.blackElo : info.whiteElo}
                    color={orientation === 'white' ? 'b' : 'w'}
                    active={Boolean(selectedStatus && !selectedStatus.isGameOver && selectedStatus.turn === (orientation === 'white' ? 'b' : 'w'))}
                    className="mb-1.5"
                  />
                  <div aria-hidden="true" />
                  <Chessboard
                    fen={selectedFen}
                    orientation={orientation}
                    interactive={false}
                    lastMove={selectedLastMove}
                    showCoordinates={preferences.showCoordinates}
                    bestMoveUci={selectedPosition?.bestMoveUci ?? null}
                    boardLabel={`Review board at ${selectedPoint?.label ?? 'selected position'}`}
                  />
                  <EvalBar value={selectedEval} orientation={orientation} />
                  <PlayerBar
                    name={orientation === 'white' ? info.white : info.black}
                    rating={orientation === 'white' ? info.whiteElo : info.blackElo}
                    color={orientation === 'white' ? 'w' : 'b'}
                    active={Boolean(selectedStatus && !selectedStatus.isGameOver && selectedStatus.turn === (orientation === 'white' ? 'w' : 'b'))}
                    className="mt-1.5"
                  />
                  <div aria-hidden="true" />
                </div>

                <div className="mt-3 rounded-2xl border border-border/70 bg-elevated/60 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[0.64rem] font-bold uppercase tracking-[0.13em] text-muted-foreground">Position after this move</p>
                    {selectedStatus?.isCheckmate ? (
                      <span className="rounded-full bg-gold/15 px-2 py-0.5 text-[0.62rem] font-bold uppercase tracking-[0.1em] text-[#8b6526] dark:text-gold">Checkmate</span>
                    ) : selectedMove ? (
                      <span className="rounded-full bg-secondary px-2 py-0.5 font-mono text-[0.64rem] font-bold text-muted-foreground">{formatEvalShort(selectedMove.evalAfter)}</span>
                    ) : null}
                  </div>
                  <p className="mt-1.5 text-[0.78rem] leading-relaxed text-muted-foreground">
                    {selectedMove?.explanation ?? 'The starting position. Choose any point on the graph or a move below to replay the game’s story here.'}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[0.68rem] text-muted-foreground">
                      {selectedPly === 0 ? 'Before move 1' : `Move ${Math.ceil(selectedPly / 2)}${selectedPly % 2 === 1 ? ' (White)' : ' (Black)'}`}
                    </span>
                    <Link
                      to={`/analysis/${game.id}?ply=${selectedPly}`}
                      className="inline-flex items-center gap-1 text-xs font-bold text-primary underline-offset-4 hover:underline"
                    >
                      Explore this position
                      <ArrowRight className="size-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            </div>

            {/* Details: insight + move list */}
            <div className="order-3 min-w-0 space-y-4 lg:order-none lg:col-start-1 lg:row-start-2">
              {preferences.coachMode && (
                <CoachPanel
                  lesson={coachLesson}
                  practiceHref={`/practice/${game.id}`}
                  voiceEnabled={preferences.coachVoice && preferences.soundEnabled}
                />
              )}
              <MoveInsightCard move={selectedMove} ply={selectedPly} />
              <section className="rounded-[1.5rem] border border-border/80 bg-card p-3 shadow-soft sm:p-4" aria-label="Move list">
                <div className="mb-2 flex items-center justify-between gap-2 px-1">
                  <div>
                    <h3 className="text-sm font-bold">Move list</h3>
                    <p className="text-[0.68rem] text-muted-foreground">Click any move to jump to it</p>
                  </div>
                  <span className="rounded-lg bg-secondary px-2 py-0.5 font-mono text-[0.66rem] font-bold text-muted-foreground">{total} plies</span>
                </div>
                <div className="thin-scrollbar max-h-[360px] overflow-y-auto pr-1">
                  <MoveList sans={game.moves} byPly={activeByPly} activePly={selectedPly} onSelectPly={(ply) => selectPly(ply)} />
                </div>
              </section>
            </div>
          </div>
        </section>

        {/* Critical moments */}
        {completed.criticalMoments.length > 0 && (
          <section className="mt-14" aria-label="Critical moments">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-[0.66rem] font-bold uppercase tracking-[0.18em] text-primary">Critical moments</p>
                <h2 className="mt-2 font-display text-[clamp(1.8rem,3.6vw,2.6rem)] font-semibold leading-tight tracking-[-0.03em]">The positions worth remembering</h2>
              </div>
              <p className="max-w-md text-xs leading-relaxed text-muted-foreground sm:text-right">
                Missed wins, the biggest swing, the first slip and the best defensive resource — each opens on the board above.
              </p>
            </div>
            <div className="mt-5 grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
              {completed.criticalMoments.map((moment) => {
                const active = selectedPly === moment.ply;
                const meta = MOVE_CLASS_META[moment.classification];
                return (
                  <button
                    key={moment.id}
                    type="button"
                    onClick={() => selectPly(moment.ply, true)}
                    aria-pressed={active}
                    className={cn(
                      'group flex flex-col rounded-[1.4rem] border p-4 text-left shadow-soft transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-5',
                      active ? 'border-primary/50 bg-primary/[0.055]' : 'border-border/80 bg-card',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[0.64rem] font-bold uppercase tracking-[0.14em] text-muted-foreground">{MOMENT_LABELS[moment.kind]}</span>
                      <span className={cn('inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[0.64rem] font-bold', meta.chipClass)}>
                        <MoveClassIcon classification={moment.classification} className="size-3" />
                        {MOVE_CLASS_META[moment.classification].label}
                      </span>
                    </div>
                    <p className="mt-2.5 font-mono text-[0.82rem] font-bold text-foreground">
                      {moment.moveNumber}
                      {moment.color === 'w' ? '.' : '…'} {moment.san}
                      <span className="ml-2 font-sans text-[0.72rem] font-semibold text-muted-foreground">
                        {formatEvalShort(moment.evalBeforeWhite)} → {formatEvalShort(moment.evalAfterWhite)}
                      </span>
                    </p>
                    <p className="mt-2 text-[0.82rem] leading-relaxed text-muted-foreground">{moment.description}</p>
                    <span className="mt-3 inline-flex items-center gap-1 text-[0.72rem] font-bold text-primary">
                      Show on board
                      <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Practice CTA */}
        <section className="relative mt-14 overflow-hidden rounded-[2rem] bg-[#123d2e] px-6 py-9 text-[#f4f0e6] shadow-lift sm:px-9 lg:px-12 lg:py-12">
          <div className="pointer-events-none absolute -right-20 -top-24 size-72 rounded-full bg-gold/20 blur-3xl" aria-hidden="true" />
          <div className="relative grid items-center gap-7 lg:grid-cols-[1fr_auto]">
            <div className="max-w-2xl">
              <p className="text-[0.66rem] font-bold uppercase tracking-[0.18em] text-gold">From review to improvement</p>
              <h2 className="mt-3 font-display text-[clamp(1.9rem,4vw,3rem)] font-semibold leading-[1.02] tracking-[-0.03em]">
                Don’t just read what went wrong. Practice it.
              </h2>
              <p className="mt-3 text-[0.95rem] leading-relaxed text-[#b7cdbf]">
                KnightScope turns your mistakes into training positions. Find the better move yourself, get instant engine feedback, and retry until the idea sticks.
              </p>
            </div>
            <div className="flex flex-col gap-2.5 sm:flex-row lg:flex-col xl:flex-row">
              <Button asChild size="xl" variant="gold">
                <Link to={`/practice/${game.id}`}>
                  <Target className="size-4" />
                  Practice your mistakes
                </Link>
              </Button>
              <Button asChild size="xl" variant="outline" className="border-white/20 text-[#f4f0e6] hover:border-white/35 hover:bg-white/8">
                <Link to="/games">All saved games</Link>
              </Button>
            </div>
          </div>
        </section>

        {/* Methodology footer */}
        <details className="group mt-6 rounded-2xl border border-border/70 bg-card/70 px-4 py-3.5 text-sm open:bg-card sm:px-5">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-bold text-foreground">
            <span className="inline-flex items-center gap-2">
              <ShieldCheck className="size-4 text-primary" />
              How this report was calculated
            </span>
            <span className="text-xs font-semibold text-muted-foreground group-open:hidden">Show methodology</span>
            <span className="hidden text-xs font-semibold text-muted-foreground group-open:inline">Hide methodology</span>
          </summary>
          <div className="mt-3 space-y-2.5 text-[0.82rem] leading-relaxed text-muted-foreground">
            <p><strong className="text-foreground">Accuracy.</strong> {completed.analysisMethod.accuracy}</p>
            <p><strong className="text-foreground">Classifications.</strong> {completed.analysisMethod.classification}</p>
            <p><strong className="text-foreground">Engine pass.</strong> {engineInfo ? `${engineInfo.name} (${engineInfo.backend === 'multi' ? `${engineInfo.threads} threads` : 'single-threaded'})` : 'Stockfish'} scanned every position at depth {completed.config.quickDepth} / {completed.config.quickMovetimeMs} ms, then revisited {completed.config.deepMoves} key move(s) at depth {completed.config.deepDepth} / {completed.config.deepMovetimeMs} ms with {completed.config.multipv} MultiPV candidate(s). All calculations ran in a Web Worker on this device and were saved to IndexedDB.</p>
            <p className="text-xs">KnightScope is independent and not affiliated with Chess.com. Accuracy and classifications are heuristic guidance, not Chess.com’s proprietary metrics or objective truth. Opening identification uses a bundled CC0 ECO book.</p>
          </div>
        </details>
      </div>
    </div>
  );
}

function analysisSignatureLabel(preset: string): string {
  return preset === 'custom' ? ' · custom settings' : ` · ${preset} preset`;
}
