import { Activity, AlertCircle, Cpu, LoaderCircle, RotateCcw, Settings2 } from 'lucide-react';
import { CandidateLines } from '@/components/analysis/candidate-lines';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { buildLineViews, formatEvalShort, whiteEvalFromUci } from '@/features/game-analysis/evaluation';
import { convertPvForFen, lineViewsForPosition } from '@/features/game-analysis/lines';
import type { PositionAnalysis } from '@/features/game-analysis/types';
import type { DownloadProgress, EngineInfo, EngineSearchProgress } from '@/features/engine/types';
import { cn, formatCompact, formatNumber } from '@/lib/utils';

export interface EngineDisplay {
  fen: string;
  position: PositionAnalysis | null;
  source: 'stored' | 'live' | 'none';
  pending: boolean;
  pendingLabel?: string;
  progress: EngineSearchProgress | null;
  download: DownloadProgress | null;
  engineInfo: EngineInfo | null;
  error: string | null;
  onRetry?: () => void;
}

function turnOf(fen: string): 'w' | 'b' {
  return fen.trim().split(/\s+/)[1] === 'b' ? 'b' : 'w';
}

function evalHeadline(position: PositionAnalysis): { value: string; sentence: string; tone: string } {
  const line = position.lines[0];
  if (!line) return { value: '—', sentence: 'No score returned', tone: 'text-muted-foreground' };
  const evalWhite = whiteEvalFromUci(line.scoreCp, line.mate, position.turn);
  const value = formatEvalShort(evalWhite);
  if (line.mate !== null) {
    if (line.mate === 0) return { value: '#', sentence: 'Checkmate — the game is over.', tone: 'text-gold' };
    const whiteMates = evalWhite.winner === 'w';
    return {
      value,
      sentence: `${whiteMates ? 'White' : 'Black'} has a forced mate in ${Math.abs(line.mate)}.`,
      tone: 'text-gold',
    };
  }
  const cpWhite = evalWhite.cp ?? 0;
  if (Math.abs(cpWhite) <= 20) return { value, sentence: 'Roughly balanced.', tone: 'text-foreground' };
  if (cpWhite > 20) return { value, sentence: `White is ahead by ${(cpWhite / 100).toFixed(2)} pawns.`, tone: 'text-primary' };
  return { value, sentence: `Black is ahead by ${(Math.abs(cpWhite) / 100).toFixed(2)} pawns.`, tone: 'text-destructive' };
}

function sourceLabel(position: PositionAnalysis): string {
  if (position.pass === 'deep') return `Review · deep pass · depth ${position.depth}`;
  if (position.pass === 'quick') return `Review · quick pass · depth ${position.depth}`;
  return `Live board analysis · depth ${position.depth}`;
}

