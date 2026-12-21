import * as React from 'react';
import type { Color, PieceSymbol } from 'chess.js';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  displayToSquare,
  gameStatusFromFen,
  isLightSquare,
  legalMovesFrom,
  parseFenBoard,
  pieceImageSrc,
  pieceName,
  squareToDisplay,
  type AnnotationArrow,
  type LegalMoveOption,
  type Orientation,
  type PieceInfo,
  type SquareHighlight,
} from '@/lib/chess/board';
import { parseUciMove } from '@/features/engine/types';
import { cn } from '@/lib/utils';

export interface BoardMove {
  from: string;
  to: string;
  promotion?: string;
}

export interface ChessboardProps {
  fen: string;
  orientation?: Orientation;
  /** Called after the board has validated a legal move. */
  onMove?: (move: BoardMove) => void;
  interactive?: boolean;
  /** Last move to highlight. `from === to` renders no highlight. */
  lastMove?: { from: string; to: string } | null;
  showCoordinates?: boolean;
  /** When true, left-drag draws arrows and taps toggle square highlights instead of moving pieces. */
  annotationMode?: boolean;
  annotationColor?: string;
  arrows?: AnnotationArrow[];
  highlights?: SquareHighlight[];
  /** UCI best move rendered as a green arrow. */
  bestMoveUci?: string | null;
  /** Increment this value to clear user-drawn arrows and square highlights. */
  clearAnnotationsToken?: number;
  className?: string;
  boardLabel?: string;
}

interface AnnotationDragState {
  from: string;
  fromPoint: { x: number; y: number };
  x: number;
  y: number;
  active: boolean;
}

interface PieceDragState {
  from: string;
  piece: PieceInfo;
  x: number;
  y: number;
  dragging: boolean;
  wasSelected: boolean;
  pointerId: number;
}

function arrowShape(x1: number, y1: number, x2: number, y2: number) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.hypot(dx, dy);
  if (length < 0.08) return null;
  const ux = dx / length;
  const uy = dy / length;
  const startOffset = Math.min(0.28, length * 0.24);
  const headLength = Math.min(0.34, length * 0.36);
  const endOffset = 0.12;
  const sx = x1 + ux * startOffset;
  const sy = y1 + uy * startOffset;
  const tipX = x2 - ux * endOffset;
  const tipY = y2 - uy * endOffset;
  const baseX = tipX - ux * headLength;
  const baseY = tipY - uy * headLength;
  const perpX = -uy * 0.17;
  const perpY = ux * 0.17;
  const lineEndX = baseX + ux * 0.02;
  const lineEndY = baseY + uy * 0.02;
  return {
    line: { x1: sx, y1: sy, x2: lineEndX, y2: lineEndY },
    head: `${tipX},${tipY} ${baseX + perpX},${baseY + perpY} ${baseX - perpX},${baseY - perpY}`,
  };
}

function squareCenter(square: string, orientation: Orientation): { x: number; y: number } {
  const { row, col } = squareToDisplay(square, orientation);
  return { x: col + 0.5, y: row + 0.5 };
}

function Arrow({
  from,
  to,
  color,
  orientation,
}: {
  from: string;
  to: string;
  color: string;
  orientation: Orientation;
}) {
  if (from === to) return null;
  const start = squareCenter(from, orientation);
  const end = squareCenter(to, orientation);
  const shape = arrowShape(start.x, start.y, end.x, end.y);
  if (!shape) return null;
  return (
    <g>
      <line
        x1={shape.line.x1}
        y1={shape.line.y1}
        x2={shape.line.x2}
        y2={shape.line.y2}
        stroke={color}
        strokeWidth={0.15}
        strokeLinecap="round"
        opacity={0.86}
      />
      <polygon points={shape.head} fill={color} opacity={0.9} />
    </g>
  );
}

const PROMOTION_PIECES: Array<{ type: PieceSymbol; label: string }> = [
  { type: 'q', label: 'Queen' },
  { type: 'r', label: 'Rook' },
  { type: 'b', label: 'Bishop' },
  { type: 'n', label: 'Knight' },
];

