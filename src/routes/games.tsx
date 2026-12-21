import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  LoaderCircle,
  Play,
  Plus,
  Search,
  Sparkles,
  Target,
  Trash2,
  Trophy,
} from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { formatEvalShort, whiteEvalFromUci } from '@/features/game-analysis/evaluation';
import { useReviewRunnerState } from '@/features/game-analysis/review-runner';
import { exportGamePgn, gameDisplayInfo } from '@/lib/chess/game';
import type { GameSource } from '@/lib/chess/types';
import { downloadText } from '@/lib/download';
import { deleteGame, listAnalyses, listGames, listReviews, type StoredAnalysis, type StoredGame, type StoredReview } from '@/lib/storage/repository';
import { cn, formatDate } from '@/lib/utils';

type StatusFilter = 'all' | 'reviewed' | 'unreviewed';
type SortMode = 'recent' | 'oldest' | 'accuracy';

interface LibraryItem {
  game: StoredGame;
  analysis: StoredAnalysis | null;
  review: StoredReview | null;
  updatedAt: number;
  reviewedAt: number | null;
  lastViewedAt: number | null;
}

const SOURCE_LABELS: Record<GameSource, string> = {
  chesscom: 'Chess.com',
  pgn: 'PGN upload',
  paste: 'Pasted PGN',
  fen: 'FEN position',
  sample: 'Sample',
};

function analyzeState(analysis: StoredAnalysis | null): { label: string; tone: string; complete: boolean; partial: boolean } {
  if (analysis?.status === 'complete') return { label: 'Review complete', tone: 'bg-primary/12 text-primary', complete: true, partial: false };
  if (analysis && Object.keys(analysis.positions ?? {}).length > 0) {
    return { label: `${Object.keys(analysis.positions).length} positions saved`, tone: 'bg-gold/15 text-[#8b6526] dark:text-gold', complete: false, partial: true };
  }
  return { label: 'Not reviewed yet', tone: 'bg-secondary text-muted-foreground', complete: false, partial: false };
}

function finalEvalLabel(analysis: StoredAnalysis | null, totalMoves: number): string | null {
  if (analysis?.status !== 'complete') return null;
  const final = analysis.positions[totalMoves];
  const line = final?.lines[0];
  if (!final || !line) return null;
  return formatEvalShort(whiteEvalFromUci(line.scoreCp, line.mate, final.turn));
}

