import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Chessboard } from '@/components/chessboard/chessboard';
import { MoveClassIcon } from '@/components/analysis/move-class-icon';
import { MoveList } from '@/components/analysis/move-list';
import { EvalBar } from '@/components/evaluation/eval-bar';
import { MOVE_CLASS_META } from '@/features/game-analysis/classify';
import type { MoveAnalysis } from '@/features/game-analysis/types';
import { START_FEN } from '@/lib/chess/fen';

const START = START_FEN;

function analysisMove(ply: number, san: string, classification: MoveAnalysis['classification']): MoveAnalysis {
  return {
    ply,
    moveNumber: Math.ceil(ply / 2),
    color: ply % 2 === 1 ? 'w' : 'b',
    san,
    uci: 'e2e4',
    fenBefore: START,
    fenAfter: START,
    evalBefore: { cp: 20, mate: null },
    evalAfter: { cp: 20, mate: null },
    cpBeforeWhite: 20,
    cpAfterWhite: 20,
    cpBeforeMover: 20,
    cpAfterMover: 20,
    cpLoss: 0,
    winProbDrop: 0,
    accuracy: 100,
    classification,
    tags: [],
    bestMoveUci: 'e2e4',
    bestMoveSan: 'e4',
    bestLine: null,
    alternatives: [],
    explanation: 'A test move.',
    isCritical: false,
  };
}

describe('EvalBar', () => {
  it('shows a neutral pending state with a readable label', () => {
    render(<EvalBar value={null} pending />);
    const meter = screen.getByRole('meter');
    expect(meter).toHaveAttribute('aria-label', 'Engine evaluation pending');
    expect(screen.getByText('…')).toBeInTheDocument();
    expect(screen.queryByText('+0.35')).not.toBeInTheDocument();
  });

  it('renders real centipawn and mate values without inventing a score when empty', () => {
    const { rerender } = render(<EvalBar value={{ cp: 135, mate: null }} />);
    expect(screen.getByRole('meter')).toHaveAttribute('aria-label', expect.stringContaining('+1.35'));
    expect(screen.getByText('+1.35')).toBeInTheDocument();
    rerender(<EvalBar value={{ cp: null, mate: -3, winner: 'b' }} orientation="black" />);
    expect(screen.getByRole('meter')).toHaveAttribute('aria-label', expect.stringContaining('-M3'));
    expect(screen.getByText('-M3')).toBeInTheDocument();
    rerender(<EvalBar value={null} />);
    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.getByRole('meter')).toHaveAttribute('aria-label', 'No engine evaluation yet');
  });
});

describe('MoveClassIcon', () => {
  it('renders a distinct icon for every move classification', () => {
    const classes = Object.keys(MOVE_CLASS_META) as Array<keyof typeof MOVE_CLASS_META>;
    const { container } = render(
      <div>
        {classes.map((classification) => (
          <span key={classification} data-class={classification}>
            <MoveClassIcon classification={classification} />
          </span>
        ))}
      </div>,
    );
    for (const classification of classes) {
      expect(container.querySelector(`[data-class="${classification}"] svg`)).toBeTruthy();
    }
  });
});

describe('MoveList', () => {
  it('renders classifications, handles selection and shows unclassified moves honestly', () => {
    const onSelect = vi.fn();
    const byPly: Record<number, MoveAnalysis> = {
      1: analysisMove(1, 'e4', 'best'),
      2: analysisMove(2, 'e5', 'good'),
    };
    render(<MoveList sans={['e4', 'e5', 'Nf3', 'Nc6']} byPly={byPly} activePly={1} onSelectPly={onSelect} pendingNote />);
    expect(screen.getByRole('button', { name: /e4, Best, current position/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /e5, Good/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Nf3, not yet classified/ })).toBeInTheDocument();
    expect(screen.getByText(/Moves are unclassified while the review is running/)).toBeInTheDocument();
    expect(screen.getAllByText(MOVE_CLASS_META.best.short).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /Nc6, not yet classified/ }));
    expect(onSelect).toHaveBeenCalledWith(4);
  });

  it('shows an empty state when there are no moves', () => {
    render(<MoveList sans={[]} />);
    expect(screen.getByText(/No moves in this game yet/)).toBeInTheDocument();
  });
});

describe('Chessboard interactions', () => {
  it('selects a piece and plays a legal click-to-move move', () => {
    const onMove = vi.fn();
    const { container } = render(<Chessboard fen={START} onMove={onMove} />);
    const sq = (name: string) => container.querySelector(`[data-square="${name}"]`)!;
    expect(sq('e2')).toBeTruthy();

    fireEvent.pointerDown(sq('e2'), { button: 0, pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(sq('e2'), { button: 0, pointerId: 1, clientX: 10, clientY: 10 });
    expect(sq('e2')).toHaveAttribute('aria-selected', 'true');
    // Legal destination markers appear (e4, e3).
    expect(container.querySelectorAll('[data-square="e4"] span').length).toBeGreaterThan(0);

    fireEvent.pointerDown(sq('e4'), { button: 0, pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(sq('e4'), { button: 0, pointerId: 1, clientX: 10, clientY: 10 });
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onMove).toHaveBeenCalledWith({ from: 'e2', to: 'e4' });
  });

  it('rejects illegal moves and shows check/checkmate state', () => {
    const onMove = vi.fn();
    const { container, rerender, getByText } = render(<Chessboard fen={START} onMove={onMove} />);
    const sq = (name: string) => container.querySelector(`[data-square="${name}"]`)!;
    fireEvent.pointerDown(sq('e2'), { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerUp(sq('e2'), { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerDown(sq('e5'), { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerUp(sq('e5'), { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    expect(onMove).not.toHaveBeenCalled();

    const mateFen = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
    rerender(<Chessboard fen={mateFen} onMove={onMove} />);
    expect(getByText('Checkmate')).toBeInTheDocument();
    expect(container.querySelector('[data-square="e1"]')).toBeTruthy();
  });

  it('opens the promotion chooser when a pawn reaches the last rank', () => {
    const onMove = vi.fn();
    const promoFen = '4k3/P7/8/8/8/8/8/4K3 w - - 0 1';
    const { container } = render(<Chessboard fen={promoFen} onMove={onMove} />);
    const sq = (name: string) => container.querySelector(`[data-square="${name}"]`)!;
    fireEvent.pointerDown(sq('a7'), { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerUp(sq('a7'), { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerDown(sq('a8'), { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerUp(sq('a8'), { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    expect(onMove).not.toHaveBeenCalled();
    const promote = screen.getByRole('button', { name: 'Promote to Queen' });
    fireEvent.click(promote);
    expect(onMove).toHaveBeenCalledWith({ from: 'a7', to: 'a8', promotion: 'q' });
  });
});
