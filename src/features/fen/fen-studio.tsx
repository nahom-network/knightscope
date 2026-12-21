import {
  AlertCircle,
  ArrowRight,
  ArrowUpDown,
  BookmarkPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Copy,
  Download,
  Eraser,
  LoaderCircle,
  MousePointer2,
  PencilRuler,
  RotateCcw,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Chess } from 'chess.js';
import * as React from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { EnginePanel, type EngineDisplay } from '@/components/analysis/engine-panel';
import { EngineSettingsPanel } from '@/components/analysis/engine-settings-panel';
import { PlayerBar } from '@/components/analysis/player-bar';
import { Chessboard, type BoardMove } from '@/components/chessboard/chessboard';
import { EvalBar } from '@/components/evaluation/eval-bar';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { whiteEvalFromUci } from '@/features/game-analysis/evaluation';
import type { PositionAnalysis } from '@/features/game-analysis/types';
import { useLiveEvaluation } from '@/features/engine/engine-hooks';
import { parseUciMove, type EngineEvaluation } from '@/features/engine/types';
import { useSettings } from '@/features/settings/settings-context';
import {
  boardToPlacement,
  gameStatusFromFen,
  isLightSquare,
  parseFenBoard,
  pieceImageSrc,
  pieceName,
  type BoardGrid,
  type Orientation,
  type PieceInfo,
} from '@/lib/chess/board';
import { START_FEN, validateFenStrict } from '@/lib/chess/fen';
import { buildPgnFromMoves, gameStatusLabel, makeGameId } from '@/lib/chess/game';
import { moveToUci } from '@/lib/chess/moves';
import { playMoveSound } from '@/lib/chess/sounds';
import type { GameRecord } from '@/lib/chess/types';
import { saveGame } from '@/lib/storage/repository';
import { cn } from '@/lib/utils';