export function Chessboard({
  fen,
  orientation = 'white',
  onMove,
  interactive = true,
  lastMove,
  showCoordinates = true,
  annotationMode = false,
  annotationColor = '#e6b450',
  arrows = [],
  highlights = [],
  bestMoveUci = null,
  clearAnnotationsToken = 0,
  className,
  boardLabel = 'Interactive chessboard',
}: ChessboardProps) {
  const boardRef = React.useRef<HTMLDivElement>(null);
  const [selected, setSelected] = React.useState<string | null>(null);
  const [legal, setLegal] = React.useState<LegalMoveOption[]>([]);
  const [promotion, setPromotion] = React.useState<{ from: string; to: string; color: Color } | null>(null);
  const [drag, setDrag] = React.useState<PieceDragState | null>(null);
  const dragRef = React.useRef<PieceDragState | null>(null);
  const [dragTarget, setDragTarget] = React.useState<string | null>(null);
  const [ownArrows, setOwnArrows] = React.useState<AnnotationArrow[]>([]);
  const [ownHighlights, setOwnHighlights] = React.useState<SquareHighlight[]>([]);
  const annotationDragRef = React.useRef<AnnotationDragState | null>(null);
  const [annotationGhost, setAnnotationGhost] = React.useState<AnnotationDragState | null>(null);
  const legalRef = React.useRef<LegalMoveOption[]>([]);
  const selectedRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    legalRef.current = legal;
  }, [legal]);
  React.useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);

  // A new position invalidates selection, drags and temporary annotations.
  React.useEffect(() => {
    setSelected(null);
    setLegal([]);
    legalRef.current = [];
    selectedRef.current = null;
    setPromotion(null);
    setOwnArrows([]);
    setOwnHighlights([]);
    dragRef.current = null;
    setDrag(null);
    setDragTarget(null);
    annotationDragRef.current = null;
    setAnnotationGhost(null);
  }, [fen]);

  React.useEffect(() => {
    if (!interactive) {
      setSelected(null);
      setLegal([]);
    }
  }, [interactive]);

  React.useEffect(() => {
    if (clearAnnotationsToken > 0) {
      setOwnArrows([]);
      setOwnHighlights([]);
    }
  }, [clearAnnotationsToken]);

  const grid = React.useMemo(() => parseFenBoard(fen), [fen]);
  const status = React.useMemo(() => gameStatusFromFen(fen), [fen]);
  const sideToMove = status.turn;
  const turnLetter = (fen.trim().split(/\s+/)[1] ?? 'w') === 'b' ? 'b' : 'w';

  const selectSquare = (square: string) => {
    const moves = legalMovesFrom(fen, square);
    setSelected(square);
    setLegal(moves);
    legalRef.current = moves;
    selectedRef.current = square;
  };

  const clearSelection = () => {
    setSelected(null);
    setLegal([]);
    legalRef.current = [];
    selectedRef.current = null;
  };

  const finishMove = (from: string, to: string, promotionPiece?: string) => {
    clearSelection();
    setOwnArrows([]);
    setOwnHighlights([]);
    onMove?.({ from, to, ...(promotionPiece ? { promotion: promotionPiece } : {}) });
  };

  const attemptMove = (from: string, to: string) => {
    const candidates = legalRef.current.filter((move) => move.to === to);
    if (candidates.length === 0) {
      // The selected piece may have changed without a render; recompute once.
      const fresh = legalMovesFrom(fen, from).filter((move) => move.to === to);
      if (fresh.length === 0) return;
      handleCandidates(from, to, fresh);
      return;
    }
    handleCandidates(from, to, candidates);
  };

  const handleCandidates = (from: string, to: string, candidates: LegalMoveOption[]) => {
    if (candidates.some((move) => move.promotion)) {
      setPromotion({ from, to, color: sideToMove });
      return;
    }
    finishMove(from, to);
  };

  const squareFromPoint = (clientX: number, clientY: number): string | null => {
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return null;
    const col = Math.floor(((clientX - rect.left) / rect.width) * 8);
    const row = Math.floor(((clientY - rect.top) / rect.height) * 8);
    if (col < 0 || col > 7 || row < 0 || row > 7) return null;
    return displayToSquare(row, col, orientation);
  };

  const squareFromEvent = (target: EventTarget | null): string | null => {
    if (!(target instanceof Element)) return null;
    const element = target.closest<HTMLElement>('[data-square]');
    return element?.dataset.square ?? null;
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (promotion) return;
    const square = squareFromEvent(event.target) ?? squareFromPoint(event.clientX, event.clientY);
    if (!square) return;

    const isAnnotationGesture = event.button === 2 || (event.button === 0 && annotationMode);
    if (isAnnotationGesture) {
      event.preventDefault();
      try {
        boardRef.current?.setPointerCapture(event.pointerId);
      } catch {
        // Ignore pointer-capture failures for synthetic events.
      }
      const state: AnnotationDragState = {
        from: square,
        fromPoint: squareCenter(square, orientation),
        x: event.clientX,
        y: event.clientY,
        active: false,
      };
      annotationDragRef.current = state;
      setAnnotationGhost(state);
      return;
    }

    if (event.button !== 0 || !interactive) return;

    if (selectedRef.current) {
      const isTarget = legalRef.current.some((move) => move.to === square);
      if (isTarget && square !== selectedRef.current) {
        event.preventDefault();
        attemptMove(selectedRef.current, square);
        return;
      }
    }

    // The FEN grid is always stored from rank 8 to rank 1, file a to h,
    // independent of the board orientation shown on screen.
    const boardCol = square.charCodeAt(0) - 97;
    const boardRow = 8 - Number(square[1]);
    const piece = grid[boardRow]?.[boardCol] ?? null;
    if (piece && piece.color === turnLetter) {
      const wasSelected = selectedRef.current === square;
      selectSquare(square);
      try {
        boardRef.current?.setPointerCapture(event.pointerId);
      } catch {
        // Ignore.
      }
      const dragState: PieceDragState = {
        from: square,
        piece,
        x: event.clientX,
        y: event.clientY,
        dragging: false,
        wasSelected,
        pointerId: event.pointerId,
      };
      dragRef.current = dragState;
      setDrag(dragState);
    } else {
      clearSelection();
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const annotation = annotationDragRef.current;
    if (annotation) {
      const dx = event.clientX - annotation.x;
      const dy = event.clientY - annotation.y;
      const moved = annotation.active || Math.hypot(dx, dy) > 6;
      const next: AnnotationDragState = {
        ...annotation,
        x: event.clientX,
        y: event.clientY,
        active: moved,
      };
      annotationDragRef.current = next;
      setAnnotationGhost(next);
      if (moved) event.preventDefault();
      return;
    }

    const current = dragRef.current;
    if (!current) return;
    const dx = event.clientX - current.x;
    const dy = event.clientY - current.y;
    const moved = current.dragging || Math.hypot(dx, dy) > 5;
    if (!moved && !current.dragging) return;
    const rect = boardRef.current?.getBoundingClientRect();
    const pointerX = event.clientX;
    const pointerY = event.clientY;
    const next: PieceDragState = { ...current, dragging: true, x: pointerX, y: pointerY };
    dragRef.current = next;
    setDrag(next);
    setDragTarget(rect ? computeTargetAt(current.from, pointerX, pointerY) : null);
    event.preventDefault();
  };

  const computeTargetAt = (from: string, clientX: number, clientY: number): string | null => {
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const relX = ((clientX - rect.left) / rect.width) * 8;
    const relY = ((clientY - rect.top) / rect.height) * 8;
    if (relX < 0 || relX >= 8 || relY < 0 || relY >= 8) return null;
    const candidate = displayToSquare(Math.floor(relY), Math.floor(relX), orientation);
    if (candidate === from) return candidate;
    return legalRef.current.some((move) => move.to === candidate) ? candidate : null;
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    try {
      boardRef.current?.releasePointerCapture(event.pointerId);
    } catch {
      // Ignore.
    }

    const annotation = annotationDragRef.current;
    if (annotation) {
      annotationDragRef.current = null;
      setAnnotationGhost(null);
      const dx = event.clientX - annotation.x;
      const dy = event.clientY - annotation.y;
      const moved = annotation.active || Math.hypot(dx, dy) > 6;
      const to = moved ? squareFromPoint(event.clientX, event.clientY) : annotation.from;
      if (moved && to && to !== annotation.from) {
        toggleArrow(annotation.from, to);
      } else if (!moved) {
        toggleHighlight(annotation.from);
      }
      return;
    }

    const current = dragRef.current;
    if (!current) return;
    dragRef.current = null;
    setDrag(null);
    setDragTarget(null);
    const target = squareFromPoint(event.clientX, event.clientY);

    if (current.dragging) {
      if (target && target !== current.from && legalRef.current.some((move) => move.to === target)) {
        attemptMove(current.from, target);
      }
      return;
    }

    if (current.wasSelected) clearSelection();
  };

  const handlePointerCancel = () => {
    annotationDragRef.current = null;
    setAnnotationGhost(null);
    dragRef.current = null;
    setDrag(null);
    setDragTarget(null);
  };

  const toggleArrow = (from: string, to: string) => {
    setOwnArrows((prev) => {
      const exists = prev.some((arrow) => (arrow.from === from && arrow.to === to) || (arrow.from === to && arrow.to === from));
      if (exists) {
        return prev.filter((arrow) => !((arrow.from === from && arrow.to === to) || (arrow.from === to && arrow.to === from)));
      }
      return [...prev, { from, to, color: annotationColor }];
    });
  };

  const toggleHighlight = (square: string) => {
    setOwnHighlights((prev) => {
      const exists = prev.some((item) => item.square === square);
      if (exists) return prev.filter((item) => item.square !== square);
      return [...prev, { square, color: annotationColor }];
    });
  };

  const handlePromotion = (type: PieceSymbol) => {
    if (!promotion) return;
    const { from, to } = promotion;
    setPromotion(null);
    finishMove(from, to, type);
  };

  const legalTargets = React.useMemo(() => new Set(legal.map((move) => move.to)), [legal]);
  const legalCaptureTargets = React.useMemo(
    () => new Set(legal.filter((move) => move.captured).map((move) => move.to)),
    [legal],
  );

  const bestMoveArrow = React.useMemo(() => {
    if (!bestMoveUci) return null;
    const parsed = parseUciMove(bestMoveUci);
    return parsed ? { from: parsed.from, to: parsed.to, color: '#d7a63f' } : null;
  }, [bestMoveUci]);

  const allArrows = [...(bestMoveArrow ? [bestMoveArrow] : []), ...arrows, ...ownArrows];
  const allHighlights = [...highlights, ...ownHighlights];
  const rect = boardRef.current?.getBoundingClientRect();
  const annotationEnd = (() => {
    if (!annotationGhost || !rect || rect.width === 0) return null;
    return {
      x: ((annotationGhost.x - rect.left) / rect.width) * 8,
      y: ((annotationGhost.y - rect.top) / rect.height) * 8,
    };
  })();

  const rows = [0, 1, 2, 3, 4, 5, 6, 7];
  const cols = [0, 1, 2, 3, 4, 5, 6, 7];

  return (
    <div className={cn('relative w-full', className)}>
      <div
        ref={boardRef}
        role="grid"
        aria-label={boardLabel}
        tabIndex={0}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onContextMenu={(event) => event.preventDefault()}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            clearSelection();
            setOwnArrows([]);
            setOwnHighlights([]);
          }
        }}
        className="relative aspect-square w-full touch-none overflow-hidden rounded-[14px] shadow-board outline-none select-none focus-visible:ring-2 focus-visible:ring-gold/70 md:rounded-[18px]"
        style={{ touchAction: 'none' }}
      >
        <div className="grid h-full w-full grid-cols-8 grid-rows-8">
          {rows.map((row) =>
            cols.map((col) => {
              const square = displayToSquare(row, col, orientation);
              const boardRow = 8 - Number(square[1]);
              const boardCol = square.charCodeAt(0) - 97;
              const piece = grid[boardRow]?.[boardCol] ?? null;
              const light = isLightSquare(square);
              const isSelected = selected === square;
              const isLast = lastMove && lastMove.from !== lastMove.to && (lastMove.from === square || lastMove.to === square);
              const isCheck = status.checkSquare === square;
              const isLegal = legalTargets.has(square);
              const isCapture = legalCaptureTargets.has(square);
              const isDragOrigin = drag?.dragging && drag.from === square;
              const isDragTarget = dragTarget === square;
              const isBottomRow = row === 7;
              const isLeftCol = col === 0;

              return (
                <div
                  key={square}
                  role="gridcell"
                  data-square={square}
                  aria-label={`${square}${piece ? `, ${pieceName(piece)}` : ', empty'}`}
                  aria-selected={isSelected}
                  className={cn(
                    'relative flex touch-none items-center justify-center',
                    light ? 'bg-[var(--board-light)]' : 'bg-[var(--board-dark)]',
                  )}
                >
                  {isLast && <div className="pointer-events-none absolute inset-0 bg-[var(--board-last)] opacity-45" />}
                  {isSelected && <div className="pointer-events-none absolute inset-0 bg-[var(--board-sel)] opacity-65" />}
                  {allHighlights
                    .filter((item) => item.square === square)
                    .map((item, index) => (
                      <div
                        key={`${item.square}-${index}`}
                        className="pointer-events-none absolute inset-0"
                        style={{ backgroundColor: item.color, opacity: 0.42, mixBlendMode: 'multiply' }}
                      />
                    ))}
                  {isCheck && (
                    <div
                      className="pointer-events-none absolute inset-0"
                      style={{
                        background: 'radial-gradient(circle at 50% 50%, rgba(220,62,52,0.92) 0%, rgba(220,62,52,0.55) 42%, rgba(220,62,52,0) 72%)',
                      }}
                    />
                  )}
                  {isDragTarget && <div className="pointer-events-none absolute inset-0 ring-4 ring-inset ring-white/70" />}
                  {isLegal && !isCapture && (
                    <span className="pointer-events-none absolute z-[6] size-[22%] rounded-full bg-[#0c1d16]/25 shadow-[0_0_0_1px_rgba(255,255,255,0.08)]" />
                  )}
                  {isLegal && isCapture && (
                    <span
                      className="pointer-events-none absolute inset-0 z-[5] rounded-[2px]"
                      style={{ boxShadow: 'inset 0 0 0 clamp(4px, 1.2vw, 7px) rgba(10,28,20,0.24)' }}
                    />
                  )}
                  {piece && (
                    <img
                      src={pieceImageSrc(piece)}
                      alt={pieceName(piece)}
                      draggable={false}
                      className={cn(
                        'pointer-events-none relative z-10 h-[88%] w-[88%] object-contain drop-shadow-[0_3px_2px_rgba(0,0,0,0.28)] transition-opacity duration-100',
                        isDragOrigin && 'opacity-20',
                      )}
                    />
                  )}
                  {showCoordinates && isBottomRow && (
                    <span
                      className="pointer-events-none absolute bottom-[3px] right-[4px] z-20 text-[clamp(7px,1.35vw,11px)] font-extrabold leading-none opacity-90"
                      style={{ color: light ? 'var(--board-coord-light)' : 'var(--board-coord-dark)' }}
                    >
                      {square[0]}
                    </span>
                  )}
                  {showCoordinates && isLeftCol && (
                    <span
                      className="pointer-events-none absolute left-[4px] top-[3px] z-20 text-[clamp(7px,1.35vw,11px)] font-extrabold leading-none opacity-90"
                      style={{ color: light ? 'var(--board-coord-light)' : 'var(--board-coord-dark)' }}
                    >
                      {square[1]}
                    </span>
                  )}
                </div>
              );
            }),
          )}
        </div>

        {(allArrows.length > 0 || annotationGhost) && (
          <svg
            viewBox="0 0 8 8"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-20 h-full w-full"
          >
            {allArrows.map((arrow, index) => (
              <Arrow
                key={`${arrow.from}-${arrow.to}-${index}`}
                from={arrow.from}
                to={arrow.to}
                color={arrow.color ?? annotationColor}
                orientation={orientation}
              />
            ))}
            {annotationGhost && annotationGhost.active && annotationEnd && (
              <ArrowPoints
                fromPoint={annotationGhost.fromPoint}
                toPoint={annotationEnd}
                color={annotationColor}
              />
            )}
          </svg>
        )}

        {drag?.dragging && rect && (
          <img
            src={pieceImageSrc(drag.piece)}
            alt=""
            aria-hidden="true"
            draggable={false}
            className="pointer-events-none absolute z-40 h-[13%] w-[13%] -translate-x-1/2 -translate-y-1/2 object-contain drop-shadow-[0_12px_12px_rgba(0,0,0,0.4)]"
            style={{
              left: drag.x - rect.left,
              top: drag.y - rect.top,
            }}
          />
        )}

        {(status.isCheckmate || status.isStalemate) && (
          <div className="pointer-events-none absolute inset-x-0 bottom-3 z-30 flex justify-center">
            <span className="rounded-full bg-[#0b1712]/88 px-3.5 py-1.5 text-[0.68rem] font-bold uppercase tracking-[0.16em] text-white shadow-lg backdrop-blur">
              {status.isCheckmate ? 'Checkmate' : 'Stalemate'}
            </span>
          </div>
        )}

        {annotationMode && (
          <div className="pointer-events-none absolute left-3 top-3 z-30 flex items-center gap-1.5 rounded-full bg-[#0b1712]/82 px-2.5 py-1 text-[0.62rem] font-bold uppercase tracking-[0.13em] text-white backdrop-blur">
            <span className="size-2 rounded-full" style={{ backgroundColor: annotationColor }} />
            Draw arrows
          </div>
        )}
      </div>

      <Dialog open={Boolean(promotion)} onOpenChange={(open) => !open && setPromotion(null)}>
        <DialogContent className="max-w-sm" showClose={false}>
          <DialogHeader>
            <DialogTitle>Promote your pawn</DialogTitle>
            <DialogDescription>Choose the piece you want to promote to. The move is only played once you pick one.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-4 gap-2.5">
            {PROMOTION_PIECES.map((item) => {
              const color = promotion?.color ?? 'w';
              return (
                <button
                  key={item.type}
                  type="button"
                  onClick={() => handlePromotion(item.type)}
                  className="group flex flex-col items-center gap-1.5 rounded-xl border border-border bg-elevated p-2.5 transition-all hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label={`Promote to ${item.label}`}
                >
                  <img
                    src={pieceImageSrc({ color, type: item.type })}
                    alt=""
                    className="size-14 object-contain drop-shadow-sm transition-transform group-hover:scale-105 sm:size-16"
                  />
                  <span className="text-[0.7rem] font-bold uppercase tracking-[0.08em] text-muted-foreground">{item.label}</span>
                </button>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ArrowPoints({
  fromPoint,
  toPoint,
  color,
}: {
  fromPoint: { x: number; y: number };
  toPoint: { x: number; y: number };
  color: string;
}) {
  const shape = arrowShape(fromPoint.x, fromPoint.y, toPoint.x, toPoint.y);
  if (!shape) return null;
  return (
    <g>
      <line
        x1={shape.line.x1}
        y1={shape.line.y1}
        x2={shape.line.x2}
        y2={shape.line.y2}
        stroke={color}
        strokeWidth={0.15}
        strokeLinecap="round"
        opacity={0.75}
      />
      <polygon points={shape.head} fill={color} opacity={0.8} />
    </g>
  );
}
