import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Pause, Play, RotateCcw, ArrowUpDown, Sparkles } from 'lucide-react';
import { Chess } from 'chess.js';
import * as React from 'react';
import { Chessboard, type BoardMove } from '@/components/chessboard/chessboard';
import { Button } from '@/components/ui/button';
import { gameStatusFromFen, type Orientation } from '@/lib/chess/board';
import { buildGameTree } from '@/lib/chess/game';
import { START_FEN } from '@/lib/chess/fen';
import { moveToUci } from '@/lib/chess/moves';
import { playMoveSound } from '@/lib/chess/sounds';
import { useSettings } from '@/features/settings/settings-context';
import { cn } from '@/lib/utils';
import { OPERA_GAME_MOVES, SAMPLE_NOTES } from './sample-data';

const START_PLY = 30;
const tree = buildGameTree(START_FEN, [...OPERA_GAME_MOVES]);
const LAST_PLY = tree.moves.length;

export function HeroBoardPreview({ className }: { className?: string }) {
  const { preferences } = useSettings();
  const [ply, setPly] = React.useState(START_PLY);
  const [orientation, setOrientation] = React.useState<Orientation>('white');
  const [playing, setPlaying] = React.useState(false);
  const [exploreFen, setExploreFen] = React.useState<string | null>(null);
  const [exploreLastMove, setExploreLastMove] = React.useState<{ from: string; to: string } | null>(null);
  const [exploreSan, setExploreSan] = React.useState<string | null>(null);

  const sampleFen = tree.fens[ply] ?? START_FEN;
  const currentFen = exploreFen ?? sampleFen;
  const status = React.useMemo(() => gameStatusFromFen(currentFen), [currentFen]);
  const sampleLast = ply > 0 ? tree.moves[ply - 1] : undefined;
  const lastMove = exploreFen
    ? exploreLastMove
    : sampleLast
      ? { from: sampleLast.from, to: sampleLast.to }
      : null;

  React.useEffect(() => {
    if (!playing) return;
    if (exploreFen || ply >= LAST_PLY) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => setPly((current) => Math.min(LAST_PLY, current + 1)), 1400);
    return () => window.clearTimeout(timer);
  }, [playing, ply, exploreFen]);

  const previousPlyRef = React.useRef(ply);
  const soundReadyRef = React.useRef(false);
  React.useEffect(() => {
    const previous = previousPlyRef.current;
    previousPlyRef.current = ply;
    if (!soundReadyRef.current) {
      soundReadyRef.current = true;
      return;
    }
    if (!preferences.soundEnabled || ply <= 0 || ply <= previous) return;
    const move = tree.moves[ply - 1];
    const fenBefore = tree.fens[ply - 1];
    if (move && fenBefore) playMoveSound(fenBefore, move, true);
  }, [ply, preferences.soundEnabled]);

  const goTo = (target: number) => {
    setPlaying(false);
    setExploreFen(null);
    setExploreLastMove(null);
    setExploreSan(null);
    setPly(Math.max(0, Math.min(LAST_PLY, target)));
  };

  const handleMove = (move: BoardMove) => {
    let applied: ReturnType<Chess['move']> | null = null;
    try {
      const chess = new Chess(currentFen);
      applied = chess.move({ from: move.from, to: move.to, ...(move.promotion ? { promotion: move.promotion } : {}) });
      if (!applied) return;
      const uci = moveToUci(applied);
      const nextSample = !exploreFen && ply < LAST_PLY ? tree.moves[ply] : undefined;
      if (nextSample && nextSample.uci === uci) {
        setPlaying(false);
        setPly(ply + 1);
        return;
      }
      setPlaying(false);
      if (preferences.soundEnabled) playMoveSound(currentFen, move, true);
      setExploreFen(chess.fen());
      setExploreLastMove({ from: move.from, to: move.to });
      setExploreSan(applied.san);
    } catch {
      // Illegal moves are already rejected by the board; ignore any race.
    }
  };

  const resetVariation = () => {
    setExploreFen(null);
    setExploreLastMove(null);
    setExploreSan(null);
  };

  const lastSample = ply > 0 ? tree.moves[ply - 1] : undefined;
  const moveLabel = ply === 0 ? 'Starting position' : `${ply % 2 === 1 ? `${Math.ceil(ply / 2)}.` : `${Math.ceil(ply / 2)}...`} ${lastSample?.san ?? ''}`;
  const note = exploreFen
    ? `Exploring ${exploreSan ?? 'a new move'} from ${moveLabel}. Keep moving pieces to follow your idea.`
    : (SAMPLE_NOTES[ply] ?? 'Step through the study, or move a piece on the board to explore your own variation.');
  const topPlayer = orientation === 'white' ? { name: 'Duke & Count', detail: 'Black', initials: 'DC', dark: true } : { name: 'Paul Morphy', detail: 'White', initials: 'PM', dark: false };
  const bottomPlayer = orientation === 'white' ? { name: 'Paul Morphy', detail: 'White', initials: 'PM', dark: false } : { name: 'Duke & Count', detail: 'Black', initials: 'DC', dark: true };

  return (
    <div className={cn('relative', className)}>
      <div className="pointer-events-none absolute -inset-5 -z-10 rounded-[2.5rem] bg-gradient-to-br from-primary/16 via-gold/10 to-transparent blur-2xl" aria-hidden="true" />

      <div className="relative rounded-[1.85rem] border border-border/70 bg-card/95 p-3 shadow-lift backdrop-blur sm:p-4">
        <div className="mb-3 flex items-center justify-between gap-3 px-1">
          <div className="min-w-0">
            <p className="text-[0.64rem] font-bold uppercase tracking-[0.18em] text-primary">Interactive study</p>
            <h3 className="truncate font-display text-lg font-semibold leading-tight tracking-tight sm:text-xl">The Opera Game · Paris, 1858</h3>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-elevated/80 px-2.5 py-1 text-[0.65rem] font-bold text-muted-foreground">
            <span className="size-1.5 rounded-full bg-primary" />
            Move {ply === 0 ? '0' : Math.ceil(ply / 2)} / {Math.ceil(LAST_PLY / 2)}
          </span>
        </div>

        <PlayerRow player={topPlayer} />
        <div className="my-2">
          <Chessboard
            fen={currentFen}
            orientation={orientation}
            onMove={handleMove}
            interactive={!status.isGameOver}
            lastMove={lastMove}
            showCoordinates
            boardLabel="Interactive preview of the Opera Game"
          />
        </div>
        <PlayerRow player={bottomPlayer} />

        <div className="mt-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-0.5 rounded-full border border-border/80 bg-elevated/70 p-1">
            <IconControl label="First move" onClick={() => goTo(0)} disabled={ply === 0 && !exploreFen}>
              <ChevronsLeft className="size-4" />
            </IconControl>
            <IconControl label="Previous move" onClick={() => (exploreFen ? resetVariation() : goTo(ply - 1))} disabled={ply === 0 && !exploreFen}>
              <ChevronLeft className="size-4" />
            </IconControl>
            <IconControl
              label={playing ? 'Pause study' : 'Play study'}
              onClick={() => {
                if (exploreFen) resetVariation();
                setPlaying((value) => !value);
              }}
              disabled={!playing && (exploreFen ? false : ply >= LAST_PLY)}
              active={playing}
            >
              {playing ? <Pause className="size-4 fill-current" /> : <Play className="size-4 translate-x-[1px] fill-current" />}
            </IconControl>
            <IconControl label="Next move" onClick={() => goTo(ply + 1)} disabled={exploreFen ? false : ply >= LAST_PLY}>
              <ChevronRight className="size-4" />
            </IconControl>
            <IconControl label="Last move" onClick={() => goTo(LAST_PLY)} disabled={exploreFen ? false : ply >= LAST_PLY}>
              <ChevronsRight className="size-4" />
            </IconControl>
          </div>

          <div className="flex items-center gap-1.5">
            {exploreFen && (
              <Button type="button" variant="gold" size="sm" className="h-8 px-3 text-[0.7rem]" onClick={resetVariation}>
                <RotateCcw className="size-3.5" />
                Back to study
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Flip board"
              onClick={() => setOrientation((value) => (value === 'white' ? 'black' : 'white'))}
              className="rounded-full"
            >
              <ArrowUpDown className="size-4" />
            </Button>
          </div>
        </div>

        <div className="mt-3 rounded-2xl border border-border/70 bg-elevated/70 px-3.5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-foreground px-2 py-0.5 font-mono text-[0.68rem] font-bold text-background">
              {exploreFen ? `Variation · ${exploreSan}` : moveLabel}
            </span>
            {status.isCheckmate && (
              <span className="inline-flex items-center gap-1 rounded-md bg-gold/20 px-2 py-0.5 text-[0.66rem] font-bold uppercase tracking-[0.1em] text-gold">
                <Sparkles className="size-3" />
                Checkmate
              </span>
            )}
          </div>
          <p className="mt-1.5 line-clamp-2 text-[0.8rem] leading-relaxed text-muted-foreground">{note}</p>
        </div>
      </div>
    </div>
  );
}

function PlayerRow({ player }: { player: { name: string; detail: string; initials: string; dark: boolean } }) {
  return (
    <div className="flex items-center justify-between px-1 py-1">
      <div className="flex items-center gap-2.5">
        <span
          className={cn(
            'flex size-8 items-center justify-center rounded-full border text-[0.65rem] font-bold',
            player.dark
              ? 'border-[#2d3a34] bg-[#1a2520] text-[#f4efe5]'
              : 'border-border bg-[#f4efe5] text-[#1a2520]',
          )}
        >
          {player.initials}
        </span>
        <div className="leading-tight">
          <p className="text-[0.82rem] font-bold text-foreground">{player.name}</p>
          <p className="text-[0.66rem] font-medium text-muted-foreground">{player.detail}</p>
        </div>
      </div>
      <span className={cn('size-3 rounded-full border', player.dark ? 'border-white/20 bg-[#15201b]' : 'border-black/15 bg-[#fbf7ee]')} aria-hidden="true" />
    </div>
  );
}

function IconControl({
  label,
  onClick,
  disabled,
  active,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-card hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-35',
        active && 'bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground',
      )}
    >
      {children}
    </button>
  );
}