const SAMPLE_FENS: Array<{ label: string; fen: string }> = [
  { label: 'Starting position', fen: START_FEN },
  { label: 'Back-rank mate in one', fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1' },
  {
    label: 'Sicilian middlegame',
    fen: 'rnbqkb1r/1p2pppp/p2p1n2/8/3NP3/2N5/PPP2PPP/R1BQKB1R w KQkq - 0 6',
  },
];

const EDITOR_PIECE_TYPES: Array<{ type: PieceInfo['type']; label: string }> = [
  { type: 'k', label: 'King' },
  { type: 'q', label: 'Queen' },
  { type: 'r', label: 'Rook' },
  { type: 'b', label: 'Bishop' },
  { type: 'n', label: 'Knight' },
  { type: 'p', label: 'Pawn' },
];

interface LineMove {
  san: string;
  uci: string;
  from: string;
  to: string;
}

interface StudyLine {
  baseFen: string;
  moves: LineMove[];
  fens: string[];
  cursor: number;
}

interface EditorState {
  grid: BoardGrid;
  turn: 'w' | 'b';
  castling: { K: boolean; Q: boolean; k: boolean; q: boolean };
  tool: PieceInfo | 'erase' | null;
  selected: { row: number; col: number } | null;
  error: string | null;
}

function positionFromEvaluation(evaluation: EngineEvaluation, fen: string): PositionAnalysis {
  const turn = fen.trim().split(/\s+/)[1] === 'b' ? 'b' : 'w';
  const bestMoveUci = evaluation.bestMove && evaluation.bestMove !== '0000' ? evaluation.bestMove.toLowerCase() : null;
  let bestMoveSan: string | null = null;
  if (bestMoveUci) {
    try {
      const parsed = parseUciMove(bestMoveUci);
      const chess = new Chess(fen);
      bestMoveSan = parsed ? (chess.move(parsed)?.san ?? null) : null;
    } catch {
      bestMoveSan = null;
    }
  }
  return {
    ply: 0,
    fen,
    turn,
    depth: evaluation.depth,
    nodes: evaluation.nodes,
    nps: evaluation.nps,
    timeMs: evaluation.timeMs,
    lines: evaluation.lines,
    bestMoveUci,
    bestMoveSan,
    pass: 'live',
    analyzedAt: Date.now(),
  };
}

function sanitizeForFile(value: string): string {
  return value.replace(/[^a-z0-9_-]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'position';
}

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

function emptyEditor(): EditorState {
  return {
    grid: Array.from({ length: 8 }, () => Array<PieceInfo | null>(8).fill(null)),
    turn: 'w',
    castling: { K: false, Q: false, k: false, q: false },
    tool: null,
    selected: null,
    error: null,
  };
}

function editorFromFen(fen: string): EditorState {
  const fields = fen.trim().split(/\s+/);
  const grid = parseFenBoard(fen);
  const castlingField = fields[2] ?? '-';
  const turn = fields[1] === 'b' ? 'b' : 'w';
  return {
    grid,
    turn,
    castling: {
      K: castlingField.includes('K'),
      Q: castlingField.includes('Q'),
      k: castlingField.includes('k'),
      q: castlingField.includes('q'),
    },
    tool: null,
    selected: null,
    error: null,
  };
}

function editorToFen(editor: Pick<EditorState, 'grid' | 'turn' | 'castling'>): string {
  const castling = `${editor.castling.K ? 'K' : ''}${editor.castling.Q ? 'Q' : ''}${editor.castling.k ? 'k' : ''}${editor.castling.q ? 'q' : ''}` || '-';
  return `${boardToPlacement(editor.grid)} ${editor.turn} ${castling} - 0 1`;
}

function EditorBoard({
  editor,
  onSquareClick,
  orientation,
}: {
  editor: EditorState;
  onSquareClick: (square: string, row: number, col: number) => void;
  orientation: Orientation;
}) {
  const rows = [0, 1, 2, 3, 4, 5, 6, 7];
  const cols = [0, 1, 2, 3, 4, 5, 6, 7];
  return (
    <div
      role="grid"
      aria-label="Position editor board. Select a piece to move it, or pick a piece from the palette to stamp it."
      className="relative aspect-square w-full overflow-hidden rounded-[14px] shadow-board md:rounded-[18px]"
    >
      <div className="grid h-full w-full grid-cols-8 grid-rows-8">
        {rows.map((row) =>
          cols.map((col) => {
            const displayRow = orientation === 'white' ? row : 7 - row;
            const displayCol = orientation === 'white' ? col : 7 - col;
            const square = orientation === 'white' ? `${String.fromCharCode(97 + col)}${8 - row}` : `${String.fromCharCode(97 + (7 - col))}${row + 1}`;
            const piece = editor.grid[displayRow]?.[displayCol] ?? null;
            const light = isLightSquare(square);
            const selected = editor.selected?.row === displayRow && editor.selected?.col === displayCol;
            const isBottom = row === 7;
            const isLeft = col === 0;
            return (
              <button
                key={square}
                type="button"
                data-square={square}
                onClick={() => onSquareClick(square, displayRow, displayCol)}
                aria-label={`${square}${piece ? `, ${pieceName(piece)}` : ', empty'}${selected ? ', selected' : ''}`}
                aria-pressed={selected}
                className={cn(
                  'relative flex items-center justify-center transition-shadow focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white',
                  light ? 'bg-[var(--board-light)]' : 'bg-[var(--board-dark)]',
                )}
              >
                {selected && <span className="pointer-events-none absolute inset-0 bg-[var(--board-sel)]/70" />}
                {piece && (
                  <img
                    src={pieceImageSrc(piece)}
                    alt=""
                    draggable={false}
                    className="pointer-events-none relative z-10 h-[86%] w-[86%] object-contain drop-shadow-[0_3px_2px_rgba(0,0,0,0.28)]"
                  />
                )}
                {isBottom && (
                  <span
                    className="pointer-events-none absolute bottom-[3px] right-[4px] z-20 text-[clamp(7px,1.3vw,11px)] font-extrabold leading-none opacity-90"
                    style={{ color: light ? 'var(--board-coord-light)' : 'var(--board-coord-dark)' }}
                  >
                    {square[0]}
                  </span>
                )}
                {isLeft && (
                  <span
                    className="pointer-events-none absolute left-[4px] top-[3px] z-20 text-[clamp(7px,1.3vw,11px)] font-extrabold leading-none opacity-90"
                    style={{ color: light ? 'var(--board-coord-light)' : 'var(--board-coord-dark)' }}
                  >
                    {square[1]}
                  </span>
                )}
              </button>
            );
          }),
        )}
      </div>
    </div>
  );
}

export function FenStudio({ initialFen }: { initialFen?: string }) {
  const navigate = useNavigate();
  const { engine: engineConfig, preferences } = useSettings();
  const initialValidated = React.useMemo(() => {
    if (!initialFen) return START_FEN;
    const check = validateFenStrict(initialFen);
    return check.valid && check.fen ? check.fen : START_FEN;
  }, [initialFen]);

  const [fenInput, setFenInput] = React.useState(initialValidated);
  const [activeFen, setActiveFen] = React.useState(initialValidated);
  const [inputError, setInputError] = React.useState<string | null>(null);
  const [line, setLine] = React.useState<StudyLine | null>(null);
  const [orientation, setOrientation] = React.useState<Orientation>('white');
  const [editor, setEditor] = React.useState<EditorState | null>(null);
  const [editorOrientation, setEditorOrientation] = React.useState<Orientation>('white');
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  const currentFen = line ? (line.fens[line.cursor] ?? line.baseFen) : activeFen;
  const status = React.useMemo(() => gameStatusFromFen(currentFen), [currentFen]);
  const editing = editor !== null;
  const live = useLiveEvaluation(currentFen, engineConfig, Boolean(currentFen) && !editing);

  const livePosition = React.useMemo(
    () => (!editing && live.evaluation ? positionFromEvaluation(live.evaluation, currentFen) : null),
    [editing, live.evaluation, currentFen],
  );

  let displayPosition: PositionAnalysis | null = livePosition;
  let pending = false;
  let pendingLabel: string | undefined;
  if (!editing && !livePosition) {
    pending = live.status === 'loading' || live.status === 'searching';
    pendingLabel =
      live.status === 'loading'
        ? 'Loading Stockfish WebAssembly…'
        : live.status === 'searching'
          ? 'Stockfish is calculating this position…'
          : 'Waiting for Stockfish…';
  }
  const currentEval = React.useMemo(() => {
    const first = livePosition?.lines[0];
    return first ? whiteEvalFromUci(first.scoreCp, first.mate, livePosition.turn) : null;
  }, [livePosition]);

  const engineDisplay: EngineDisplay = {
    fen: currentFen,
    position: editing ? null : displayPosition,
    source: livePosition ? 'live' : 'none',
    pending: !editing && pending,
    pendingLabel,
    progress: !editing ? live.progress : null,
    download: live.download,
    engineInfo: live.engineInfo,
    error: !editing && live.status === 'error' ? (live.error ?? 'Stockfish could not analyze this position.') : null,
    onRetry: live.retry,
  };

  const applyFen = (raw: string, options: { announce?: boolean } = {}) => {
    const check = validateFenStrict(raw);
    if (!check.valid || !check.fen) {
      setInputError(check.error ?? 'That FEN is not a legal chess position.');
      return false;
    }
    setInputError(null);
    setFenInput(check.fen);
    setActiveFen(check.fen);
    setLine(null);
    if (options.announce) toast.success('FEN loaded — Stockfish is analyzing it live');
    return true;
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = event.clipboardData.getData('text');
    if (!pasted.trim()) return;
    setFenInput(pasted);
    // Defer so the textarea reflects the pasted value before we validate.
    window.setTimeout(() => {
      const check = validateFenStrict(pasted);
      if (check.valid && check.fen) {
        setInputError(null);
        setFenInput(check.fen);
        setActiveFen(check.fen);
        setLine(null);
      } else {
        setInputError(check.error ?? 'That FEN is not a legal chess position.');
      }
    }, 0);
  };

  const handleBoardMove = (move: BoardMove) => {
    let applied: ReturnType<Chess['move']> | null = null;
    let nextFen = '';
    try {
      const chess = new Chess(currentFen);
      applied = chess.move({ from: move.from, to: move.to, ...(move.promotion ? { promotion: move.promotion } : {}) });
      if (!applied) return;
      nextFen = chess.fen();
    } catch {
      return;
    }
    playMoveSound(currentFen, { from: move.from, to: move.to, ...(move.promotion ? { promotion: move.promotion } : {}) }, preferences.soundEnabled);
    const entry: LineMove = { san: applied.san, uci: moveToUci(applied), from: move.from, to: move.to };
    if (!line) {
      setLine({ baseFen: activeFen, moves: [entry], fens: [activeFen, nextFen], cursor: 1 });
      return;
    }
    const moves = [...line.moves.slice(0, line.cursor), entry];
    const fens = [...line.fens.slice(0, line.cursor + 1), nextFen];
    setLine({ baseFen: line.baseFen, moves, fens, cursor: moves.length });
  };

  const playUci = (uci: string) => {
    const parsed = parseUciMove(uci);
    if (!parsed) return;
    handleBoardMove({ from: parsed.from, to: parsed.to, ...(parsed.promotion ? { promotion: parsed.promotion } : {}) });
  };

  const lineBack = () => {
    if (!line) return;
    if (line.cursor > 0) setLine({ ...line, cursor: line.cursor - 1 });
    else setLine(null);
  };
  const lineForward = () => {
    if (!line) return;
    if (line.cursor < line.moves.length) setLine({ ...line, cursor: line.cursor + 1 });
  };
  const resetLine = () => setLine(null);

  const buildStudyPgn = (includeLine: boolean): string => {
    const base = line?.baseFen ?? activeFen;
    const sans = includeLine && line ? line.moves.slice(0, line.cursor).map((move) => move.san) : [];
    const date = new Date();
    const dateStr = `${date.getUTCFullYear()}.${String(date.getUTCMonth() + 1).padStart(2, '0')}.${String(date.getUTCDate()).padStart(2, '0')}`;
    return buildPgnFromMoves(base, sans, {
      Event: 'KnightScope position study',
      Site: 'KnightScope',
      Date: dateStr,
      Round: '-',
      White: 'Position',
      Black: 'Study',
      Result: '*',
    });
  };

  const handleCopyFen = async () => {
    try {
      await copyToClipboard(currentFen);
      toast.success('FEN copied to clipboard');
    } catch {
      toast.error('Could not access the clipboard.');
    }
  };

  const handleCopyPgn = async () => {
    try {
      await copyToClipboard(buildStudyPgn(true));
      toast.success('Position PGN copied');
    } catch {
      toast.error('Could not access the clipboard.');
    }
  };

  const handleDownloadPgn = () => {
    const pgn = buildStudyPgn(true);
    const blob = new Blob([pgn], { type: 'application/x-chess-pgn;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `knightscope-position-${sanitizeForFile(currentFen.split('/')[0] ?? 'fen')}.pgn`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success('Position PGN downloaded');
  };

  const saveToWorkspace = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const now = Date.now();
      const pgn = buildStudyPgn(false);
      const record: GameRecord = {
        id: makeGameId('fen', currentFen),
        source: 'fen',
        headers: {
          Event: 'Position study',
          Site: 'KnightScope',
          Date: '????.??.??',
          Round: '-',
          White: 'Position',
          Black: 'Study',
          Result: '*',
          SetUp: '1',
          FEN: currentFen,
        },
        pgn,
        initialFen: currentFen,
        moves: [],
        result: '*',
        white: 'Position',
        black: 'Study',
        event: 'Position study',
        createdAt: now,
        updatedAt: now,
      };
      await saveGame(record);
      navigate(`/analysis/${record.id}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save this position locally.');
    } finally {
      setSaving(false);
    }
  };

  const openEditor = (fromEmpty = false) => {
    if (fromEmpty) {
      setEditor(emptyEditor());
    } else {
      setEditor(editorFromFen(currentFen));
    }
    setEditorOrientation(orientation);
  };

  const handleEditorSquare = (square: string, row: number, col: number) => {
    setEditor((current) => {
      if (!current) return current;
      const nextGrid = current.grid.map((gridRow) => [...gridRow]);
      if (current.tool) {
        nextGrid[row]![col] = current.tool === 'erase' ? null : { ...current.tool };
        return { ...current, grid: nextGrid, selected: null, error: null };
      }
      const existing = current.grid[row]?.[col] ?? null;
      if (current.selected) {
        const { row: fromRow, col: fromCol } = current.selected;
        if (fromRow === row && fromCol === col) return { ...current, selected: null };
        const moving = current.grid[fromRow]?.[fromCol] ?? null;
        if (!moving) return { ...current, selected: null };
        nextGrid[fromRow]![fromCol] = null;
        nextGrid[row]![col] = moving;
        return { ...current, grid: nextGrid, selected: null, error: null };
      }
      if (existing) return { ...current, selected: { row, col }, error: null };
      return { ...current, selected: null, error: null };
    });
    void square;
  };

  const applyEditor = () => {
    if (!editor) return;
    const fen = editorToFen(editor);
    const check = validateFenStrict(fen);
    if (!check.valid || !check.fen) {
      setEditor({ ...editor, error: check.error ?? 'That position is not legal.' });
      return;
    }
    setEditor(null);
    applyFen(check.fen, { announce: true });
  };

  const lastMove = line && line.cursor > 0 ? { from: line.moves[line.cursor - 1]!.from, to: line.moves[line.cursor - 1]!.to } : null;
  const topPlayer = orientation === 'white' ? { color: 'b' as const, name: 'Black' } : { color: 'w' as const, name: 'White' };
  const bottomPlayer = orientation === 'white' ? { color: 'w' as const, name: 'White' } : { color: 'b' as const, name: 'Black' };
  const topActive = !status.isGameOver && status.turn === topPlayer.color;
  const bottomActive = !status.isGameOver && status.turn === bottomPlayer.color;

  return (
    <div className="space-y-5">
      {/* FEN input */}
      <section className="rounded-[1.5rem] border border-border/80 bg-card p-4 shadow-soft sm:p-5" aria-label="FEN input">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-[0.66rem] font-bold uppercase tracking-[0.15em] text-primary">FEN position studio</p>
            <h2 className="mt-1 font-display text-[1.5rem] font-semibold tracking-tight">Paste a position. Watch Stockfish unpack it.</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => { setEditor(editorFromFen(activeFen)); setEditorOrientation('white'); }} className="h-9 bg-card">
              <PencilRuler className="size-3.5" />
              Edit on board
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => openEditor(true)} className="h-9 bg-card">
              <Sparkles className="size-3.5" />
              Build from scratch
            </Button>
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-2.5 lg:flex-row lg:items-stretch">
          <div className="min-w-0 flex-1">
            <label htmlFor="fen-input" className="sr-only">
              FEN position
            </label>
            <Textarea
              id="fen-input"
              value={fenInput}
              onChange={(event) => {
                setFenInput(event.target.value);
                if (inputError) setInputError(null);
              }}
              onPaste={handlePaste}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  applyFen(fenInput, { announce: true });
                }
              }}
              spellCheck={false}
              placeholder="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
              className="min-h-[74px] resize-y font-mono text-xs leading-relaxed"
            />
          </div>
          <div className="flex shrink-0 flex-col gap-2 sm:flex-row lg:flex-col">
            <Button type="button" size="lg" onClick={() => applyFen(fenInput, { announce: true })} className="h-11 lg:h-10">
              Analyze FEN
              <ArrowRight className="size-4" />
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setFenInput(START_FEN);
                setInputError(null);
                setActiveFen(START_FEN);
                setLine(null);
              }}
              className="h-11 bg-card lg:h-10"
            >
              Reset to start
            </Button>
          </div>
        </div>
        <p className="mt-2 text-[0.72rem] leading-relaxed text-muted-foreground">
          Paste a full 6-field FEN (or the first 4 fields) to analyze it immediately. Press <kbd className="rounded border border-border bg-elevated px-1 py-0.5 font-mono text-[0.66rem]">Enter</kbd> to apply edits.
        </p>

        {inputError && (
          <div role="alert" className="mt-3 flex items-start gap-2.5 rounded-xl border border-destructive/25 bg-destructive/8 px-3.5 py-3">
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
            <div>
              <p className="text-sm font-bold text-destructive">That FEN isn’t a legal position</p>
              <p className="mt-0.5 text-[0.8rem] leading-relaxed text-muted-foreground">{inputError}</p>
            </div>
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[0.68rem] font-bold uppercase tracking-[0.12em] text-muted-foreground">Try</span>
          {SAMPLE_FENS.map((sample) => (
            <button
              key={sample.label}
              type="button"
              onClick={() => {
                setActiveFen(sample.fen);
                setFenInput(sample.fen);
                setLine(null);
                setInputError(null);
              }}
              className="rounded-full border border-border bg-elevated/60 px-3 py-1.5 text-[0.72rem] font-semibold text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
            >
              {sample.label}
            </button>
          ))}
          <span className="ml-auto inline-flex items-center gap-1.5 text-[0.7rem] text-muted-foreground">
            <ShieldCheck className="size-3.5 text-primary" />
            FEN stays on this device
          </span>
        </div>
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(320px,400px)]">
        {/* Board / editor */}
        <section className="min-w-0 rounded-[1.5rem] border border-border/80 bg-card p-3 shadow-soft sm:p-4" aria-label={editing ? 'Position editor' : 'Analysis board'}>
          {editor ? (
            <div>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
                <div>
                  <p className="text-[0.64rem] font-bold uppercase tracking-[0.15em] text-primary">Board editor</p>
                  <h3 className="mt-0.5 font-display text-xl font-semibold tracking-tight">Arrange your position</h3>
                </div>
                <Button type="button" variant="ghost" size="sm" onClick={() => setEditorOrientation((value) => (value === 'white' ? 'black' : 'white'))}>
                  <ArrowUpDown className="size-3.5" />
                  Flip
                </Button>
              </div>

              {/* Palette */}
              <div className="mb-3 rounded-2xl border border-border/70 bg-elevated/50 p-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    aria-pressed={editor.tool === null}
                    onClick={() => setEditor((current) => (current ? { ...current, tool: null, selected: null, error: null } : current))}
                    className={cn(
                      'inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-[0.74rem] font-bold transition-colors',
                      editor.tool === null ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground hover:text-foreground',
                    )}
                    title="Click a piece to select it, then click a destination square to move it"
                  >
                    <MousePointer2 className="size-3.5" />
                    Move pieces
                  </button>
                  <button
                    type="button"
                    aria-pressed={editor.tool === 'erase'}
                    onClick={() => setEditor((current) => (current ? { ...current, tool: 'erase', selected: null, error: null } : current))}
                    className={cn(
                      'inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-[0.74rem] font-bold transition-colors',
                      editor.tool === 'erase' ? 'border-destructive bg-destructive text-destructive-foreground' : 'border-border bg-card text-muted-foreground hover:text-foreground',
                    )}
                    title="Click squares to remove pieces"
                  >
                    <Eraser className="size-3.5" />
                    Remove
                  </button>
                  <span className="mx-1 hidden h-6 w-px bg-border sm:block" />
                  <div className="flex flex-wrap items-center gap-1" role="group" aria-label="White pieces to place">
                    {EDITOR_PIECE_TYPES.map((item) => {
                      const piece: PieceInfo = { color: 'w', type: item.type };
                      const active = editor.tool !== null && editor.tool !== 'erase' && editor.tool.color === 'w' && editor.tool.type === item.type;
                      return (
                        <button
                          key={`w-${item.type}`}
                          type="button"
                          aria-label={`Place white ${item.label}`}
                          aria-pressed={active}
                          onClick={() => setEditor((current) => (current ? { ...current, tool: { color: 'w', type: item.type }, selected: null, error: null } : current))}
                          className={cn('flex size-10 items-center justify-center rounded-xl border bg-[#f0e5d0] transition-all hover:-translate-y-0.5', active ? 'border-primary ring-2 ring-primary' : 'border-black/10')}
                        >
                          <img src={pieceImageSrc(piece)} alt="" className="size-8 object-contain" draggable={false} />
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Black pieces to place">
                    {EDITOR_PIECE_TYPES.map((item) => {
                      const piece: PieceInfo = { color: 'b', type: item.type };
                      const active = editor.tool !== null && editor.tool !== 'erase' && editor.tool.color === 'b' && editor.tool.type === item.type;
                      return (
                        <button
                          key={`b-${item.type}`}
                          type="button"
                          aria-label={`Place black ${item.label}`}
                          aria-pressed={active}
                          onClick={() => setEditor((current) => (current ? { ...current, tool: { color: 'b', type: item.type }, selected: null, error: null } : current))}
                          className={cn('flex size-10 items-center justify-center rounded-xl border bg-[#3f5c50] transition-all hover:-translate-y-0.5', active ? 'border-gold ring-2 ring-gold' : 'border-white/10')}
                        >
                          <img src={pieceImageSrc(piece)} alt="" className="size-8 object-contain" draggable={false} />
                        </button>
                      );
                    })}
                  </div>
                </div>
                <p className="mt-2 px-1 text-[0.7rem] leading-relaxed text-muted-foreground">
                  {editor.tool === null
                    ? 'Move mode: click a piece, then click its destination square. Pick a piece above to place new pieces.'
                    : editor.tool === 'erase'
                      ? 'Remove mode: click any piece to clear its square.'
                      : `Placing ${editor.tool.color === 'w' ? 'White' : 'Black'} ${editor.tool.type === 'n' ? 'knight' : editor.tool.type === 'b' ? 'bishop' : editor.tool.type === 'r' ? 'rook' : editor.tool.type === 'q' ? 'queen' : editor.tool.type === 'k' ? 'king' : 'pawn'} — click squares to stamp. Choose “Move pieces” when finished.`}
                </p>
              </div>

              <div className="mx-auto w-full max-w-[640px]">
                <EditorBoard editor={editor} onSquareClick={handleEditorSquare} orientation={editorOrientation} />
              </div>

              <div className="mx-auto mt-4 grid max-w-[720px] gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-border/70 bg-elevated/50 p-3">
                  <p className="text-[0.66rem] font-bold uppercase tracking-[0.13em] text-muted-foreground">Side to move</p>
                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    {(['w', 'b'] as const).map((color) => (
                      <button
                        key={color}
                        type="button"
                        aria-pressed={editor.turn === color}
                        onClick={() => setEditor((current) => (current ? { ...current, turn: color, error: null } : current))}
                        className={cn(
                          'h-9 rounded-xl border text-[0.78rem] font-bold transition-colors',
                          editor.turn === color ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground hover:text-foreground',
                        )}
                      >
                        {color === 'w' ? 'White' : 'Black'}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="rounded-2xl border border-border/70 bg-elevated/50 p-3">
                  <p className="text-[0.66rem] font-bold uppercase tracking-[0.13em] text-muted-foreground">Castling rights</p>
                  <div className="mt-2 grid grid-cols-4 gap-1.5">
                    {(['K', 'Q', 'k', 'q'] as const).map((right) => {
                      const labels: Record<typeof right, string> = { K: 'White O-O', Q: 'White O-O-O', k: 'Black O-O', q: 'Black O-O-O' };
                      const active = editor.castling[right];
                      return (
                        <button
                          key={right}
                          type="button"
                          aria-label={labels[right]}
                          aria-pressed={active}
                          title={labels[right]}
                          onClick={() => setEditor((current) => (current ? { ...current, castling: { ...current.castling, [right]: !active }, error: null } : current))}
                          className={cn(
                            'h-9 rounded-xl border font-mono text-[0.8rem] font-bold transition-colors',
                            active ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground hover:text-foreground',
                          )}
                        >
                          {right}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {editor.error && (
                <div role="alert" className="mx-auto mt-3 flex max-w-[720px] items-start gap-2.5 rounded-xl border border-destructive/25 bg-destructive/8 px-3.5 py-3">
                  <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
                  <div>
                    <p className="text-sm font-bold text-destructive">This position can’t be analyzed</p>
                    <p className="mt-0.5 text-[0.8rem] leading-relaxed text-muted-foreground">{editor.error}</p>
                  </div>
                </div>
              )}

              <div className="mx-auto mt-4 flex max-w-[720px] flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  <Button type="button" variant="outline" size="sm" onClick={() => setEditor(editorFromFen(START_FEN))} className="bg-card">
                    Start position
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setEditor((current) => (current ? { ...emptyEditor(), turn: current.turn, castling: current.castling } : current))}>
                    <Trash2 className="size-3.5" />
                    Clear board
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" onClick={() => setEditor(null)} className="bg-card">
                    Cancel
                  </Button>
                  <Button type="button" onClick={applyEditor}>
                    <Check className="size-4" />
                    Apply &amp; analyze
                  </Button>
                </div>
              </div>
              <p className="mx-auto mt-3 max-w-[720px] text-[0.7rem] leading-relaxed text-muted-foreground">
                Positions are validated strictly: both kings are required, the side not to move cannot be in check, kings cannot be adjacent,
                castling rights must match home squares and pawns cannot stand on the first or eighth rank.
              </p>
            </div>
          ) : (
            <>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
                <div>
                  <p className="text-[0.64rem] font-bold uppercase tracking-[0.15em] text-primary">Live analysis board</p>
                  <h3 className="mt-0.5 font-display text-xl font-semibold tracking-tight">
                    {line && line.cursor > 0 ? `Line · ${line.moves[line.cursor - 1]?.san}` : 'Position ready'}
                  </h3>
                </div>
                <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.66rem] font-bold', status.isGameOver ? 'bg-gold/15 text-[#8b6526] dark:text-gold' : 'bg-primary/10 text-primary')}>
                  <span className={cn('size-1.5 rounded-full', status.isGameOver ? 'bg-gold' : 'bg-primary')} />
                  {status.isGameOver ? gameStatusLabel(status.isCheckmate, status.isStalemate, status.isDraw) : `${status.turn === 'w' ? 'White' : 'Black'} to move`}
                </span>
              </div>

              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2.5 sm:gap-x-3">
                <PlayerBar name={topPlayer.name} color={topPlayer.color} active={topActive} className="mb-1.5" />
                <div aria-hidden="true" />
                <Chessboard
                  fen={currentFen}
                  orientation={orientation}
                  onMove={handleBoardMove}
                  interactive={!status.isGameOver}
                  lastMove={lastMove}
                  showCoordinates={preferences.showCoordinates}
                  bestMoveUci={livePosition?.bestMoveUci ?? null}
                  boardLabel="FEN analysis board"
                />
                <EvalBar value={currentEval} pending={pending || (live.status === 'loading' && !editing)} orientation={orientation} />
                <PlayerBar name={bottomPlayer.name} color={bottomPlayer.color} active={bottomActive} className="mt-1.5" />
                <div aria-hidden="true" />
              </div>

              {/* Line moves */}
              {line && line.moves.length > 0 && (
                <div className="mt-3.5 rounded-2xl border border-gold/30 bg-gold/8 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[0.68rem] font-bold uppercase tracking-[0.13em] text-[#8b6526] dark:text-gold">Your line · click a move to review it</p>
                    <Button type="button" variant="outline" size="sm" onClick={resetLine} className="h-8 bg-card">
                      <RotateCcw className="size-3.5" />
                      Back to position
                    </Button>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {line.moves.map((move, index) => {
                      const plyInLine = index + 1;
                      const ply = index + 1;
                      const prefix = ply % 2 === 1 ? `${Math.ceil(ply / 2)}.` : `${Math.ceil(ply / 2)}...`;
                      return (
                        <button
                          key={`${move.uci}-${index}`}
                          type="button"
                          onClick={() => setLine({ ...line, cursor: plyInLine })}
                          className={cn(
                            'rounded-lg px-2 py-1 font-mono text-[0.78rem] font-bold transition-colors',
                            line.cursor === plyInLine ? 'bg-foreground text-background' : 'bg-card/75 text-foreground hover:bg-card',
                          )}
                        >
                          <span className="mr-1 text-[0.62rem] font-medium opacity-55">{prefix}</span>
                          {move.san}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Controls */}
              <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-0.5 rounded-full border border-border/80 bg-elevated/70 p-1" role="group" aria-label="Line navigation">
                  <IconBtn label="Starting position of this study" onClick={resetLine} disabled={!line}>
                    <ChevronsLeft className="size-4" />
                  </IconBtn>
                  <IconBtn label="Previous position" onClick={lineBack} disabled={!line || (line.cursor === 0 && !line)}>
                    <ChevronLeft className="size-4" />
                  </IconBtn>
                  <IconBtn label="Next position" onClick={lineForward} disabled={!line || line.cursor >= line.moves.length}>
                    <ChevronRight className="size-4" />
                  </IconBtn>
                  <IconBtn label="End of line" onClick={() => line && setLine({ ...line, cursor: line.moves.length })} disabled={!line || line.cursor >= line.moves.length}>
                    <ChevronsRight className="size-4" />
                  </IconBtn>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button type="button" variant="outline" size="sm" onClick={() => void handleCopyFen()} className="h-9 bg-card">
                    <Copy className="size-3.5" />
                    Copy FEN
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => void handleCopyPgn()} className="h-9 bg-card">
                    <Copy className="size-3.5" />
                    Copy PGN
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={handleDownloadPgn} className="h-9 bg-card" aria-label="Export position as PGN" title="Export position as PGN">
                    <Download className="size-3.5" />
                  </Button>
                  <Button type="button" variant="outline" size="icon-sm" onClick={() => setOrientation((value) => (value === 'white' ? 'black' : 'white'))} aria-label="Flip board" title="Flip board" className="size-9 bg-card">
                    <ArrowUpDown className="size-4" />
                  </Button>
                </div>
              </div>

              <div className="mt-3.5 flex flex-col gap-2.5 rounded-2xl border border-border/70 bg-elevated/50 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-[0.76rem] leading-relaxed text-muted-foreground">
                  Move pieces on the board to test ideas. The engine evaluates each new position live. Export the PGN or keep this position as a
                  local study.
                </p>
                <div className="flex shrink-0 flex-wrap gap-2">
                  <Button type="button" variant="gold" size="sm" onClick={() => void saveToWorkspace()} disabled={saving} className="h-9">
                    {saving ? <LoaderCircle className="size-3.5 animate-spin" /> : <BookmarkPlus className="size-3.5" />}
                    Save &amp; open workspace
                  </Button>
                </div>
              </div>
            </>
          )}
        </section>

        {/* Engine side */}
        <div className="min-w-0 space-y-4">
          {editing ? (
            <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-soft">
              <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <PencilRuler className="size-5" />
              </span>
              <h3 className="mt-4 font-display text-xl font-semibold tracking-tight">Your position is being edited</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                Arrange the pieces, choose who moves next and set castling rights, then select <span className="font-semibold text-foreground">Apply &amp; analyze</span>.
                KnightScope validates the position before asking Stockfish to evaluate it — so the engine never receives an illegal setup.
              </p>
              <ul className="mt-4 space-y-2 text-[0.8rem] text-muted-foreground">
                {['Both kings must be on the board', 'Side not to move cannot be in check', 'Castling rights need king and rook at home', 'No pawns on the first or eighth rank'].map((rule) => (
                  <li key={rule} className="flex items-start gap-2">
                    <Check className="mt-0.5 size-3.5 shrink-0 text-primary" />
                    {rule}
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <>
              <EnginePanel display={engineDisplay} onPlayUci={status.isGameOver ? undefined : playUci} onOpenSettings={() => setSettingsOpen(true)} />
              <div className="rounded-2xl border border-border/70 bg-elevated/45 px-4 py-3 text-[0.72rem] leading-relaxed text-muted-foreground">
                <p className="inline-flex items-center gap-1.5 font-bold text-foreground">
                  <Settings2 className="size-3.5 text-primary" />
                  Engine settings
                </p>
                <p className="mt-1">
                  Live position analysis uses the single-threaded Stockfish build, depth {engineConfig.depth}, up to {(engineConfig.movetimeMs / 1000).toFixed(1)}s and {engineConfig.multipv} candidate line{engineConfig.multipv > 1 ? 's' : ''}. Change these in settings or from the gear above.
                </p>
              </div>
            </>
          )}
        </div>
      </div>

      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Engine settings</DialogTitle>
            <DialogDescription>Live position analysis updates immediately. Full-game presets apply to your next review.</DialogDescription>
          </DialogHeader>
          <EngineSettingsPanel />
        </DialogContent>
      </Dialog>

    </div>
  );
}

function IconBtn({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-card hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-35"
    >
      {children}
    </button>
  );
}
