import { describe, expect, it } from 'vitest';
import { defaultBoardOrientation } from '@/lib/chess/board';

describe('default board orientation', () => {
  it('puts the analyzed Chess.com player at the bottom', () => {
    expect(defaultBoardOrientation(null)).toBe('white');
    expect(defaultBoardOrientation({})).toBe('white');
    expect(defaultBoardOrientation({ chesscom: {} })).toBe('white');
    expect(defaultBoardOrientation({ chesscom: { playerColor: 'white' } })).toBe('white');
    expect(defaultBoardOrientation({ chesscom: { playerColor: 'black' } })).toBe('black');
  });
});
