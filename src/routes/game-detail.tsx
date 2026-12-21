import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  BarChart3,
  BookOpen,
  CalendarDays,
  Copy,
  Download,
  ExternalLink,
  FileText,
  LoaderCircle,
  Play,
  ShieldCheck,
  Target,
  Trash2,
  Trophy,
} from 'lucide-react';
import * as React from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { Chessboard } from '@/components/chessboard/chessboard';
import { EvalBar } from '@/components/evaluation/eval-bar';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { formatEvalShort, whiteEvalFromUci } from '@/features/game-analysis/evaluation';
import { exportGamePgn, gameDisplayInfo, treeFromRecord } from '@/lib/chess/game';
import { defaultBoardOrientation, type Orientation } from '@/lib/chess/board';
import type { GameRecord } from '@/lib/chess/types';
import { downloadText } from '@/lib/download';
import { deleteAnalysis, deleteGame, getAnalysis, getGame, type StoredAnalysis } from '@/lib/storage/repository';
import { cn, formatDate, formatTimeControl } from '@/lib/utils';

const SOURCE_LABELS: Record<GameRecord['source'], string> = {
  chesscom: 'Chess.com public archive',
  pgn: 'Uploaded PGN file',
  paste: 'Pasted PGN',
  fen: 'FEN position study',
  sample: 'Sample game',
};

async function copyToClipboard(text: string): Promise<void> {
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
  area.remove();
}

