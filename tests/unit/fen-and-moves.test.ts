import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { validateFenStrict, START_FEN, applySanMoves, materialValue } from '@/lib/chess/fen';
import { buildGameTree, exportGamePgn, makeGameId, recordFromChesscomGame } from '@/lib/chess/game';
import { gameStatusFromFen, isLightSquare, parseFenBoard, boardToPlacement, legalMovesFrom, squareToDisplay, displayToSquare } from '@/lib/chess/board';
import { applyUciMove, moveToUci, pvToSan, uciToSan } from '@/lib/chess/moves';
import type { ChesscomGame } from '@/lib/chess/chesscom-meta';

describe('strict FEN validation', () => {
  it('accepts the starting position and 4-field FENs', () => {
    expect(validateFenStrict(START_FEN)).toEqual({ valid: true, fen: START_FEN });
    const four = validateFenStrict('4k3/8/8/8/8/8/8/4K3 w - -');
    expect(four.valid).toBe(true);
    expect(four.fen).toBe('4k3/8/8/8/8/8/8/4K3 w - - 0 1');
  });

  it('rejects syntax errors, missing kings and empty input', () => {
    expect(validateFenStrict('').valid).toBe(false);
    expect(validateFenStrict('not a fen').valid).toBe(false);
    expect(validateFenStrict('8/8/8/8/8/8/8/8 w - - 0 1').valid).toBe(false);
    expect(validateFenStrict('4k3/8/8/8/8/8/8/4K3 x - - 0 1').valid).toBe(false);
  });

  it('rejects a side-not-to-move king left in check', () => {
    // Black to move, but White's king on e1 is attacked by the rook on e7.
    const result = validateFenStrict('4k3/4r3/8/8/8/8/8/4K3 b - - 0 1');
    expect(result.valid).toBe(false);
    expect(result.error).toMatch(/White is in check/i);
    // The same board with White to move is legal (White is in check and must respond).
    expect(validateFenStrict('4k3/4r3/8/8/8/8/8/4K3 w - - 0 1').valid).toBe(true);
  });

  it('rejects impossible castling rights, back-rank pawns and adjacent kings', () => {
    const badCastle = validateFenStrict('4k3/8/8/8/8/8/8/4K3 w K - 0 1');
    expect(badCastle.valid).toBe(false);
    expect(badCastle.error).toMatch(/castling/i);

    const pawnOnRank8 = validateFenStrict('4k2P/8/8/8/8/8/8/4K3 w - - 0 1');
    expect(pawnOnRank8.valid).toBe(false);
    expect(pawnOnRank8.error).toMatch(/pawn/i);

    const adjacent = validateFenStrict('8/8/8/8/8/8/4k3/4K3 w - - 0 1');
    expect(adjacent.valid).toBe(false);
    expect(adjacent.error).toMatch(/adjacent/i);
  });

  it('rejects broken counters', () => {
    expect(validateFenStrict('4k3/8/8/8/8/8/8/4K3 w - - x 1').valid).toBe(false);
    expect(validateFenStrict('4k3/8/8/8/8/8/8/4K3 w - - 0 0').valid).toBe(false);
  });
});

