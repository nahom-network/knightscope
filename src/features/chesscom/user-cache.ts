import type { ChesscomArchiveRef, ChesscomGame, ChesscomPlayer } from '@/lib/chess/chesscom-meta';

const STORAGE_KEY = 'knightscope:chesscom-user-cache:v1';

export interface ChesscomUserCache {
  username: string;
  player: ChesscomPlayer | null;
  archives: ChesscomArchiveRef[];
  games: Record<string, ChesscomGame[]>;
  updatedAt: number;
}

let memoryCache: ChesscomUserCache | null = null;

export function chesscomCacheUsername(username: string): string {
  return username.trim().replace(/^@/, '').toLowerCase();
}

export function chesscomGamesCacheKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isValidCache(value: unknown): value is ChesscomUserCache {
  if (!isRecord(value)) return false;
  if (typeof value.username !== 'string' || !value.username) return false;
  if (!Array.isArray(value.archives)) return false;
  if (!isRecord(value.games)) return false;
  return true;
}

function readCache(): ChesscomUserCache | null {
  if (typeof window !== 'undefined') {
    let raw: string | null;
    try {
      raw = window.sessionStorage.getItem(STORAGE_KEY);
    } catch {
      // Session storage is blocked; fall back to the in-memory copy for this page.
      return memoryCache;
    }
    if (!raw) {
      memoryCache = null;
      return null;
    }
    try {
      const parsed: unknown = JSON.parse(raw);
      if (isValidCache(parsed)) {
        memoryCache = parsed;
        return parsed;
      }
    } catch {
      // Ignore corrupted storage below.
    }
    memoryCache = null;
    return null;
  }
  return memoryCache;
}

function writeCache(cache: ChesscomUserCache): void {
  memoryCache = cache;
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
  } catch {
    // Session storage may be blocked; the in-memory cache still works for this page.
  }
}

/**
 * Return the cached search only when it belongs to this username.
 * Searching another username replaces the previous user's cache.
 */
export function getCachedChesscomUser(username: string): ChesscomUserCache | null {
  const key = chesscomCacheUsername(username);
  const cache = readCache();
  if (!cache || cache.username !== key) return null;
  return cache;
}

export function ensureChesscomUserCache(username: string): ChesscomUserCache {
  const key = chesscomCacheUsername(username);
  const existing = getCachedChesscomUser(key);
  if (existing) return existing;
  const fresh: ChesscomUserCache = {
    username: key,
    player: null,
    archives: [],
    games: {},
    updatedAt: Date.now(),
  };
  writeCache(fresh);
  return fresh;
}

export function cacheChesscomLookup(username: string, player: ChesscomPlayer, archives: ChesscomArchiveRef[]): ChesscomUserCache {
  const cache = ensureChesscomUserCache(username);
  cache.player = player;
  cache.archives = archives;
  cache.updatedAt = Date.now();
  writeCache(cache);
  return cache;
}

export function getCachedChesscomGames(username: string, year: number, month: number): ChesscomGame[] | null {
  const cache = getCachedChesscomUser(username);
  if (!cache) return null;
  const games = cache.games[chesscomGamesCacheKey(year, month)];
  return Array.isArray(games) ? games : null;
}

export function cacheChesscomGames(username: string, year: number, month: number, games: ChesscomGame[]): void {
  const cache = ensureChesscomUserCache(username);
  cache.games[chesscomGamesCacheKey(year, month)] = games;
  cache.updatedAt = Date.now();
  writeCache(cache);
}

export function clearChesscomUserCache(): void {
  memoryCache = null;
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage access failures.
  }
}
