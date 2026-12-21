import { describe, expect, it } from 'vitest';
import { detectOpening, getOpeningDatabaseSize, matchOpeningByUci, openingLabel } from '@/features/openings/detect';
import { buildGameTree } from '@/lib/chess/game';
import { START_FEN } from '@/lib/chess/fen';

function uciLine(sans: string[]): string[] {
  return buildGameTree(START_FEN, sans).moves.map((move) => move.uci);
}

describe('local ECO opening explorer', () => {
  it('bundles a substantial opening book', () => {
    expect(getOpeningDatabaseSize()).toBeGreaterThan(3000);
  });

  it('identifies the Opera Game from its moves', () => {
    const sans = 'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#'.split(' ');
    const opening = detectOpening({ uciMoves: uciLine(sans), sanMoves: sans });
    expect(opening.source).toBe('local-db');
    expect(opening.eco).toBe('C41');
    expect(opening.name.toLowerCase()).toContain('philidor');
    expect(opening.moves.length).toBeGreaterThanOrEqual(5);
    expect(opening.moves.length).toBeLessThanOrEqual(sans.length);
    expect(openingLabel(opening)).toMatch(/^C41 · /);
  });

  it('matches the deepest named line in the Najdorf', () => {
    const sans = ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6', 'Be3', 'e5', 'Nb3', 'Be6'];
    const opening = detectOpening({ uciMoves: uciLine(sans), sanMoves: sans });
    expect(opening.source).toBe('local-db');
    expect(opening.eco).toBe('B90');
    expect(opening.name).toMatch(/Sicilian Defense/);
    expect(opening.name).toMatch(/Najdorf/);
  });

  it('returns the longest matching prefix and null for unknown sequences', () => {
    const najdorf = matchOpeningByUci(uciLine(['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6']));
    const openGame = matchOpeningByUci(uciLine(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5']));
    expect(najdorf?.eco).toBe('B90');
    expect(openGame?.name).toMatch(/Italian|Giuoco/i);
    expect(matchOpeningByUci([])).toBeNull();
    expect(matchOpeningByUci(['not-a-uci-move'])).toBeNull();
    expect(matchOpeningByUci(uciLine(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5']))?.eco).toBe('C50');
  });

  it('falls back to PGN headers, then to Unknown opening', () => {
    const fromHeader = detectOpening({
      uciMoves: [],
      sanMoves: ['a3'],
      headerEco: 'A00',
      headerOpening: 'Polish Opening: Anderssen Variation',
    });
    expect(fromHeader).toMatchObject({ eco: 'A00', name: 'Polish Opening: Anderssen Variation', variation: 'Anderssen Variation', source: 'headers' });

    const unknown = detectOpening({ uciMoves: [], sanMoves: [] });
    expect(unknown.name).toBe('Unknown opening');
    expect(unknown.source).toBe('none');
    expect(openingLabel(unknown)).toBe('Opening not identified');
  });
});
