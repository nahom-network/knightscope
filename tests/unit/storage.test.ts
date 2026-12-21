import { beforeEach, describe, expect, it } from 'vitest';
import type { StoredAnalysis } from '@/lib/storage/repository';
import type { GameRecord } from '@/lib/chess/types';
import { START_FEN } from '@/lib/chess/fen';
import {
  clearAllLocalData,
  countLocalData,
  deleteAnalysis,
  deleteGame,
  getAnalysis,
  getGame,
  getReview,
  listAnalyses,
  listGames,
  listReviews,
  markReviewViewed,
  saveAnalysis,
  saveGame,
  saveGames,
} from '@/lib/storage/repository';

function makeGame(id: string, overrides: Partial<GameRecord> = {}): GameRecord {
  const now = 1_700_000_000_000;
  return {
    id,
    source: 'pgn',
    headers: { Event: 'Test', White: 'Alice', Black: 'Bob', Result: '1-0' },
    pgn: '[Event "Test"]\n\n1. e4 e5 1-0',
    initialFen: START_FEN,
    moves: ['e4', 'e5'],
    result: '1-0',
    white: 'Alice',
    black: 'Bob',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeAnalysis(gameId: string, overrides: Partial<StoredAnalysis> = {}): StoredAnalysis {
  return {
    updatedAt: 1_700_000_000_000,
    gameId,
    version: 1,
    config: {
      preset: 'normal',
      depth: 15,
      movetimeMs: 1600,
      multipv: 3,
      threads: 2,
      skill: 20,
      allowMultithread: true,
      quickDepth: 9,
      quickMovetimeMs: 180,
      deepDepth: 14,
      deepMovetimeMs: 700,
      deepMoves: 6,
    },
    engine: null,
    status: 'complete',
    createdAt: 1_700_000_000_000,
    completedAt: 1_700_000_005_000,
    durationMs: 5000,
    positions: {},
    moves: [],
    stats: {
      white: { color: 'w', moves: 1, accuracy: 95, averageCentipawnLoss: 12, counts: {} as never, missedWins: 0, missedOpportunities: 0, missedDraws: 0, brilliantSacrifices: 0 },
      black: { color: 'b', moves: 1, accuracy: 90, averageCentipawnLoss: 20, counts: {} as never, missedWins: 0, missedOpportunities: 0, missedDraws: 0, brilliantSacrifices: 0 },
    },
    opening: { eco: 'C20', name: "King's Pawn Game", moves: ['e4', 'e5'], source: 'local-db' },
    criticalMoments: [],
    progress: { stage: 'complete', current: 2, total: 2, percent: 100, label: 'Analysis complete' },
    analysisMethod: { accuracy: 'test', classification: 'test' },
    ...overrides,
  };
}

describe('IndexedDB persistence', () => {
  beforeEach(async () => {
    await clearAllLocalData();
  });

  it('saves, lists and retrieves games sorted by update time', async () => {
    const first = await saveGame(makeGame('g1'), { touch: false });
    const second = await saveGame(makeGame('g2', { updatedAt: (first.updatedAt ?? 0) + 1000 }), { touch: false });
    expect((await getGame('g1'))?.white).toBe('Alice');
    const games = await listGames();
    expect(games.map((game) => game.id)).toEqual(['g2', 'g1']);
    expect(second.id).toBe('g2');
  });

  it('preserves createdAt and updatedAt when saving over an existing game', async () => {
    const original = makeGame('g1', { createdAt: 1000, updatedAt: 1000 });
    const first = await saveGame(original);
    expect(first.createdAt).toBe(1000);
    const updated = await saveGame({ ...original, white: 'Alicia', createdAt: 9999 }, { touch: false });
    expect(updated.white).toBe('Alicia');
    expect(updated.createdAt).toBe(1000);
    expect(updated.updatedAt).toBe(first.updatedAt);
    const touched = await saveGame({ ...original, black: 'Robert' });
    expect(touched.createdAt).toBe(1000);
    expect(touched.updatedAt).toBeGreaterThanOrEqual(first.updatedAt);
  });

  it('saves many games and persists completed analyses separately', async () => {
    await saveGames([makeGame('a'), makeGame('b'), makeGame('c')]);
    const analysis = await saveAnalysis(makeAnalysis('a'));
    expect(analysis.gameId).toBe('a');
    expect(typeof analysis.updatedAt).toBe('number');
    const loaded = await getAnalysis('a');
    expect(loaded?.status).toBe('complete');
    expect(loaded?.config.quickDepth).toBe(9);
    expect((await listAnalyses()).map((item) => item.gameId)).toEqual(['a']);
    expect(await countLocalData()).toEqual({ games: 3, analyses: 1 });
  });

  it('deleting a game also removes its analysis; deleting only an analysis keeps the game', async () => {
    await saveGame(makeGame('a'));
    await saveGame(makeGame('b'));
    await saveAnalysis(makeAnalysis('a'));
    await saveAnalysis(makeAnalysis('b'));

    await deleteAnalysis('a');
    expect(await getAnalysis('a')).toBeUndefined();
    expect(await getGame('a')).toBeTruthy();

    await deleteGame('b');
    expect(await getGame('b')).toBeUndefined();
    expect(await getAnalysis('b')).toBeUndefined();
    expect(await listGames()).toHaveLength(1);
  });

  it('clears all local game and analysis data', async () => {
    await saveGame(makeGame('a'));
    await saveAnalysis(makeAnalysis('a'));
    await clearAllLocalData();
    expect(await countLocalData()).toEqual({ games: 0, analyses: 0 });
  });

  it('persists reviewed-game tracking and last-opened timestamps in IndexedDB', async () => {
    await saveGame(makeGame('a'));
    await saveGame(makeGame('b'));
    const completed = await saveAnalysis(makeAnalysis('a', { completedAt: 1_700_000_005_000 }));
    expect(completed.reviewedAt).toBe(1_700_000_005_000);
    await saveAnalysis(makeAnalysis('b', { completedAt: 1_700_000_006_000 }));

    const viewed = await markReviewViewed('a', 1_700_000_010_000);
    expect(viewed.reviewedAt).toBe(1_700_000_005_000);
    expect(viewed.lastViewedAt).toBe(1_700_000_010_000);
    expect((await getReview('a'))?.lastViewedAt).toBe(1_700_000_010_000);
    expect((await listReviews()).map((review) => review.gameId)).toEqual(['a', 'b']);

    // Re-saving the analysis preserves the review metadata.
    const updated = await saveAnalysis(makeAnalysis('a', { completedAt: 1_700_000_005_000 }));
    expect(updated.reviewedAt).toBe(1_700_000_005_000);
    expect(updated.lastViewedAt).toBe(1_700_000_010_000);

    await deleteAnalysis('a');
    expect(await getReview('a')).toBeUndefined();
    expect((await listReviews()).map((review) => review.gameId)).toEqual(['b']);

    await deleteGame('b');
    expect(await listReviews()).toHaveLength(0);
  });
});