export function GameDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [game, setGame] = React.useState<GameRecord | null>(null);
  const [analysis, setAnalysis] = React.useState<StoredAnalysis | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [orientation, setOrientation] = React.useState<Orientation>('white');
  const orientationGameRef = React.useRef<string | null>(null);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [removingAnalysis, setRemovingAnalysis] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    if (!id) {
      setLoading(false);
      setError('No game was selected.');
      return;
    }
    Promise.all([getGame(id), getAnalysis(id)])
      .then(([loadedGame, loadedAnalysis]) => {
        if (!active) return;
        if (!loadedGame) {
          setError('This game is not saved in this browser. It may have been deleted or saved in another browser profile.');
          return;
        }
        setGame(loadedGame);
        setAnalysis(loadedAnalysis ?? null);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not read local storage.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  React.useEffect(() => {
    if (!game || game.id !== id || orientationGameRef.current === game.id) return;
    orientationGameRef.current = game.id;
    setOrientation(defaultBoardOrientation(game));
  }, [game, id]);

  if (loading) {
    return (
      <div className="mx-auto max-w-[1240px] px-4 py-8 sm:px-6 lg:px-8">
        <Skeleton className="h-4 w-44" />
        <Skeleton className="mt-4 h-12 w-2/3 max-w-xl" />
        <div className="mt-6 grid gap-5 lg:grid-cols-[340px_minmax(0,1fr)]">
          <Skeleton className="aspect-square w-full rounded-[18px]" />
          <Skeleton className="h-[420px] w-full rounded-2xl" />
        </div>
      </div>
    );
  }

  if (error || !game) {
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center px-4 py-24 text-center sm:px-6">
        <span className="flex size-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
          <AlertCircle className="size-7" />
        </span>
        <h1 className="mt-5 font-display text-3xl font-semibold tracking-tight">Game details unavailable</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{error ?? 'This saved game could not be found.'}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button asChild><Link to="/games">My saved games</Link></Button>
          <Button asChild variant="outline"><Link to="/analyze">Import a game</Link></Button>
        </div>
      </div>
    );
  }

  const info = gameDisplayInfo(game);
  const tree = treeFromRecord(game);
  const total = tree.moves.length;
  const finalFen = tree.fens[total] ?? game.initialFen;
  const lastMove = total > 0 && tree.moves[total - 1] ? { from: tree.moves[total - 1]!.from, to: tree.moves[total - 1]!.to } : null;
  const finalPosition = analysis?.positions[total];
  const finalLine = finalPosition?.lines[0];
  const finalEval = finalPosition && finalLine ? whiteEvalFromUci(finalLine.scoreCp, finalLine.mate, finalPosition.turn) : null;
  const completed = analysis?.status === 'complete' ? analysis : null;
  const partialCount = analysis ? Object.keys(analysis.positions ?? {}).length : 0;
  const pgn = exportGamePgn(game);
  const isFen = game.source === 'fen' || game.moves.length === 0;
  const headerEntries = Object.entries(game.headers);

  const copy = async (text: string, label: string) => {
    try {
      await copyToClipboard(text);
      toast.success(`${label} copied`);
    } catch {
      toast.error('Could not access the clipboard.');
    }
  };

  const exportPgn = () => {
    downloadText(`knightscope-${game.white}-vs-${game.black}.pgn`.replace(/[^a-z0-9._-]+/gi, '-').toLowerCase(), pgn);
    toast.success('PGN exported');
  };

  const confirmDelete = async () => {
    setDeleting(true);
    try {
      await deleteGame(game.id);
      toast.success('Saved game deleted from this browser');
      navigate('/games');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'The game could not be deleted.');
      setDeleting(false);
    }
  };

  const removeAnalysis = async () => {
    setRemovingAnalysis(true);
    try {
      await deleteAnalysis(game.id);
      setAnalysis(null);
      toast.success('Saved analysis removed; the game itself is still saved');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'The analysis could not be removed.');
    } finally {
      setRemovingAnalysis(false);
    }
  };

  return (
    <div className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
        <div className="paper-grid absolute inset-0 opacity-30 [mask-image:linear-gradient(to_bottom,black,transparent_48%)]" />
      </div>

      <div className="mx-auto max-w-[1240px] px-4 pb-16 pt-6 sm:px-6 lg:px-8 lg:pb-24">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link to="/games" className="inline-flex items-center gap-1.5 rounded-md px-1 py-1 text-[0.76rem] font-semibold text-muted-foreground transition-colors hover:text-foreground">
            <ArrowLeft className="size-3.5" />
            My saved games
          </Link>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button type="button" variant="outline" size="sm" onClick={() => void copy(pgn, 'PGN')} className="h-9 bg-card">
              <Copy className="size-3.5" />
              Copy PGN
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={exportPgn} className="h-9 bg-card">
              <Download className="size-3.5" />
              Export PGN
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setDeleteOpen(true)} className="h-9 text-muted-foreground hover:bg-destructive/10 hover:text-destructive">
              <Trash2 className="size-3.5" />
              Delete
            </Button>
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  'rounded-lg border px-2.5 py-1 font-mono text-[0.76rem] font-bold',
                  game.result === '1-0' || game.result === '0-1' ? 'border-foreground/12 bg-foreground/6 text-foreground' : 'border-gold/30 bg-gold/12 text-[#8b6526] dark:text-gold',
                )}
              >
                {game.result === '*' ? 'Unfinished' : game.result}
              </span>
              <span className="rounded-full bg-secondary px-2.5 py-1 text-[0.68rem] font-bold text-muted-foreground">{SOURCE_LABELS[game.source]}</span>
              {game.chesscom?.rated && <span className="rounded-full bg-secondary px-2.5 py-1 text-[0.68rem] font-bold text-muted-foreground">Rated</span>}
              {completed && (
                <span className="rounded-full bg-primary/12 px-2.5 py-1 text-[0.68rem] font-bold text-primary">Review complete</span>
              )}
            </div>
            <h1 className="mt-3 font-display text-[clamp(2rem,4.6vw,3.4rem)] font-semibold leading-[1.02] tracking-[-0.035em]">
              {isFen ? 'Position study' : `${info.white} vs ${info.black}`}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {info.resultLabel} · {info.dateLabel} · {formatTimeControl(game.timeControl, game.timeClass)} · {isFen ? 'Custom FEN position' : `${info.moveCount} moves`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {completed ? (
              <>
                <Button asChild size="lg">
                  <Link to={`/review/${game.id}`}>Open full review</Link>
                </Button>
                <Button asChild size="lg" variant="gold">
                  <Link to={`/practice/${game.id}`}><Target className="size-4" />Practice</Link>
                </Button>
              </>
            ) : (
              <Button asChild size="lg">
                <Link to={isFen ? `/analysis/${game.id}` : `/analysis/${game.id}?autostart=1`}>
                  {isFen ? 'Open position' : <Play className="size-4 fill-current" />}
                  {isFen ? 'Open position' : partialCount > 0 ? 'Resume analysis' : 'Analyze this game'}
                </Link>
              </Button>
            )}
            <Button asChild size="lg" variant="outline">
              <Link to={`/analysis/${game.id}`}>Analysis board</Link>
            </Button>
          </div>
        </div>

        <div className="mt-6 grid items-start gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
          {/* Position & preview */}
          <div className="space-y-4 lg:sticky lg:top-24">
            <section className="rounded-[1.5rem] border border-border/80 bg-card p-3 shadow-soft sm:p-4" aria-label="Position preview">
              <div className="mb-2 flex items-center justify-between gap-2 px-1">
                <div>
                  <p className="text-[0.62rem] font-bold uppercase tracking-[0.14em] text-primary">{isFen ? 'Study position' : 'Final position'}</p>
                  <p className="text-[0.68rem] text-muted-foreground">
                    {lastMove ? `After ${Math.ceil(total / 2)}${total % 2 === 0 ? '…' : '.'} ${tree.moves[total - 1]?.san}` : 'Before any moves'}
                  </p>
                </div>
                <Button type="button" variant="ghost" size="icon-sm" onClick={() => setOrientation((v) => (v === 'white' ? 'black' : 'white'))} aria-label="Flip board" title="Flip board">
                  <ArrowUpDown className="size-4" />
                </Button>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2.5">
                <Chessboard
                  fen={finalFen}
                  orientation={orientation}
                  interactive={false}
                  lastMove={lastMove}
                  bestMoveUci={completed ? finalPosition?.bestMoveUci ?? null : null}
                  boardLabel="Saved game final position"
                />
                <EvalBar value={finalEval} orientation={orientation} />
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-[0.7rem] text-muted-foreground">
                  {finalEval ? `Stockfish: ${formatEvalShort(finalEval)} from White’s perspective` : 'No completed engine evaluation yet'}
                </p>
                <button type="button" onClick={() => void copy(finalFen, 'FEN')} className="inline-flex items-center gap-1 text-[0.72rem] font-bold text-primary underline-offset-4 hover:underline">
                  <Copy className="size-3" />
                  Copy FEN
                </button>
              </div>
            </section>

            <section className="rounded-[1.45rem] border border-border/80 bg-card p-4 shadow-soft sm:p-5" aria-label="Game metadata">
              <h2 className="text-sm font-bold">Game details</h2>
              <dl className="mt-3 space-y-2.5 text-[0.8rem]">
                {[
                  { label: 'White', value: `${info.white}${info.whiteElo ? ` (${info.whiteElo})` : ''}` },
                  { label: 'Black', value: `${info.black}${info.blackElo ? ` (${info.blackElo})` : ''}` },
                  { label: 'Event', value: info.event },
                  { label: 'Site', value: game.site ?? game.headers.Site ?? '—' },
                  { label: 'Date', value: info.dateLabel },
                  { label: 'Round', value: game.headers.Round && game.headers.Round !== '?' ? game.headers.Round : '—' },
                  { label: 'Time control', value: `${formatTimeControl(game.timeControl, game.timeClass)}${game.timeClass ? ` · ${game.timeClass}` : ''}` },
                  { label: 'ECO / Opening', value: `${info.eco && info.eco !== '—' ? `${info.eco} · ` : ''}${info.opening ?? 'Not identified'}` },
                  { label: 'Result', value: game.result === '*' ? 'Unfinished' : `${game.result} (${info.resultLabel})` },
                  { label: 'Added to library', value: formatDate(game.createdAt, { dateStyle: 'medium', timeStyle: 'short' }) },
                  ...(analysis ? [{ label: 'Analysis updated', value: formatDate(analysis.updatedAt ?? analysis.createdAt, { dateStyle: 'medium', timeStyle: 'short' }) }] : []),
                ].map((row) => (
                  <div key={row.label} className="flex items-start justify-between gap-4 border-b border-border/50 pb-2.5 last:border-b-0 last:pb-0">
                    <dt className="shrink-0 text-muted-foreground">{row.label}</dt>
                    <dd className="min-w-0 break-words text-right font-semibold text-foreground">{row.value}</dd>
                  </div>
                ))}
              </dl>
              {game.sourceUrl && (
                <a href={game.sourceUrl} target="_blank" rel="noreferrer noopener" className="mt-4 inline-flex items-center gap-1.5 text-[0.76rem] font-bold text-primary underline-offset-4 hover:underline">
                  View original game on Chess.com
                  <ExternalLink className="size-3.5" />
                </a>
              )}
            </section>
          </div>

          {/* Analysis + PGN */}
          <div className="min-w-0 space-y-4">
            {completed ? (
              <section className="relative overflow-hidden rounded-[1.5rem] border border-border/80 bg-card p-5 shadow-soft sm:p-6" aria-label="Saved analysis summary">
                <div className="pointer-events-none absolute -right-16 -top-16 size-48 rounded-full bg-primary/10 blur-3xl" aria-hidden="true" />
                <div className="relative flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="inline-flex items-center gap-1.5 text-[0.64rem] font-bold uppercase tracking-[0.15em] text-primary">
                      <BarChart3 className="size-3.5" />
                      Completed local review
                    </p>
                    <h2 className="mt-1.5 font-display text-2xl font-semibold tracking-tight">Accuracy &amp; mistakes at a glance</h2>
                  </div>
                  <Button type="button" variant="ghost" size="sm" onClick={() => void removeAnalysis()} disabled={removingAnalysis} className="text-muted-foreground">
                    {removingAnalysis ? <LoaderCircle className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
                    Remove analysis only
                  </Button>
                </div>

                <div className="relative mt-4 grid gap-3 sm:grid-cols-2">
                  {[
                    { label: `White · ${info.white}`, stats: completed.stats.white, tone: 'bg-[#f6f1e6] text-[#1a2a22] border-black/10' },
                    { label: `Black · ${info.black}`, stats: completed.stats.black, tone: 'bg-[#17241e] text-[#f6f1e6] border-white/10' },
                  ].map((row) => (
                    <div key={row.label} className="rounded-2xl border border-border/70 bg-elevated/55 p-4">
                      <div className="flex items-center gap-2">
                        <span className={cn('size-3.5 rounded-full border', row.tone)} aria-hidden="true" />
                        <p className="truncate text-[0.78rem] font-bold">{row.label}</p>
                      </div>
                      <p className="mt-2.5 font-display text-[2.8rem] font-semibold leading-none tracking-tight text-primary">{row.stats.moves > 0 ? `${row.stats.accuracy.toFixed(1)}%` : '—'}</p>
                      <p className="mt-1 text-[0.72rem] text-muted-foreground">accuracy · {Math.round(row.stats.averageCentipawnLoss)} avg cp loss</p>
                      <div className="mt-3 flex flex-wrap gap-1.5 text-[0.68rem]">
                        <span className="rounded-lg bg-secondary px-2 py-1 font-semibold">{row.stats.counts.brilliant} brilliant</span>
                        <span className="rounded-lg bg-secondary px-2 py-1 font-semibold">{row.stats.counts.blunder} blunder{row.stats.counts.blunder === 1 ? '' : 's'}</span>
                        <span className="rounded-lg bg-secondary px-2 py-1 font-semibold">{row.stats.counts.mistake} mistake{row.stats.counts.mistake === 1 ? '' : 's'}</span>
                        <span className="rounded-lg bg-secondary px-2 py-1 font-semibold">{row.stats.missedWins} missed win{row.stats.missedWins === 1 ? '' : 's'}</span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="relative mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/70 bg-elevated/45 px-4 py-3">
                  <p className="text-[0.78rem] text-muted-foreground">
                    <BookOpen className="mr-1.5 inline size-3.5 text-primary" />
                    {completed.opening.eco !== '—' ? `${completed.opening.eco} · ` : ''}{completed.opening.name}
                    {completed.criticalMoments.length > 0 ? ` · ${completed.criticalMoments.length} critical moment${completed.criticalMoments.length === 1 ? '' : 's'}` : ''}
                  </p>
                  <Button asChild size="sm">
                    <Link to={`/review/${game.id}`}>
                      Read full review
                      <ArrowRight className="size-3.5" />
                    </Link>
                  </Button>
                </div>
              </section>
            ) : (
              <section className="rounded-[1.5rem] border border-dashed border-border bg-card/75 p-5 sm:p-6" aria-label="Analysis status">
                <div className="flex items-start gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-gold/15 text-[#9a712e] dark:text-gold">
                    <Trophy className="size-5" />
                  </span>
                  <div>
                    <h2 className="font-display text-xl font-semibold tracking-tight">{partialCount > 0 ? 'Analysis partially saved' : 'No review saved yet'}</h2>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                      {partialCount > 0
                        ? `${partialCount} position evaluation${partialCount === 1 ? '' : 's'} are saved locally. Open the workspace to resume the review and unlock the full report.`
                        : isFen
                          ? 'Open this FEN study in the analysis workspace to explore candidate moves and principal variations live.'
                          : 'A local Stockfish review produces accuracy, move classifications, an evaluation graph, critical moments and practice positions. It usually takes under a minute for a club game.'}
                    </p>
                    <Button asChild size="sm" className="mt-4">
                      <Link to={isFen ? `/analysis/${game.id}` : `/analysis/${game.id}?autostart=1`}>
                        {isFen ? 'Open position' : <Play className="size-3.5 fill-current" />}
                        {isFen ? 'Open position' : partialCount > 0 ? 'Resume analysis' : 'Analyze this game'}
                      </Link>
                    </Button>
                  </div>
                </div>
              </section>
            )}

            <section className="rounded-[1.5rem] border border-border/80 bg-card p-4 shadow-soft sm:p-5" aria-label="PGN source">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="inline-flex items-center gap-2 text-sm font-bold">
                    <FileText className="size-4 text-primary" />
                    Stored PGN
                  </h2>
                  <p className="mt-0.5 text-[0.72rem] text-muted-foreground">Original comments, clock annotations and variations are preserved for imported games.</p>
                </div>
                <div className="flex gap-1.5">
                  <Button type="button" variant="outline" size="sm" onClick={() => void copy(pgn, 'PGN')}>
                    <Copy className="size-3.5" />
                    Copy
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={exportPgn}>
                    <Download className="size-3.5" />
                    Download
                  </Button>
                </div>
              </div>
              <pre className="thin-scrollbar mt-3 max-h-[340px] overflow-auto rounded-2xl border border-border/70 bg-elevated/65 p-4 font-mono text-[0.72rem] leading-relaxed text-foreground">{pgn}</pre>
            </section>

            {headerEntries.length > 0 && (
              <section className="rounded-[1.5rem] border border-border/80 bg-card p-4 shadow-soft sm:p-5" aria-label="PGN headers">
                <h2 className="text-sm font-bold">PGN headers</h2>
                <dl className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
                  {headerEntries.map(([key, value]) => (
                    <div key={key} className="flex items-start justify-between gap-3 border-b border-border/50 pb-2 text-[0.76rem]">
                      <dt className="shrink-0 font-mono text-muted-foreground">{key}</dt>
                      <dd className="min-w-0 break-all text-right font-medium text-foreground">{value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}

            <p className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-center text-[0.7rem] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5"><ShieldCheck className="size-3.5 text-primary" />Saved only in this browser</span>
              <span className="inline-flex items-center gap-1.5"><CalendarDays className="size-3.5" />Analyzed locally with Stockfish WASM</span>
            </p>
          </div>
        </div>
      </div>

      <Dialog open={deleteOpen} onOpenChange={(open) => !open && !deleting && setDeleteOpen(false)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete this saved game?</DialogTitle>
            <DialogDescription>
              {info.title} and its complete local analysis will be removed from this browser. Export the PGN first if you want to keep a copy. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDeleteOpen(false)} disabled={deleting}>Keep it</Button>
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