describe('chess rules and move helpers', () => {
  it('builds every move with before/after FENs and UCI', () => {
    const tree = buildGameTree(START_FEN, ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']);
    expect(tree.moves).toHaveLength(6);
    expect(tree.fens).toHaveLength(7);
    expect(tree.moves[0]).toMatchObject({ san: 'e4', uci: 'e2e4', color: 'w', piece: 'p' });
    expect(tree.moves[4]).toMatchObject({ san: 'Bb5', color: 'w' });
    expect(tree.moves[4]!.uciPath).toEqual(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5']);
    expect(tree.fens[tree.fens.length - 1]).toContain(' w KQkq ');
  });

  it('supports castling, en passant, promotion and checkmate through chess.js', () => {
    const castleFen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
    const moves = legalMovesFrom(castleFen, 'e1');
    expect(moves.some((move) => move.san === 'O-O')).toBe(true);
    expect(moves.some((move) => move.san === 'O-O-O')).toBe(true);
    expect(applyUciMove(castleFen, 'e1g1')).toContain('RK');

    const epFen = '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2';
    expect(legalMovesFrom(epFen, 'e5').some((move) => move.san === 'exd6')).toBe(true);
    const afterEp = applyUciMove(epFen, 'e5d6');
    expect(afterEp).toBeTruthy();
    expect(parseFenBoard(afterEp!)[3]?.[3]).toBeNull();

    const promoFen = '4k3/P7/8/8/8/8/8/4K3 w - - 0 1';
    const promo = legalMovesFrom(promoFen, 'a7');
    expect(promo.filter((move) => move.promotion).length).toBe(4);
    expect(afterPromoQueen()).toContain('Q');
    function afterPromoQueen() {
      const chess = new Chess(promoFen);
      chess.move({ from: 'a7', to: 'a8', promotion: 'q' });
      return chess.fen();
    }

    const mateFen = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
    const status = gameStatusFromFen(mateFen);
    expect(status.isCheckmate).toBe(true);
    expect(status.inCheck).toBe(true);
    expect(status.checkSquare).toBe('e1');
    expect(legalMovesFrom(mateFen, 'e1')).toHaveLength(0);

    const stalemate = gameStatusFromFen('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
    expect(stalemate.isStalemate).toBe(true);
    expect(stalemate.isGameOver).toBe(true);
  });

  it('navigates and converts UCI/PV notation safely', () => {
    expect(uciToSan(START_FEN, 'g1f3')).toBe('Nf3');
    expect(uciToSan(START_FEN, 'e2e5')).toBeNull();
    expect(uciToSan(START_FEN, 'bad')).toBeNull();
    expect(pvToSan(START_FEN, ['e2e4', 'e7e5', 'g1f3', 'bogus', 'a2a4'])).toEqual(['e4', 'e5', 'Nf3']);
    expect(applyUciMove(START_FEN, 'e2e5')).toBeNull();
    const chess = new Chess();
    const move = chess.move('e4');
    expect(moveToUci(move)).toBe('e2e4');
    expect(applySanMoves(START_FEN, ['e4', 'e5'])).toContain('4P3');
    expect(materialValue(START_FEN)).toEqual({ w: 39, b: 39 });
    expect(materialValue('invalid')).toEqual({ w: 0, b: 0 });
  });

  it('renders board geometry and round-trips placements', () => {
    expect(isLightSquare('a1')).toBe(false);
    expect(isLightSquare('h1')).toBe(true);
    expect(isLightSquare('a8')).toBe(true);
    expect(squareToDisplay('a8', 'white')).toEqual({ row: 0, col: 0 });
    expect(squareToDisplay('a8', 'black')).toEqual({ row: 7, col: 7 });
    expect(displayToSquare(0, 0, 'black')).toBe('h1');
    expect(displayToSquare(7, 7, 'black')).toBe('a8');
    expect(boardToPlacement(parseFenBoard(START_FEN))).toBe(START_FEN.split(' ')[0]);
  });
});

describe('game records, PGN export and Chess.com conversion', () => {
  it('exports a clean PGN that parses back to the same moves', () => {
    const tree = buildGameTree(START_FEN, ['e4', 'c5', 'Nf3', 'd6', 'd4']);
    const now = 1_700_000_000_000;
    const game = {
      id: 'test-game',
      source: 'pgn' as const,
      headers: { Event: 'Test Open', White: 'Alice', Black: 'Bob', Result: '*' },
      pgn: '',
      initialFen: START_FEN,
      moves: tree.moves.map((move) => move.san),
      result: '*' as const,
      white: 'Alice',
      black: 'Bob',
      whiteElo: 1800,
      blackElo: 1750,
      createdAt: now,
      updatedAt: now,
    };
    const pgn = exportGamePgn(game);
    const loaded = new Chess();
    loaded.loadPgn(pgn);
    expect(loaded.history()).toEqual(['e4', 'c5', 'Nf3', 'd6', 'd4']);
    expect(pgn).toContain('[WhiteElo "1800"]');
    expect(makeGameId('pgn', 'abc')).toBe(makeGameId('pgn', 'abc'));
    expect(makeGameId('pgn', 'abc')).not.toBe(makeGameId('pgn', 'abd'));
  });

  it('converts a raw Chess.com game using the PGN as the source of truth', () => {
    const pgn = `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2026.11.30"]
[Round "-"]
[White "theloyalwolf"]
[Black "Hikaru"]
[Result "0-1"]
[ECO "A41"]
[ECOUrl "https://www.chess.com/openings/Modern-Defense"]
[WhiteElo "3113"]
[BlackElo "3440"]
[TimeControl "180"]
[Link "https://www.chess.com/game/live/123"]

1. c4 {[%clk 0:03:00]} 1... g6 {[%clk 0:03:00]} 2. Nf3 Bg7 0-1`;
    const raw: ChesscomGame = {
      url: 'https://www.chess.com/game/live/123',
      uuid: 'uuid-1',
      pgn,
      time_control: '180',
      time_class: 'blitz',
      rated: true,
      eco: 'https://www.chess.com/openings/Modern-Defense',
      fen: '8/8/8/8/8/8/8/8 w - - 0 1',
      end_time: 1_795_000_000,
      white: { username: 'theloyalwolf', rating: 3113, result: 'resigned' },
      black: { username: 'Hikaru', rating: 3440, result: 'win' },
    };
    const record = recordFromChesscomGame(raw, 'Hikaru');
    expect(record).not.toBeNull();
    expect(record!.id).toMatch(/^chesscom-/);
    expect(record!.initialFen).toBe(START_FEN);
    expect(record!.moves).toEqual(['c4', 'g6', 'Nf3', 'Bg7']);
    expect(record!.result).toBe('0-1');
    expect(record!.eco).toBe('A41');
    expect(record!.white).toBe('theloyalwolf');
    expect(record!.black).toBe('Hikaru');
    expect(record!.chesscom?.playerColor).toBe('black');
    expect(record!.pgn).toContain('[%clk 0:03:00]');
    expect(record!.sourceUrl).toBe('https://www.chess.com/game/live/123');
  });
});
