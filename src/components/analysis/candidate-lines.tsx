import { ChevronRight } from 'lucide-react';
import type { EngineLineView } from '@/features/game-analysis/types';
import { formatEvalShort } from '@/features/game-analysis/evaluation';
import { cn } from '@/lib/utils';

function scoreTone(line: EngineLineView): string {
  if (line.scoreWhite.mate !== null) return 'text-gold';
  if ((line.scoreWhite.cp ?? 0) > 30) return 'text-primary';
  if ((line.scoreWhite.cp ?? 0) < -30) return 'text-destructive';
  return 'text-muted-foreground';
}

function evalLabel(line: EngineLineView): string {
  const formatted = formatEvalShort(line.scoreWhite);
  if (line.scoreWhite.mate !== null) return formatted;
  const value = line.scoreWhite.cp ?? 0;
  return `${value > 0 ? '+' : ''}${(value / 100).toFixed(2)}`;
}

export function CandidateLines({
  lines,
  onPlayUci,
  compact = false,
  emptyLabel = 'No engine candidates yet.',
  className,
}: {
  lines: EngineLineView[];
  onPlayUci?: (uci: string) => void;
  compact?: boolean;
  emptyLabel?: string;
  className?: string;
}) {
  if (lines.length === 0) {
    return <p className={cn('rounded-xl border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground', className)}>{emptyLabel}</p>;
  }

  return (
    <ol className={cn('space-y-1.5', className)}>
      {lines.map((line, index) => {
        const continuation = line.pvSan.slice(1).join(' ');
        const content = (
          <>
            <span
              className={cn(
                'flex size-6 shrink-0 items-center justify-center rounded-lg font-mono text-[0.68rem] font-bold',
                index === 0 ? 'bg-primary text-primary-foreground' : 'bg-secondary text-muted-foreground',
              )}
            >
              {line.multipv || index + 1}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[0.82rem] font-bold text-foreground">{line.moveSan || line.moveUci}</span>
                <span className={cn('font-mono text-[0.76rem] font-bold tabular-nums', scoreTone(line))}>{evalLabel(line)}</span>
                {!compact && (
                  <span className="ml-auto shrink-0 rounded-md bg-secondary/70 px-1.5 py-0.5 text-[0.6rem] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                    d{line.depth}
                  </span>
                )}
              </div>
              {!compact && (
                <p className="mt-0.5 truncate text-[0.7rem] leading-relaxed text-muted-foreground" title={line.pvSan.join(' ')}>
                  {continuation || 'Principal variation ends here.'}
                </p>
              )}
            </div>
            {onPlayUci && line.moveUci && (
              <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
            )}
          </>
        );

        return (
          <li key={`${line.multipv}-${line.moveUci}-${index}`}>
            {onPlayUci && line.moveUci ? (
              <button
                type="button"
                onClick={() => onPlayUci(line.moveUci)}
                className="group flex w-full items-center gap-2.5 rounded-xl border border-transparent bg-elevated/55 px-2.5 py-2 text-left transition-colors hover:border-primary/25 hover:bg-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                title={`Play ${line.moveSan} on the board`}
              >
                {content}
              </button>
            ) : (
              <div className="flex items-center gap-2.5 rounded-xl border border-transparent bg-elevated/55 px-2.5 py-2">{content}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