export function EnginePanel({
  display,
  onPlayUci,
  onOpenSettings,
  onAnalyzeLive,
  className,
}: {
  display: EngineDisplay;
  onPlayUci?: (uci: string) => void;
  onOpenSettings?: () => void;
  /** Re-evaluate the current position with the live engine, overriding stored review data. */
  onAnalyzeLive?: () => void;
  className?: string;
}) {
  const { position, pending, progress, download, engineInfo, error } = display;
  const partialLines = pending && progress ? buildLineViews(progress.lines, turnOf(display.fen), convertPvForFen(display.fen)) : [];
  const positionLines = position ? lineViewsForPosition(position) : [];
  const headline = position ? evalHeadline(position) : null;
  const isTerminal = positionLines.length === 0 && position !== null;

  return (
    <section className={cn('rounded-2xl border border-border/80 bg-card p-4 shadow-soft sm:p-5', className)} aria-label="Engine analysis panel">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex size-8 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Cpu className="size-4" />
          </span>
          <div>
            <h2 className="text-sm font-bold leading-tight">Engine analysis</h2>
            <p className="text-[0.68rem] text-muted-foreground">
              {position ? sourceLabel(position) : pending ? 'Stockfish is working…' : 'Not analyzed yet'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-0.5">
          {onAnalyzeLive && (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={onAnalyzeLive}
              aria-label="Evaluate this position live"
              title="Evaluate this position live with the current engine settings"
            >
              <Activity className="size-4" />
            </Button>
          )}
          {onOpenSettings && (
            <Button type="button" variant="ghost" size="icon-sm" onClick={onOpenSettings} aria-label="Engine settings" title="Engine settings">
              <Settings2 className="size-4" />
            </Button>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="mt-4 rounded-xl border border-destructive/25 bg-destructive/8 p-3.5">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-destructive">Stockfish could not finish</p>
              <p className="mt-1 break-words text-[0.72rem] leading-relaxed text-muted-foreground">{error}</p>
            </div>
          </div>
          {display.onRetry && (
            <Button type="button" variant="outline" size="sm" className="mt-3" onClick={display.onRetry}>
              <RotateCcw className="size-3.5" />
              Retry analysis
            </Button>
          )}
        </div>
      )}

      {position && headline && (
        <>
          <div className="mt-4 rounded-2xl border border-border/70 bg-elevated/65 p-3.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className={cn('font-mono text-[1.85rem] font-bold leading-none tracking-tight', headline.tone)}>{headline.value}</p>
                <p className="mt-1.5 text-[0.78rem] leading-snug text-muted-foreground">{headline.sentence}</p>
              </div>
              {position.bestMoveSan && (
                <div className="shrink-0 text-right">
                  <p className="text-[0.6rem] font-bold uppercase tracking-[0.14em] text-muted-foreground">Best move</p>
                  <button
                    type="button"
                    onClick={() => position.bestMoveUci && onPlayUci?.(position.bestMoveUci)}
                    disabled={!onPlayUci || !position.bestMoveUci}
                    className="mt-1 rounded-lg bg-primary/10 px-2.5 py-1 font-mono text-[0.82rem] font-bold text-primary transition-colors enabled:hover:bg-primary enabled:hover:text-primary-foreground disabled:cursor-default"
                    title={onPlayUci ? `Play ${position.bestMoveSan} on the board` : undefined}
                  >
                    {position.bestMoveSan}
                  </button>
                </div>
              )}
            </div>
            <dl className="mt-3.5 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-border/70 pt-3 text-[0.68rem] sm:grid-cols-4">
              <div>
                <dt className="font-medium text-muted-foreground">Depth</dt>
                <dd className="mt-0.5 font-mono text-[0.78rem] font-bold text-foreground">{position.depth}</dd>
              </div>
              <div>
                <dt className="font-medium text-muted-foreground">Nodes</dt>
                <dd className="mt-0.5 font-mono text-[0.78rem] font-bold text-foreground" title={formatNumber(position.nodes)}>{formatCompact(position.nodes)}</dd>
              </div>
              <div>
                <dt className="font-medium text-muted-foreground">Speed</dt>
                <dd className="mt-0.5 font-mono text-[0.78rem] font-bold text-foreground">{formatCompact(position.nps)} n/s</dd>
              </div>
              <div>
                <dt className="font-medium text-muted-foreground">Time</dt>
                <dd className="mt-0.5 font-mono text-[0.78rem] font-bold text-foreground">{(position.timeMs / 1000).toFixed(2)} s</dd>
              </div>
            </dl>
          </div>

          <div className="mt-4">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-[0.68rem] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                {positionLines.length > 1 ? 'Candidate moves & principal variations' : 'Principal variation'}
              </h3>
              {positionLines.length > 0 && (
                <span className="text-[0.62rem] font-semibold text-muted-foreground">{positionLines.length} line{positionLines.length > 1 ? 's' : ''}</span>
              )}
            </div>
            <CandidateLines
              lines={positionLines}
              onPlayUci={onPlayUci}
              emptyLabel={isTerminal ? 'Terminal position — there are no legal moves to analyze.' : 'No principal variation was returned for this position.'}
            />
          </div>
        </>
      )}

      {pending && !position && (
        <div className="mt-4">
          <div className="rounded-2xl border border-dashed border-border bg-elevated/50 p-4">
            <div className="flex items-center gap-2.5">
              <LoaderCircle className="size-4 animate-spin text-primary" />
              <div className="min-w-0">
                <p className="text-[0.82rem] font-bold text-foreground">{display.pendingLabel ?? 'Stockfish is calculating…'}</p>
                <p className="mt-0.5 text-[0.7rem] text-muted-foreground">
                  {download && !engineInfo
                    ? `Loading engine & NNUE network — ${Math.round((download.percent ?? 0) * 100)}%`
                    : progress
                      ? `Depth ${progress.depth}${progress.nodes ? ` · ${formatCompact(progress.nodes)} nodes` : ''}${progress.nps ? ` · ${formatCompact(progress.nps)} n/s` : ''}`
                      : 'Waiting for the first search results. Nothing is shown until the engine reports.'}
                </p>
              </div>
            </div>
            {download && !engineInfo && (
              <Progress value={(download.percent ?? 0) * 100} className="mt-3 h-1.5" label="Engine download progress" />
            )}
          </div>

          {partialLines.length > 0 && (
            <div className="mt-3">
              <p className="mb-2 text-[0.64rem] font-bold uppercase tracking-[0.14em] text-muted-foreground">Provisional lines — search in progress</p>
              <CandidateLines lines={partialLines} onPlayUci={onPlayUci} />
            </div>
          )}
        </div>
      )}

      {!position && !pending && !error && (
        <div className="mt-4 rounded-2xl border border-dashed border-border bg-elevated/40 px-4 py-5 text-center">
          <p className="text-sm font-semibold text-foreground">This position hasn’t been analyzed yet.</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Navigate to it while a game review runs, or let the live engine evaluate it. KnightScope never guesses an evaluation.
          </p>
        </div>
      )}

      {!display.position && engineInfo && (
        <p className="mt-3 flex items-center gap-1.5 text-[0.66rem] text-muted-foreground">
          <span className="size-1.5 rounded-full bg-primary" />
          {engineInfo.name} · {engineInfo.backend === 'multi' ? `${engineInfo.threads} threads` : 'single-threaded'}
          {engineInfo.fallbackFromMultithread ? ' (automatic fallback)' : ''}
        </p>
      )}
    </section>
  );
}
