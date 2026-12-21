import { MoveClassIcon } from '@/components/analysis/move-class-icon';
import { MOVE_CLASS_META } from '@/features/game-analysis/classify';
import type { MoveAnalysis } from '@/features/game-analysis/types';
import { cn } from '@/lib/utils';

export interface MoveListProps {
  sans: string[];
  /** Analyzed moves keyed by 1-based ply. */
  byPly?: Record<number, MoveAnalysis>;
  activePly?: number;
  onSelectPly?: (ply: number) => void;
  className?: string;
  /** Show a note that classifications arrive after the review finishes. */
  pendingNote?: boolean;
}

interface Row {
  moveNumber: string;
  white: { ply: number; san: string; analysis?: MoveAnalysis } | null;
  black: { ply: number; san: string; analysis?: MoveAnalysis } | null;
}

function buildRows(sans: string[], byPly: Record<number, MoveAnalysis>): Row[] {
  const firstAnalysis = byPly[1] ?? byPly[2];
  const firstNumber = firstAnalysis?.moveNumber ?? 1;
  const firstColor = firstAnalysis?.color ?? 'w';

  if (firstColor === 'b') {
    const rows: Row[] = [];
    // The game begins with Black's move: render a row whose White slot is empty.
    if (sans[0] !== undefined) {
      rows.push({ moveNumber: `${firstNumber}…`, white: null, black: { ply: 1, san: sans[0], analysis: byPly[1] } });
    }
    for (let i = 1; i < sans.length; i += 2) {
      rows.push({
        moveNumber: String(firstNumber + Math.ceil(i / 2)),
        white: { ply: i + 1, san: sans[i]!, analysis: byPly[i + 1] },
        black: sans[i + 1] !== undefined ? { ply: i + 2, san: sans[i + 1]!, analysis: byPly[i + 2] } : null,
      });
    }
    return rows;
  }

  const rows: Row[] = [];
  for (let i = 0; i < sans.length; i += 2) {
    rows.push({
      moveNumber: `${firstNumber + Math.floor(i / 2)}.`,
      white: { ply: i + 1, san: sans[i]!, analysis: byPly[i + 1] },
      black: sans[i + 1] !== undefined ? { ply: i + 2, san: sans[i + 1]!, analysis: byPly[i + 2] } : null,
    });
  }
  return rows;
}

function MoveButton({
  ply,
  san,
  analysis,
  active,
  onSelect,
}: {
  ply: number;
  san: string;
  analysis?: MoveAnalysis;
  active: boolean;
  onSelect?: (ply: number) => void;
}) {
  const meta = analysis ? MOVE_CLASS_META[analysis.classification] : null;
  const content = (
    <>
      <span
        className={cn(
          'inline-flex w-[1.35rem] shrink-0 items-center justify-center font-mono text-[0.66rem] font-bold',
          meta ? (active ? 'text-primary-foreground/90' : meta.textClass) : active ? 'text-primary-foreground/70' : 'text-muted-foreground/45',
        )}
        title={meta?.label}
      >
        {analysis ? <MoveClassIcon classification={analysis.classification} className="size-3.5" /> : <span aria-hidden="true">·</span>}
        <span className="sr-only">{meta ? meta.short : '·'}</span>
      </span>
      <span className="truncate font-mono text-[0.83rem] font-semibold">{san}</span>
      {analysis && analysis.cpLoss >= 50 && (
        <span className="ml-auto hidden shrink-0 font-mono text-[0.6rem] font-semibold text-muted-foreground/80 min-[380px]:inline">
          {analysis.cpLoss >= 1000 ? '−10+' : `−${(analysis.cpLoss / 100).toFixed(1)}`}
        </span>
      )}
    </>
  );

  const className = cn(
    'flex min-w-0 flex-1 items-center gap-1 rounded-lg px-1.5 py-[7px] text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
    active ? 'bg-primary text-primary-foreground shadow-sm' : 'text-foreground hover:bg-secondary/80',
    active && meta && 'text-white',
  );

  if (!onSelect) {
    return (
      <span className={cn(className, 'cursor-default')} aria-current={active ? 'true' : undefined}>
        {content}
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onSelect(ply)}
      className={className}
      aria-label={`${san}${analysis ? `, ${meta?.label}` : ', not yet classified'}${active ? ', current position' : ''}`}
      aria-current={active ? 'true' : undefined}
    >
      {content}
    </button>
  );
}

export function MoveList({ sans, byPly = {}, activePly = 0, onSelectPly, className, pendingNote = false }: MoveListProps) {
  if (sans.length === 0) {
    return (
      <div className={cn('rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground', className)}>
        No moves in this game yet. Play a move on the board to start a variation.
      </div>
    );
  }

  const rows = buildRows(sans, byPly);

  return (
    <div className={cn('space-y-0.5', className)}>
      {pendingNote && (
        <p className="mb-2 rounded-lg bg-secondary/60 px-2.5 py-2 text-[0.7rem] leading-relaxed text-muted-foreground">
          Moves are unclassified while the review is running. Classifications appear when the analysis completes.
        </p>
      )}
      {rows.map((row, index) => (
        <div
          key={`${row.moveNumber}-${index}`}
          className={cn(
            'grid grid-cols-[2.35rem_minmax(0,1fr)_minmax(0,1fr)] items-center gap-0.5 rounded-lg px-1 py-0.5',
            index % 2 === 0 ? 'bg-transparent' : 'bg-secondary/25',
          )}
        >
          <span className="pl-1 font-mono text-[0.7rem] font-semibold text-muted-foreground">{row.moveNumber}</span>
          {row.white ? (
            <MoveButton ply={row.white.ply} san={row.white.san} analysis={row.white.analysis} active={activePly === row.white.ply} onSelect={onSelectPly} />
          ) : (
            <span />
          )}
          {row.black ? (
            <MoveButton ply={row.black.ply} san={row.black.san} analysis={row.black.analysis} active={activePly === row.black.ply} onSelect={onSelectPly} />
          ) : (
            <span />
          )}
        </div>
      ))}
    </div>
  );
}