export function GamesPage() {
  const runner = useReviewRunnerState();
  const [items, setItems] = React.useState<LibraryItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>('all');
  const [sort, setSort] = React.useState<SortMode>('recent');
  const [deleteTarget, setDeleteTarget] = React.useState<LibraryItem | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [games, analyses, reviews] = await Promise.all([listGames(), listAnalyses(), listReviews()]);
      const byGame = new Map<string, StoredAnalysis>(analyses.map((analysis) => [analysis.gameId, analysis]));
      const reviewByGame = new Map<string, StoredReview>(reviews.map((review) => [review.gameId, review]));
      const merged: LibraryItem[] = games.map((game) => {
        const analysis = byGame.get(game.id) ?? null;
        const review = reviewByGame.get(game.id) ?? null;
        const analysisTime = analysis?.completedAt ?? analysis?.updatedAt ?? 0;
        const reviewedAt =
          analysis?.status === 'complete' ? (review?.reviewedAt ?? analysis.completedAt ?? analysisTime) : (review?.reviewedAt ?? null);
        return {
          game,
          analysis,
          review,
          updatedAt: Math.max(game.updatedAt ?? 0, analysisTime),
          reviewedAt,
          lastViewedAt: review?.lastViewedAt ?? null,
        };
      });
      setItems(merged);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Saved games could not be read from this browser.');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  // Refresh the library live when a background review finishes.
  const lastFinishedAt = runner.lastFinished?.at ?? null;
  React.useEffect(() => {
    if (lastFinishedAt) void load();
  }, [lastFinishedAt, load]);

  const filtered = React.useMemo(() => {
    const needle = search.trim().toLowerCase();
    const filteredItems = items.filter(({ game, analysis }) => {
      const complete = analysis?.status === 'complete';
      if (statusFilter === 'reviewed' && !complete) return false;
      if (statusFilter === 'unreviewed' && complete) return false;
      if (!needle) return true;
      const info = gameDisplayInfo(game);
      return [info.white, info.black, info.opening ?? '', info.eco ?? '', info.event, game.source, game.moves.join(' ').slice(0, 200)]
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
    return filteredItems.sort((a, b) => {
      if (sort === 'oldest') return a.game.createdAt - b.game.createdAt;
      if (sort === 'accuracy') {
        const aAcc = a.analysis?.status === 'complete' ? Math.max(a.analysis.stats.white.accuracy, a.analysis.stats.black.accuracy) : -1;
        const bAcc = b.analysis?.status === 'complete' ? Math.max(b.analysis.stats.white.accuracy, b.analysis.stats.black.accuracy) : -1;
        return bAcc - aAcc || b.updatedAt - a.updatedAt;
      }
      return b.updatedAt - a.updatedAt;
    });
  }, [items, search, statusFilter, sort]);

  const reviewedCount = items.filter((item) => item.analysis?.status === 'complete').length;
  const reviewedItems = React.useMemo(
    () =>
      items
        .filter((item) => item.analysis?.status === 'complete')
        .sort((a, b) => (b.lastViewedAt ?? b.reviewedAt ?? b.updatedAt) - (a.lastViewedAt ?? a.reviewedAt ?? a.updatedAt)),
    [items],
  );
  const showReviewedShelf = reviewedItems.length > 0 && statusFilter !== 'unreviewed' && !search.trim();

  const exportPgn = (item: LibraryItem) => {
    try {
      const pgn = exportGamePgn(item.game);
      downloadText(`knightscope-${item.game.white}-vs-${item.game.black}.pgn`.replace(/[^a-z0-9._-]+/gi, '-').toLowerCase(), pgn);
      toast.success('PGN exported');
    } catch {
      toast.error('The PGN could not be exported.');
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteGame(deleteTarget.game.id);
      setItems((prev) => prev.filter((item) => item.game.id !== deleteTarget.game.id));
      toast.success('Game and its local analysis were deleted');
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'The game could not be deleted.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
        <div className="paper-grid absolute inset-0 opacity-35 [mask-image:linear-gradient(to_bottom,black,transparent_50%)]" />
        <div className="absolute -right-40 -top-32 size-[480px] rounded-full bg-[radial-gradient(circle,rgba(23,105,76,0.12),transparent_66%)]" />
      </div>

      <div className="mx-auto max-w-[1240px] px-4 pb-16 pt-8 sm:px-6 sm:pt-10 lg:px-8 lg:pb-24">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-2 text-[0.68rem] font-bold uppercase tracking-[0.2em] text-primary">
              <span className="h-px w-6 bg-primary/50" />
              Your private library
            </p>
            <h1 className="mt-4 font-display text-[clamp(2.25rem,5vw,3.65rem)] font-semibold leading-[0.98] tracking-[-0.04em]">
              Saved games &amp; reviews.
            </h1>
            <p className="mt-3.5 max-w-xl text-[0.95rem] leading-relaxed text-muted-foreground">
              Everything here is stored in IndexedDB on this device and nowhere else. Reopen an analysis board, read a full review, practice
              your mistakes or export the original PGN.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link to="/analyze?mode=fen">
                <Target className="size-4" />
                Analyze a FEN
              </Link>
            </Button>
            <Button asChild>
              <Link to="/analyze">
                <Plus className="size-4" />
                Import or analyze a game
              </Link>
            </Button>
          </div>
        </div>

        {!loading && !error && showReviewedShelf && (
          <section className="mt-7 rounded-[1.4rem] border border-primary/25 bg-primary/[0.035] p-4 shadow-soft sm:p-5" aria-label="Reviewed games">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="text-[0.64rem] font-bold uppercase tracking-[0.16em] text-primary">Saved in IndexedDB</p>
                <h2 className="mt-1 font-display text-[1.55rem] font-semibold leading-tight tracking-tight">Reviewed games</h2>
                <p className="mt-1 text-[0.78rem] text-muted-foreground">
                  Your finished reviews are kept here so you never have to guess whether you already analyzed a game.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-2.5 py-1 text-[0.66rem] font-bold text-primary">
                <CheckCircle2 className="size-3.5" />
                {reviewedItems.length} reviewed
              </span>
            </div>
            <ul className="mt-4 grid gap-2.5 md:grid-cols-2">
              {reviewedItems.map((item) => {
                const info = gameDisplayInfo(item.game);
                const isFen = item.game.source === 'fen' || item.game.moves.length === 0;
                const title = isFen ? 'Position study' : `${info.white} — ${info.black}`;
                const accWhite = item.analysis?.status === 'complete' ? item.analysis.stats.white.accuracy.toFixed(1) : '—';
                const accBlack = item.analysis?.status === 'complete' ? item.analysis.stats.black.accuracy.toFixed(1) : '—';
                const seenLabel = item.lastViewedAt
                  ? `Last opened ${formatDate(item.lastViewedAt, { month: 'short', day: 'numeric', year: 'numeric' })}`
                  : 'Review ready — not opened yet';
                return (
                  <li key={`reviewed-${item.game.id}`} className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-card p-3.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 truncate text-[0.84rem] font-bold text-foreground">
                        <CheckCircle2 className="size-4 shrink-0 text-primary" />
                        {title}
                      </p>
                      <p className="mt-1 text-[0.68rem] text-muted-foreground">
                        {seenLabel} · White {accWhite}% · Black {accBlack}%
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      <Button asChild size="sm" variant="outline" className="h-8 bg-card">
                        <Link to={`/review/${item.game.id}`}>Open review</Link>
                      </Button>
                      <Button asChild size="sm" variant="gold" className="h-8">
                        <Link to={`/practice/${item.game.id}`}>Practice</Link>
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {/* Toolbar */}
        {!loading && !error && items.length > 0 && (
          <div className="mt-7 flex flex-col gap-2.5 rounded-[1.35rem] border border-border/80 bg-card p-3 shadow-soft sm:flex-row sm:items-center sm:p-3.5">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search players, opening, event or moves…"
                aria-label="Search saved games"
                className="h-10 pl-9"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by review status">
              {(
                [
                  { id: 'all', label: `All (${items.length})` },
                  { id: 'reviewed', label: `Reviewed (${reviewedCount})` },
                  { id: 'unreviewed', label: `To review (${items.length - reviewedCount})` },
                ] as Array<{ id: StatusFilter; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={statusFilter === tab.id}
                  onClick={() => setStatusFilter(tab.id)}
                  className={cn(
                    'h-10 rounded-full border px-3.5 text-[0.76rem] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    statusFilter === tab.id ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-elevated/60 text-muted-foreground hover:text-foreground',
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <Select value={sort} onValueChange={(value) => setSort(value as SortMode)}>
              <SelectTrigger className="h-10 w-[158px]" aria-label="Sort saved games">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="recent">Recently updated</SelectItem>
                <SelectItem value="oldest">Oldest first</SelectItem>
                <SelectItem value="accuracy">Highest accuracy</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}

        {loading && (
          <div className="mt-7 grid gap-4 md:grid-cols-2 xl:grid-cols-3" aria-busy="true">
            {[0, 1, 2, 3, 4, 5].map((item) => (
              <div key={item} className="rounded-[1.5rem] border border-border/70 bg-card p-5">
                <div className="flex items-center justify-between">
                  <Skeleton className="h-6 w-14 rounded-lg" />
                  <Skeleton className="h-5 w-20 rounded-full" />
                </div>
                <Skeleton className="mt-4 h-6 w-3/4" />
                <Skeleton className="mt-2 h-4 w-1/2" />
                <Skeleton className="mt-5 h-16 w-full rounded-xl" />
                <div className="mt-4 flex gap-2">
                  <Skeleton className="h-9 flex-1 rounded-full" />
                  <Skeleton className="h-9 w-10 rounded-full" />
                </div>
              </div>
            ))}
          </div>
        )}

        {error && (
          <div role="alert" className="mt-8 flex items-start gap-3 rounded-2xl border border-destructive/25 bg-destructive/8 p-5">
            <AlertCircle className="mt-0.5 size-5 shrink-0 text-destructive" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-destructive">Your local library could not be opened</p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{error}</p>
              <Button type="button" variant="outline" size="sm" onClick={() => void load()} className="mt-3 bg-card">
                Try again
              </Button>
            </div>
          </div>
        )}

        {!loading && !error && items.length === 0 && (
          <div className="mt-8 flex flex-col items-center rounded-[1.75rem] border border-dashed border-border bg-card/70 px-6 py-16 text-center">
            <span className="flex size-16 items-center justify-center rounded-[1.3rem] bg-primary/10 text-primary">
              <Trophy className="size-7" />
            </span>
            <h2 className="mt-5 font-display text-[1.9rem] font-semibold tracking-tight">Your library is ready for its first game</h2>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
              Import a PGN, paste a game, look up your Chess.com username or analyze a FEN position. Saved games and completed reviews will
              appear here — on this device only.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              <Button asChild size="lg">
                <Link to="/analyze">
                  <Sparkles className="size-4" />
                  Analyze your first game
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link to="/analyze?mode=fen">Try a FEN position</Link>
              </Button>
            </div>
          </div>
        )}

        {!loading && !error && items.length > 0 && filtered.length === 0 && (
          <div className="mt-8 flex flex-col items-center rounded-[1.75rem] border border-dashed border-border bg-card/70 px-6 py-14 text-center">
            <span className="flex size-12 items-center justify-center rounded-2xl bg-secondary text-muted-foreground">
              <Search className="size-5" />
            </span>
            <h2 className="mt-4 font-display text-2xl font-semibold tracking-tight">No saved games match</h2>
            <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted-foreground">Try a different search, or switch the review-status filter.</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-4"
              onClick={() => {
                setSearch('');
                setStatusFilter('all');
              }}
            >
              Clear search and filters
            </Button>
          </div>
        )}

        {!loading && !error && filtered.length > 0 && (
          <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filtered.map((item) => {
              const info = gameDisplayInfo(item.game);
              const state = analyzeState(item.analysis);
              const isFen = item.game.source === 'fen' || item.game.moves.length === 0;
              const totalMoves = item.game.moves.length;
              const finalEval = finalEvalLabel(item.analysis, totalMoves);
              const accWhite = item.analysis?.status === 'complete' ? item.analysis.stats.white.accuracy : null;
              const accBlack = item.analysis?.status === 'complete' ? item.analysis.stats.black.accuracy : null;
              const openingText = item.analysis?.opening?.name ?? info.opening;
              const eco = item.analysis?.opening?.eco ?? info.eco;
              return (
                <article key={item.game.id} className="group flex flex-col rounded-[1.5rem] border border-border/80 bg-card p-5 shadow-soft transition-all duration-300 hover:-translate-y-1 hover:shadow-lift">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        'rounded-lg border px-2 py-1 font-mono text-[0.72rem] font-bold',
                        item.game.result === '1-0' || item.game.result === '0-1'
                          ? 'border-foreground/12 bg-foreground/6 text-foreground'
                          : 'border-gold/30 bg-gold/12 text-[#8b6526] dark:text-gold',
                      )}
                    >
                      {item.game.result === '*' ? 'Unfinished' : item.game.result}
                    </span>
                    <span className={cn('rounded-full px-2.5 py-1 text-[0.64rem] font-bold', state.tone)}>{state.label}</span>
                  </div>

                  <Link to={`/games/${item.game.id}`} className="mt-3.5 block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <h2 className="line-clamp-2 font-display text-[1.35rem] font-semibold leading-[1.12] tracking-tight transition-colors group-hover:text-primary">
                      {isFen ? 'Position study' : `${info.white} vs ${info.black}`}
                    </h2>
                  </Link>
                  {(info.whiteElo || info.blackElo) && !isFen && (
                    <p className="mt-1 font-mono text-[0.7rem] font-semibold text-muted-foreground">
                      {info.whiteElo ?? '—'} vs {info.blackElo ?? '—'}
                    </p>
                  )}
                  <p className="mt-2 flex items-center gap-1.5 text-[0.76rem] text-muted-foreground">
                    <BookOpen className="size-3.5 shrink-0 text-primary" />
                    <span className="truncate">
                      {eco && eco !== '—' ? <span className="mr-1 font-mono font-bold text-foreground/75">{eco}</span> : null}
                      {openingText ?? 'Opening not identified'}
                    </span>
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.7rem] text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="size-3" />
                      {formatDate(item.updatedAt, { month: 'short', day: 'numeric', year: 'numeric' })}
                    </span>
                    <span>{info.timeControlLabel}</span>
                    {!isFen && <span>{info.moveCount} moves</span>}
                    <span className="rounded-md bg-secondary px-1.5 py-0.5 font-semibold">{SOURCE_LABELS[item.game.source]}</span>
                  </div>

                  {/* Analysis / status block */}
                  {state.complete && item.analysis ? (
                    <div className="mt-4 rounded-2xl border border-border/70 bg-elevated/55 p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="inline-flex items-center gap-1.5 text-[0.66rem] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                          <BarChart3 className="size-3.5 text-primary" />
                          Accuracy
                        </p>
                        {finalEval && <span className="rounded-md bg-secondary px-1.5 py-0.5 font-mono text-[0.66rem] font-bold text-foreground">Final {finalEval}</span>}
                      </div>
                      <div className="mt-2.5 grid grid-cols-2 gap-3">
                        {[
                          { label: 'White', accuracy: accWhite ?? 0, tone: 'bg-primary' },
                          { label: 'Black', accuracy: accBlack ?? 0, tone: 'bg-gold' },
                        ].map((row) => (
                          <div key={row.label}>
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="text-[0.68rem] font-semibold text-muted-foreground">{row.label}</span>
                              <span className="font-mono text-[0.86rem] font-bold">{row.accuracy.toFixed(1)}%</span>
                            </div>
                            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-secondary">
                              <div className={cn('h-full rounded-full', row.tone)} style={{ width: `${row.accuracy}%` }} />
                            </div>
                          </div>
                        ))}
                      </div>
                      <p className="mt-2.5 text-[0.68rem] text-muted-foreground">
                        {item.analysis.stats.white.counts.blunder} white blunder{item.analysis.stats.white.counts.blunder === 1 ? '' : 's'} · {item.analysis.stats.black.counts.blunder} black blunder{item.analysis.stats.black.counts.blunder === 1 ? '' : 's'}
                        {item.analysis.criticalMoments.length > 0 ? ` · ${item.analysis.criticalMoments.length} critical moment${item.analysis.criticalMoments.length === 1 ? '' : 's'}` : ''}
                      </p>
                      <p className="mt-1 text-[0.66rem] font-semibold text-primary">
                        {item.lastViewedAt ? `Opened review ${formatDate(item.lastViewedAt, { month: 'short', day: 'numeric' })}` : 'Review not opened yet'}
                      </p>
                    </div>
                  ) : (
                    <div className="mt-4 rounded-2xl border border-dashed border-border bg-elevated/35 p-3.5">
                      <p className="flex items-start gap-2 text-[0.76rem] leading-relaxed text-muted-foreground">
                        {state.partial ? <LoaderCircle className="mt-0.5 size-3.5 shrink-0 text-gold" /> : <FileText className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />}
                        {state.partial
                          ? 'A review was started but not finished. Resume it in the workspace to unlock the full report.'
                          : isFen
                            ? 'Open this position in the interactive board to explore lines with Stockfish live.'
                            : 'Run a local Stockfish review to see accuracy, classifications, critical moments and practice positions.'}
                      </p>
                    </div>
                  )}

                  <div className="mt-4 flex flex-wrap items-center gap-1.5 pt-0.5">
                    {state.complete ? (
                      <>
                        <Button asChild size="sm" className="h-9 flex-1">
                          <Link to={`/review/${item.game.id}`}>
                            View review
                            <ArrowRight className="size-3.5" />
                          </Link>
                        </Button>
                        <Button asChild size="sm" variant="gold" className="h-9">
                          <Link to={`/practice/${item.game.id}`} aria-label="Practice mistakes">
                            <Target className="size-3.5" />
                            Practice
                          </Link>
                        </Button>
                      </>
                    ) : (
                      <Button asChild size="sm" className="h-9 flex-1">
                        <Link to={isFen ? `/analysis/${item.game.id}` : `/analysis/${item.game.id}?autostart=1`}>
                          <Play className="size-3.5 fill-current" />
                          {isFen ? 'Open position' : state.partial ? 'Resume analysis' : 'Analyze game'}
                        </Link>
                      </Button>
                    )}
                    <Button asChild variant="outline" size="icon-sm" className="size-9 bg-transparent" aria-label="Game details" title="Game details">
                      <Link to={`/games/${item.game.id}`}>
                        <FileText className="size-4" />
                      </Link>
                    </Button>
                    <Button type="button" variant="outline" size="icon-sm" className="size-9 bg-transparent" aria-label="Export PGN" title="Export PGN" onClick={() => exportPgn(item)}>
                      <Download className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="size-9 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      aria-label={`Delete game ${info.title}`}
                      title="Delete saved game"
                      onClick={() => setDeleteTarget(item)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {!loading && !error && items.length > 0 && (
          <p className="mt-6 flex items-center justify-center gap-2 text-center text-[0.72rem] text-muted-foreground">
            <ShieldCheckIcon />
            {items.length} game{items.length === 1 ? '' : 's'} stored locally · {reviewedCount} reviewed · nothing is synced to a server
          </p>
        )}
      </div>

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && !deleting && setDeleteTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete this saved game?</DialogTitle>
            <DialogDescription>
              {deleteTarget
                ? `${deleteTarget.game.white} vs ${deleteTarget.game.black} and its complete analysis will be removed from this browser. This cannot be undone.`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              Keep it
            </Button>
            <Button type="button" variant="destructive" onClick={() => void confirmDelete()} disabled={deleting}>
              {deleting ? <LoaderCircle className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
              Delete permanently
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ShieldCheckIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-3.5 text-primary" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 13c0 5-3.5 7.5-7.7 9a1 1 0 0 1-.6 0C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.2-2.6a1.2 1.2 0 0 1 1.6 0C14.5 3.8 17 5 19 5a1 1 0 0 1 1 1z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}
