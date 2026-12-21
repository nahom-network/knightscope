import { AlertCircle, CheckCircle2, Info, Lightbulb } from 'lucide-react';
import { CandidateLines } from '@/components/analysis/candidate-lines';
import { MoveClassIcon } from '@/components/analysis/move-class-icon';
import { MOVE_CLASS_META } from '@/features/game-analysis/classify';
import { formatEvalShort } from '@/features/game-analysis/evaluation';
import type { MoveAnalysis } from '@/features/game-analysis/types';
import { cn } from '@/lib/utils';

const TAG_LABELS: Record<string, string> = {
  missed_win: 'Missed win',
  missed_mate: 'Missed mate',
  missed_draw: 'Missed draw',
  missed_opportunity: 'Missed opportunity',
  sacrifice: 'Sound sacrifice',
  only_move: 'Only move',
  only_legal_move: 'Only legal move',
  blunder: 'Blunder',
  mistake: 'Mistake',
  inaccuracy: 'Inaccuracy',
};

function evalTone(cpWhite: number): string {
  if (cpWhite > 30) return 'text-primary';
  if (cpWhite < -30) return 'text-destructive';
  return 'text-foreground';
}

function accuracyTone(accuracy: number): string {
  if (accuracy >= 90) return 'text-primary';
  if (accuracy >= 70) return 'text-[#9a712e] dark:text-gold';
  return 'text-destructive';
}

export function MoveInsightCard({ move, ply, className }: { move: MoveAnalysis | null; ply: number; className?: string }) {
  if (!move) {
    const title = ply === 0 ? 'Starting position' : 'Move not classified yet';
    const text =
      ply === 0
        ? 'Use the engine panel to see Stockfish’s evaluation of the starting position. Play a move on the board or step forward to begin reviewing.'
        : 'This move has no completed evaluation yet. Start or resume the full-game review to see its classification, evaluation loss and best alternative.';
    return (
      <section className={cn('rounded-2xl border border-border/80 bg-card p-4 shadow-soft sm:p-5', className)} aria-label="Move insight">
        <div className="flex items-start gap-3">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-secondary text-muted-foreground">
            <Info className="size-4" />
          </span>
          <div>
            <h3 className="text-sm font-bold">{title}</h3>
            <p className="mt-1 text-[0.78rem] leading-relaxed text-muted-foreground">{text}</p>
          </div>
        </div>
      </section>
    );
  }

  const meta = MOVE_CLASS_META[move.classification];
  const lines = [move.bestLine, ...move.alternatives].filter((line): line is NonNullable<typeof line> => Boolean(line));
  const tags = move.tags.filter((tag) => tag !== 'missed_win' || move.classification !== 'missed_win');

  return (
    <section className={cn('rounded-2xl border border-border/80 bg-card p-4 shadow-soft sm:p-5', className)} aria-label="Move insight">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[0.64rem] font-bold uppercase tracking-[0.15em] text-muted-foreground">
            Move {move.moveNumber} · {move.color === 'w' ? 'White' : 'Black'}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <span className="font-mono text-xl font-bold tracking-tight text-foreground">{move.san}</span>
            <span className={cn('inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[0.66rem] font-bold uppercase tracking-[0.06em]', meta.chipClass)}>
              <MoveClassIcon classification={move.classification} className="size-3.5" />
              {meta.label}
            </span>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[0.6rem] font-bold uppercase tracking-[0.13em] text-muted-foreground">Accuracy</p>
          <p className={cn('font-mono text-xl font-bold leading-tight', accuracyTone(move.accuracy))}>{move.accuracy.toFixed(1)}%</p>
        </div>
      </div>

      <p className="mt-3.5 text-[0.83rem] leading-relaxed text-muted-foreground">{move.explanation}</p>

      {tags.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {tags.map((tag) => (
            <span key={tag} className="rounded-full bg-secondary px-2.5 py-0.5 text-[0.64rem] font-bold text-muted-foreground">
              {TAG_LABELS[tag] ?? tag.replace(/_/g, ' ')}
            </span>
          ))}
        </div>
      )}

      <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-xl border border-border/70 bg-elevated/55 px-3 py-2.5">
          <dt className="text-[0.62rem] font-semibold text-muted-foreground">Before</dt>
          <dd className={cn('mt-0.5 font-mono text-[0.92rem] font-bold', evalTone(move.cpBeforeWhite))}>{formatEvalShort(move.evalBefore)}</dd>
        </div>
        <div className="rounded-xl border border-border/70 bg-elevated/55 px-3 py-2.5">
          <dt className="text-[0.62rem] font-semibold text-muted-foreground">After</dt>
          <dd className={cn('mt-0.5 font-mono text-[0.92rem] font-bold', evalTone(move.cpAfterWhite))}>{formatEvalShort(move.evalAfter)}</dd>
        </div>
        <div className="rounded-xl border border-border/70 bg-elevated/55 px-3 py-2.5">
          <dt className="text-[0.62rem] font-semibold text-muted-foreground">Eval loss</dt>
          <dd className="mt-0.5 font-mono text-[0.92rem] font-bold text-foreground">
            {move.cpLoss >= 1000 ? '1000+' : `−${Math.round(move.cpLoss)}`} <span className="text-[0.62rem] font-medium text-muted-foreground">cp</span>
          </dd>
        </div>
        <div className="rounded-xl border border-border/70 bg-elevated/55 px-3 py-2.5">
          <dt className="text-[0.62rem] font-semibold text-muted-foreground">Win-prob drop</dt>
          <dd className="mt-0.5 font-mono text-[0.92rem] font-bold text-foreground">
            {move.winProbDrop.toFixed(1)} <span className="text-[0.62rem] font-medium text-muted-foreground">pts</span>
          </dd>
        </div>
      </dl>

      <div className="mt-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-1.5 text-[0.68rem] font-bold uppercase tracking-[0.13em] text-muted-foreground">
            <Lightbulb className="size-3.5 text-gold" />
            Engine’s better idea
          </h3>
          {move.bestMoveSan && (
            <span className="rounded-lg bg-primary/10 px-2 py-0.5 font-mono text-[0.72rem] font-bold text-primary">{move.bestMoveSan}</span>
          )}
        </div>
        {move.bestMoveSan === move.san ? (
          <p className="flex items-start gap-2 rounded-xl border border-primary/15 bg-primary/6 px-3 py-2.5 text-[0.76rem] leading-relaxed text-muted-foreground">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
            You played the engine’s top move. The lines below show how Stockfish expected the game to continue.
          </p>
        ) : move.bestMoveSan ? (
          <p className="flex items-start gap-2 rounded-xl border border-gold/25 bg-gold/8 px-3 py-2.5 text-[0.76rem] leading-relaxed text-muted-foreground">
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-gold" />
            Stockfish preferred <span className="font-mono font-bold text-foreground">{move.bestMoveSan}</span> from the position before {move.san}.
          </p>
        ) : null}
        <CandidateLines lines={lines} className="mt-2.5" emptyLabel="No alternative lines are stored for this move." />
      </div>
    </section>
  );
}

export function variationTagLabel(tag: string): string {
  return TAG_LABELS[tag] ?? tag;
}
