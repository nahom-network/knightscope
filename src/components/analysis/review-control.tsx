import { ArrowRight, BrainCircuit, CheckCircle2, CircleStop, Play, RotateCcw, Settings2, Target, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { PRESET_META, type EngineConfig } from '@/features/engine/config';
import type { AnalysisProgress, AnalysisRecord } from '@/features/game-analysis/types';
import { cn } from '@/lib/utils';

export function ReviewControl({
  gameId,
  hasMoves,
  analysis,
  isAnalyzing,
  progress,
  canResume,
  engineError,
  config,
  onStart,
  onStop,
  onOpenSettings,
  className,
}: {
  gameId: string;
  hasMoves: boolean;
  analysis: AnalysisRecord | null;
  isAnalyzing: boolean;
  progress: AnalysisProgress | null;
  canResume: boolean;
  engineError: string | null;
  config: EngineConfig;
  onStart: (options?: { resume?: boolean }) => void;
  onStop: () => void;
  onOpenSettings: () => void;
  className?: string;
}) {
  if (!hasMoves) return null;

  const completed = analysis?.status === 'complete';
  const savedPositions = analysis ? Object.keys(analysis.positions ?? {}).length : 0;
  const totalPositions = analysis?.progress.total ?? 0;
  const presetLabel = config.preset === 'custom' ? 'Custom' : PRESET_META[config.preset].label;

  if (isAnalyzing) {
    const current = progress ?? {
      stage: 'preparing',
      current: 0,
      total: 0,
      percent: 0,
      label: 'Preparing analysis',
      detail: 'Loading Stockfish WebAssembly…',
    };
    return (
      <section className={cn('rounded-2xl border border-primary/25 bg-primary/6 p-4 sm:p-5', className)} aria-label="Analysis progress">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="relative flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <BrainCircuit className="size-4.5" />
              <span className="absolute -right-0.5 -top-0.5 size-2.5 animate-pulse rounded-full border-2 border-card bg-gold" />
            </span>
            <div>
              <p className="text-[0.68rem] font-bold uppercase tracking-[0.14em] text-primary">Stockfish is analyzing locally</p>
              <h3 className="mt-0.5 text-[0.95rem] font-bold leading-tight text-foreground">{current.label}</h3>
              {current.detail && <p className="mt-1 text-[0.75rem] leading-relaxed text-muted-foreground">{current.detail}</p>}
            </div>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={onStop} className="shrink-0 bg-card">
            <CircleStop className="size-3.5" />
            Stop
          </Button>
        </div>
        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between font-mono text-[0.68rem] font-semibold text-muted-foreground">
            <span>{current.stage === 'quick-pass' ? 'Quick pass' : current.stage === 'deep-pass' ? 'Deep review' : current.stage === 'classifying' ? 'Report' : 'Starting'}</span>
            <span>{Math.round(current.percent)}%</span>
          </div>
          <Progress value={current.percent} label="Game analysis progress" />
          <p className="mt-2 text-[0.7rem] leading-relaxed text-muted-foreground">
            Every completed position is saved locally as the review runs. You can keep using the board while Stockfish works.
          </p>
        </div>
      </section>
    );
  }

  if (completed && analysis) {
    return (
      <section className={cn('rounded-2xl border border-primary/25 bg-card p-4 shadow-soft sm:p-5', className)} aria-label="Game review ready">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary">
            <CheckCircle2 className="size-5" />
          </span>
          <div>
            <p className="text-[0.64rem] font-bold uppercase tracking-[0.14em] text-primary">Review complete</p>
            <h3 className="mt-0.5 text-[0.98rem] font-bold leading-tight">Your full game report is ready.</h3>
            <p className="mt-1 text-[0.76rem] leading-relaxed text-muted-foreground">
              {analysis.moves.length} moves · {analysis.durationMs ? `${(analysis.durationMs / 1000).toFixed(1)}s` : 'finished'} · {presetLabel} preset
              {analysis.engine ? ` · ${analysis.engine.backend === 'multi' ? `${analysis.engine.threads} threads` : 'single-threaded'}` : ''}
            </p>
          </div>
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <Button asChild className="w-full">
            <Link to={`/review/${gameId}`}>
              Open full review
              <ArrowRight className="size-4" />
            </Link>
          </Button>
          <Button asChild variant="gold" className="w-full">
            <Link to={`/practice/${gameId}`}>
              <Target className="size-4" />
              Practice mistakes
            </Link>
          </Button>
        </div>
        <div className="mt-2.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onStart({ resume: false })}
            className="inline-flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-[0.72rem] font-semibold text-muted-foreground transition-colors hover:text-foreground"
          >
            <RotateCcw className="size-3" />
            Re-analyze with current settings
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-[0.72rem] font-semibold text-primary transition-colors hover:underline"
          >
            <Settings2 className="size-3" />
            Engine settings
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className={cn('rounded-2xl border border-border/80 bg-card p-4 shadow-soft sm:p-5', className)} aria-label="Start full game review">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-gold/15 text-[#9a712e] dark:text-gold">
          <BrainCircuit className="size-5" />
        </span>
        <div>
          <p className="text-[0.64rem] font-bold uppercase tracking-[0.14em] text-muted-foreground">
            {savedPositions > 0 ? 'Analysis paused' : 'Full game review'}
          </p>
          <h3 className="mt-0.5 text-[0.98rem] font-bold leading-tight">
            {canResume ? 'Resume where Stockfish left off.' : 'Understand the whole game, move by move.'}
          </h3>
          <p className="mt-1 text-[0.76rem] leading-relaxed text-muted-foreground">
            {canResume
              ? `${savedPositions} of ${totalPositions || savedPositions} saved position evaluations are ready. Resume uses the same engine settings; Start over begins a fresh review.`
              : `A quick pass over every position, then deeper MultiPV analysis on the key moments. ${presetLabel} preset: up to depth ${config.quickDepth} quick, depth ${config.deepDepth} deep, ${config.multipv} candidate${config.multipv > 1 ? 's' : ''}.`}
          </p>
        </div>
      </div>

      {(engineError || analysis?.status === 'error') && (
        <div role="alert" className="mt-3.5 flex items-start gap-2 rounded-xl border border-destructive/25 bg-destructive/8 px-3 py-2.5 text-[0.76rem] leading-relaxed text-destructive">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          <span>{engineError ?? analysis?.error ?? 'The last analysis failed.'}</span>
        </div>
      )}

      {analysis?.status === 'cancelled' && savedPositions > 0 && !canResume && (
        <div className="mt-3.5 flex items-start gap-2 rounded-xl border border-gold/25 bg-gold/8 px-3 py-2.5 text-[0.74rem] leading-relaxed text-muted-foreground">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-gold" />
          Saved positions were analyzed with different engine settings, so they cannot be resumed. Start a fresh review with the current settings.
        </div>
      )}

      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        {canResume ? (
          <>
            <Button type="button" className="flex-1" onClick={() => onStart({ resume: true })}>
              <Play className="size-4 fill-current" />
              Resume analysis
            </Button>
            <Button type="button" variant="outline" className="flex-1" onClick={() => onStart({ resume: false })}>
              <RotateCcw className="size-4" />
              Start over
            </Button>
          </>
        ) : (
          <Button type="button" className="flex-1" onClick={() => onStart({ resume: false })}>
            <Play className="size-4 fill-current" />
            {analysis?.status === 'error' || analysis?.status === 'cancelled' ? 'Analyze game' : 'Analyze game'}
          </Button>
        )}
        <Button type="button" variant="outline" onClick={onOpenSettings} className="sm:flex-none">
          <Settings2 className="size-4" />
          Settings
        </Button>
      </div>
      <p className="mt-2.5 text-[0.68rem] leading-relaxed text-muted-foreground">
        Analysis runs entirely in this tab and is saved to IndexedDB on this device.
      </p>
    </section>
  );
}
