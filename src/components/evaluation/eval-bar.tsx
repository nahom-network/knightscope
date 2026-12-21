import { evalBarPercent, formatEvalShort } from '@/features/game-analysis/evaluation';
import type { WhiteEval } from '@/features/game-analysis/types';
import { cn } from '@/lib/utils';

export interface EvalBarProps {
  value: WhiteEval | null;
  orientation?: 'white' | 'black';
  /** True while the engine is still calculating and no value exists yet. */
  pending?: boolean;
  className?: string;
}

/**
 * Vertical evaluation bar. White's share is driven by bounded win probability,
 * so +10 and +50 are both "winning" without the bar saturating dramatically.
 * The bar flips with the board so White's advantage is always on White's side.
 */
export function EvalBar({ value, orientation = 'white', pending = false, className }: EvalBarProps) {
  const hasValue = value !== null;
  const percent = value ? evalBarPercent(value) : pending ? 50 : 50;
  const whiteAtBottom = orientation === 'white';
  const label = hasValue ? formatEvalShort(value) : pending ? '…' : '—';
  const isMate = value?.mate !== null && value?.mate !== undefined;
  const aria = hasValue
    ? `Engine evaluation ${label}${value?.mate !== null ? ', forced mate' : ', centipawns from White’s point of view'}`
    : pending
      ? 'Engine evaluation pending'
      : 'No engine evaluation yet';

  const state = !hasValue ? (pending ? 'pending' : 'empty') : value.mate !== null ? (value.winner === 'w' || (value.mate > 0 && (value.winner ?? 'w') === 'w') ? 'white-mate' : value.winner === 'draw' ? 'draw' : 'black-mate') : (value.cp ?? 0) >= 0 ? 'white-edge' : 'black-edge';

  return (
    <div
      role="meter"
      aria-label={aria}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={hasValue ? Math.round(percent) : undefined}
      className={cn('relative h-full w-[26px] shrink-0 select-none sm:w-[30px]', className)}
    >
      <div className="relative h-full w-full overflow-hidden rounded-full border border-border/80 bg-[#111d18] shadow-[inset_0_2px_8px_rgba(0,0,0,0.45),0_8px_20px_-12px_rgba(10,25,18,0.5)]">
        {/* White's portion */}
        <div
          className={cn(
            'absolute inset-x-0 bg-gradient-to-b from-[#fffdf7] via-[#f3ecde] to-[#ddd3c0] transition-[height] duration-[850ms] ease-[cubic-bezier(0.22,1,0.36,1)]',
            whiteAtBottom ? 'bottom-0' : 'top-0',
            !hasValue && 'from-[#ded8cc] via-[#d3ccbf] to-[#c4bcaf]',
          )}
          style={{ height: `${percent}%` }}
        />
        {!hasValue && pending && (
          <div className="absolute inset-0 animate-pulse-soft bg-gradient-to-b from-transparent via-white/15 to-transparent" aria-hidden="true" />
        )}
        {/* Centre line */}
        <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-gold/70" aria-hidden="true" />
        {/* subtle quarter ticks */}
        <div className="pointer-events-none absolute inset-x-1 top-1/4 h-px bg-foreground/10" aria-hidden="true" />
        <div className="pointer-events-none absolute inset-x-1 top-3/4 h-px bg-foreground/10" aria-hidden="true" />
      </div>

      {/* Score badge sits on White's side of the bar */}
      <span
        className={cn(
          'absolute left-1/2 z-10 flex min-w-[46px] -translate-x-1/2 items-center justify-center rounded-full border px-1.5 py-1 font-mono text-[0.62rem] font-bold leading-none shadow-md backdrop-blur transition-colors sm:text-[0.68rem]',
          whiteAtBottom ? 'bottom-2' : 'top-2',
          hasValue
            ? state === 'white-edge' || state === 'white-mate'
              ? 'border-[#2a7d5e]/30 bg-[#0e3a2b] text-[#dff5e9]'
              : state === 'black-edge' || state === 'black-mate'
                ? 'border-[#b65d4e]/40 bg-[#3a1c18] text-[#ffe1db]'
                : 'border-gold/30 bg-[#2a2314] text-[#f4dca7]'
            : 'border-border bg-card/90 text-muted-foreground',
        )}
      >
        {label}
      </span>
      {isMate && whiteAtBottom && <span className="sr-only">Forced mate</span>}
    </div>
  );
}
