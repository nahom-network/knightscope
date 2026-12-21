import type { GameRecord } from '@/lib/chess/types';
import {
  ANALYSES_STORE,
  dbClearAll,
  dbDelete,
  dbDeleteGameWithAnalysis,
  dbGet,
  dbGetAll,
  dbPut,
  GAMES_STORE,
  isPersistenceAvailable,
  type StoredAnalysis,
  type StoredGame,
  type StoredReview,
} from './db';

function requirePersistence(): void {
  if (!isPersistenceAvailable()) throw new Error('Local storage is not available in this browser.');
}

export async function listGames(): Promise<StoredGame[]> {
  requirePersistence();
  const games = await dbGetAll<StoredGame>(GAMES_STORE);
  return games.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getGame(id: string): Promise<StoredGame | undefined> {
  requirePersistence();
  return dbGet<StoredGame>(GAMES_STORE, id);
}

/** Insert or update a game, preserving its original creation time and local counters. */
export async function saveGame(game: GameRecord, options: { touch?: boolean } = {}): Promise<StoredGame> {
  requirePersistence();
  const existing = await dbGet<StoredGame>(GAMES_STORE, game.id);
  const now = Date.now();
  const merged: StoredGame = {
    ...game,
    createdAt: existing?.createdAt ?? game.createdAt ?? now,
    updatedAt: options.touch === false ? (existing?.updatedAt ?? game.updatedAt ?? now) : now,
    openCount: existing?.openCount,
  };
  await dbPut(GAMES_STORE, merged);
  return merged;
}

export async function saveGames(games: GameRecord[]): Promise<StoredGame[]> {
  requirePersistence();
  const saved: StoredGame[] = [];
  for (const game of games) {
    saved.push(await saveGame(game, { touch: false }));
  }
  return saved;
}

export async function deleteGame(id: string): Promise<void> {
  requirePersistence();
  await dbDeleteGameWithAnalysis(id);
}

export async function getAnalysis(gameId: string): Promise<StoredAnalysis | undefined> {
  requirePersistence();
  return dbGet<StoredAnalysis>(ANALYSES_STORE, gameId);
}

export async function saveAnalysis(analysis: StoredAnalysis): Promise<StoredAnalysis> {
  requirePersistence();
  const existing = await dbGet<StoredAnalysis>(ANALYSES_STORE, analysis.gameId);
  const now = Date.now();
  const record: StoredAnalysis = {
    ...analysis,
    updatedAt: now,
    ...(existing?.reviewedAt || analysis.status === 'complete'
      ? { reviewedAt: existing?.reviewedAt ?? analysis.completedAt ?? now }
      : {}),
    ...(existing?.lastViewedAt ? { lastViewedAt: existing.lastViewedAt } : {}),
  };
  await dbPut(ANALYSES_STORE, record);
  return record;
}

export async function listAnalyses(): Promise<StoredAnalysis[]> {
  requirePersistence();
  const analyses = await dbGetAll<StoredAnalysis>(ANALYSES_STORE);
  return analyses.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
}

export async function deleteAnalysis(gameId: string): Promise<void> {
  requirePersistence();
  await dbDelete(ANALYSES_STORE, gameId);
}

function toStoredReview(analysis: StoredAnalysis): StoredReview {
  return {
    gameId: analysis.gameId,
    reviewedAt: analysis.reviewedAt ?? analysis.completedAt ?? analysis.updatedAt,
    ...(analysis.lastViewedAt ? { lastViewedAt: analysis.lastViewedAt } : {}),
  };
}

export async function getReview(gameId: string): Promise<StoredReview | undefined> {
  requirePersistence();
  const analysis = await dbGet<StoredAnalysis>(ANALYSES_STORE, gameId);
  return analysis && (analysis.status === 'complete' || analysis.reviewedAt) ? toStoredReview(analysis) : undefined;
}

/** Completed reviews are persisted in the existing IndexedDB analyses store. */
export async function listReviews(): Promise<StoredReview[]> {
  requirePersistence();
  const analyses = await dbGetAll<StoredAnalysis>(ANALYSES_STORE);
  return analyses
    .filter((analysis) => analysis.status === 'complete' || Boolean(analysis.reviewedAt))
    .map(toStoredReview)
    .sort((a, b) => (b.lastViewedAt ?? b.reviewedAt) - (a.lastViewedAt ?? a.reviewedAt));
}

/** Mark a completed review in IndexedDB without losing an earlier timestamp. */
export async function markGameReviewed(gameId: string, reviewedAt = Date.now()): Promise<StoredReview> {
  requirePersistence();
  const existing = await dbGet<StoredAnalysis>(ANALYSES_STORE, gameId);
  if (!existing) return { gameId, reviewedAt };
  const next: StoredAnalysis = { ...existing, reviewedAt: existing.reviewedAt ?? reviewedAt };
  await dbPut(ANALYSES_STORE, next);
  return toStoredReview(next);
}

/** Record that the user opened the full review, so the library can show it as seen. */
export async function markReviewViewed(gameId: string, viewedAt = Date.now()): Promise<StoredReview> {
  requirePersistence();
  const existing = await dbGet<StoredAnalysis>(ANALYSES_STORE, gameId);
  if (!existing) return { gameId, reviewedAt: viewedAt, lastViewedAt: viewedAt };
  const next: StoredAnalysis = {
    ...existing,
    reviewedAt: existing.reviewedAt ?? existing.completedAt ?? viewedAt,
    lastViewedAt: viewedAt,
  };
  await dbPut(ANALYSES_STORE, next);
  return toStoredReview(next);
}

export async function clearAllLocalData(): Promise<void> {
  requirePersistence();
  await dbClearAll();
}

export async function countLocalData(): Promise<{ games: number; analyses: number }> {
  if (!isPersistenceAvailable()) return { games: 0, analyses: 0 };
  const [games, analyses] = await Promise.all([dbGetAll<StoredGame>(GAMES_STORE), dbGetAll<StoredAnalysis>(ANALYSES_STORE)]);
  return { games: games.length, analyses: analyses.length };
}

export type { StoredAnalysis, StoredGame, StoredReview };
