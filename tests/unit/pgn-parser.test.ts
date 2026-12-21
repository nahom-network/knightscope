import { describe, expect, it } from 'vitest';
import { parsePgn, parsePgnChunkToRecord, splitPgnGames } from '@/features/pgn/parser';

const GAME_A = `[Event "Club Championship"]
[Site "London"]
[Date "2024.05.12"]
[Round "3"]
[White "Alice"]
[Black "Bob"]
[Result "1-0"]
[WhiteElo "1820"]
[BlackElo "1790"]
[ECO "C20"]
[Opening "King's Pawn Game"]
[TimeControl "600+5"]

1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6?? {a classic blunder} 4. Qxf7# 1-0`;

const GAME_B = `[Event "Rated Blitz"]
[White "Carol"]
[Black "Dave"]
[Result "1/2-1/2"]
[TimeControl "180"]

1. d4 d5 2. c4 e6 3. Nc3 Nf6 (3... Be7 4. cxd5 exd5) 4. Bg5 Be7 1/2-1/2`;

const GAME_BROKEN = `[Event "Broken"]
[White "Eve"]
[Black "Frank"]
[Result "*"]

1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 5. Ke9 *`;

describe('PGN splitting and parsing', () => {
  it('splits a multi-game PGN into individual chunks', () => {
    const chunks = splitPgnGames(`${GAME_A}\n\n${GAME_B}\n\n${GAME_BROKEN}`);
    expect(chunks).toHaveLength(3);
    expect(chunks[0]).toContain('Alice');
    expect(chunks[1]).toContain('Carol');
    expect(chunks[2]).toContain('Eve');
  });

  it('splits headerless games separated by blank lines', () => {
    const chunks = splitPgnGames('1. e4 e5 2. Nf3 Nc6 1-0\n\n1. d4 d5 2. c4 e6 1/2-1/2');
    expect(chunks).toHaveLength(2);
  });

  it('parses a valid game and preserves all standard headers', () => {
    const { record, warnings } = parsePgnChunkToRecord(GAME_A, { now: 1_700_000_000_000 });
    expect(warnings).toEqual([]);
    expect(record.source).toBe('pgn');
    expect(record.white).toBe('Alice');
    expect(record.black).toBe('Bob');
    expect(record.whiteElo).toBe(1820);
    expect(record.blackElo).toBe(1790);
    expect(record.result).toBe('1-0');
    expect(record.event).toBe('Club Championship');
    expect(record.site).toBe('London');
    expect(record.eco).toBe('C20');
    expect(record.opening).toBe("King's Pawn Game");
    expect(record.timeControl).toBe('600+5');
    expect(record.headers.Round).toBe('3');
    expect(record.moves).toEqual(['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#']);
    expect(record.pgn).toContain('{a classic blunder}');
    expect(record.playedAt).toBe(Date.UTC(2024, 4, 12));
  });

  it('keeps clock comments and raw variations in the stored PGN', () => {
    const pgn = `[Event "Blitz"]\n[White "A"]\n[Black "B"]\n[Result "*"]\n\n1. e4 {[%clk 0:03:00]} e5 2. Nf3 (2. Bc4 Nc6) Nc6 *`;
    const { record } = parsePgnChunkToRecord(pgn);
    expect(record.moves).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
    expect(record.pgn).toContain('{[%clk 0:03:00]}');
    expect(record.pgn).toContain('(2. Bc4 Nc6)');
    const loaded = parsePgn(pgn);
    expect(loaded.games).toHaveLength(1);
  });

  it('imports valid games from a mixed collection and reports broken ones', () => {
    const result = parsePgn(`${GAME_A}\n\n${GAME_BROKEN}\n\n${GAME_B}`);
    expect(result.chunks).toBe(3);
    expect(result.games).toHaveLength(2);
    expect(result.games.map((game) => game.id)).toEqual([expect.stringMatching(/^pgn-/), expect.stringMatching(/^pgn-/)]);
    const errors = result.issues.filter((issue) => issue.level === 'error');
    expect(errors).toHaveLength(1);
    expect(errors[0]!.chunk).toBe(2);
    expect(errors[0]!.message).toMatch(/illegal|unreadable move|ends unexpectedly/i);
  });

  it('rejects PGNs with no moves and invalid SetUp/FEN headers', () => {
    const empty = parsePgn('[Event "Empty"]\n[White "A"]\n[Black "B"]\n[Result "*"]\n\n*');
    expect(empty.games).toHaveLength(0);
    expect(empty.issues[0]!.message).toMatch(/no moves/i);

    const badFen = parsePgn('[SetUp "1"]\n[FEN "8/8/8/8/8/8/8/8 w - - 0 1"]\n\n1. e4 *');
    expect(badFen.games).toHaveLength(0);
    expect(badFen.issues[0]!.message).toMatch(/invalid starting position/i);

    const missingFen = parsePgn('[SetUp "1"]\n\n1. e4 *');
    expect(missingFen.games).toHaveLength(0);
    expect(missingFen.issues[0]!.message).toMatch(/no FEN tag/i);
  });

  it('accepts a PGN that starts from a custom FEN', () => {
    const pgn = `[Event "Endgame study"]
[SetUp "1"]
[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]
[Result "*"]

1. e4 Kd7 *`;
    const { record } = parsePgnChunkToRecord(pgn);
    expect(record.initialFen).toBe('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1');
    expect(record.moves).toEqual(['e4', 'Kd7']);
    expect(record.headers.SetUp).toBe('1');
  });

  it('handles incomplete PGNs without a result marker and warns about missing names', () => {
    const result = parsePgn('1. e4 e5 2. Nf3');
    expect(result.games).toHaveLength(1);
    expect(result.games[0]!.result).toBe('*');
    expect(result.games[0]!.moves).toEqual(['e4', 'e5', 'Nf3']);
    expect(result.issues.some((issue) => issue.level === 'warning' && /White player is missing/i.test(issue.message))).toBe(true);
  });

  it('warns about malformed and duplicate headers but still imports legal moves', () => {
    const pgn = `[Event "Bad header]
[White "Alice"]
[White "Alicia"]
[Black "Bob"]
[Result "not-a-result"]

1. e4 e5 *`;
    const { record, warnings } = parsePgnChunkToRecord(pgn);
    expect(warnings.some((warning) => /malformed/i.test(warning))).toBe(true);
    expect(warnings.some((warning) => /duplicate/i.test(warning))).toBe(true);
    expect(record.white).toBe('Alicia');
    expect(record.result).toBe('*');
    expect(warnings.some((warning) => /unrecognized result/i.test(warning))).toBe(true);
  });

  it('handles very long legal games without losing moves', () => {
    const record = parsePgnChunkToRecord(
      `[White "Long"]\n[Black "Game"]\n[Result "*"]\n\n1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 Nf6 4. Ng1 Ng8 5. Nf3 Nf6 6. Ng1 Ng8 7. Nf3 Nf6 8. Ng1 Ng8 9. Nf3 Nf6 10. Ng1 Ng8 *`,
    );
    expect(record.record.moves).toHaveLength(20);
    expect(record.record.result).toBe('*');
  });

  it('returns a clear issue for empty input', () => {
    const result = parsePgn('   \n  ');
    expect(result.games).toHaveLength(0);
    expect(result.issues[0]!.message).toMatch(/no PGN content/i);
  });
});
