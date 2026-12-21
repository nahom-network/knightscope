import { ArrowRight, BrainCircuit, CircleStop, ListVideo } from 'lucide-react';
import * as React from 'react';
import { Link, useLocation } from 'react-router';
import { toast } from 'sonner';
import { Progress } from '@/components/ui/progress';
import { cancelBatchAnalysis, useReviewRunnerState } from '@/features/game-analysis/review-runner';

export function BackgroundAnalysisDock() {
  const runner = useReviewRunnerState();
  const location = useLocation();
  const previousActiveRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    const previous = previousActiveRef.current;
    previousActiveRef.current = runner.active?.gameId ?? null;
    if (!previous || runner.active || runner.queue.length > 0) return;
    if (location.pathname.startsWith('/analysis/')) return;
    const last = runner.lastFinished;
    if (last?.status === 'complete') {
      toast.success('Background review ready', { description: `${last.title} is saved in My games with its full review.` });
    } else if (last?.status === 'error') {
      toast.error('Background review stopped', { description: last.error ?? `${last.title} could not be reviewed.` });
    }
  }, [runner.active, runner.queue.length, runner.lastFinished, location.pathname]);

  const active = runner.active;
  if (!active) return null;
  if (location.pathname === `/analysis/${active.gameId}`) return null;

  const waiting = runner.queue.length;
  const progress = active.progress;

  return (
    <aside
      className="fixed bottom-4 right-4 z-40 w-[min(360px,calc(100vw-2rem))] rounded-2xl border border-primary/30 bg-card/95 p-3.5 shadow-lift backdrop-blur-xl sm:bottom-6 sm:right-6"
      aria-label="Background analysis"
    >
      <div className="flex items-start gap-3">
        <span className="relative flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
          <BrainCircuit className="size-4.5" />
          <span className="absolute -right-0.5 -top-0.5 size-2.5 animate-pulse rounded-full border-2 border-card bg-gold" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-[0.62rem] font-bold uppercase tracking-[0.14em] text-primary">
            Background analysis
            {runner.batch && waiting > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-gold/15 px-1.5 py-0.5 text-[0.58rem] font-bold normal-case tracking-normal text-[#8b6526] dark:text-gold">
                <ListVideo className="size-2.5" />
                {waiting} queued
              </span>
            )}
          </p>
          <p className="mt-0.5 truncate text-[0.82rem] font-bold text-foreground">{active.title}</p>
          <p className="mt-0.5 truncate text-[0.7rem] text-muted-foreground">
            {progress.label}
            {progress.detail ? ` · ${progress.detail}` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={() => cancelBatchAnalysis()}
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={runner.batch ? 'Stop background batch' : 'Stop background analysis'}
          title={runner.batch ? 'Stop background batch' : 'Stop background analysis'}
        >
          <CircleStop className="size-4" />
        </button>
      </div>
      <div className="mt-3">
        <Progress value={progress.percent} label="Background analysis progress" />
      </div>
      <div className="mt-2.5 flex items-center justify-between gap-2">
        <span className="font-mono text-[0.68rem] font-bold text-primary">{Math.round(progress.percent)}%</span>
        <Link
          to={`/analysis/${active.gameId}${runner.batch ? '?batch=1' : ''}`}
          className="inline-flex items-center gap-1 text-[0.72rem] font-bold text-primary underline-offset-4 hover:underline"
        >
          Open workspace
          <ArrowRight className="size-3.5" />
        </Link>
      </div>
      <p className="mt-2 text-[0.66rem] leading-relaxed text-muted-foreground">
        You can switch pages, open a review or use Coach mode while Stockfish keeps working locally.
      </p>
    </aside>
  );
}
