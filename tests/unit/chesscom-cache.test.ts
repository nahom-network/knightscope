import { beforeEach, describe, expect, it } from 'vitest';
import {
  cacheChesscomGames,
  cacheChesscomLookup,
  chesscomCacheUsername,
  clearChesscomUserCache,
  ensureChesscomUserCache,
  getCachedChesscomGames,
  getCachedChesscomUser,
} from '@/features/chesscom/user-cache';
import type { ChesscomArchiveRef, ChesscomGame, ChesscomPlayer } from '@/lib/chess/chesscom-meta';

const PLAYER: ChesscomPlayer = {
  username: 'Hikaru',
  playerId: 1,
  name: 'Hikaru Nakamura',
  profileUrl: 'https://www.chess.com/member/hikaru',
};

const ARCHIVES: ChesscomArchiveRef[] = [
  { year: 2025, month: 12, label: 'December 2025', url: 'https://api.chess.com/pub/player/hikaru/games/2025/12' },
  { year: 2025, month: 11, label: 'November 2025', url: 'https://api.chess.com/pub/player/hikaru/games/2025/11' },
];

const GAME: ChesscomGame = {
  url: 'https://www.chess.com/game/live/1',
  pgn: '[Event "Test"]\n\n1. e4 e5 1-0',
  uuid: 'game-1',
  white: { username: 'Hikaru', result: 'win' },
  black: { username: 'Opponent', result: 'resigned' },
};

describe('Chess.com user cache', () => {
  beforeEach(() => {
    clearChesscomUserCache();
    window.sessionStorage.clear();
  });

  it('normalizes usernames and keeps the searched player games cached', () => {
    expect(chesscomCacheUsername(' @Hikaru ')).toBe('hikaru');
    cacheChesscomLookup('Hikaru', PLAYER, ARCHIVES);
    cacheChesscomGames('Hikaru', 2025, 12, [GAME]);

    expect(getCachedChesscomUser('hikaru')?.player?.username).toBe('Hikaru');
    expect(getCachedChesscomUser('OTHER')).toBeNull();
    expect(getCachedChesscomGames('hikaru', 2025, 12)).toEqual([GAME]);
    expect(getCachedChesscomGames('hikaru', 2025, 11)).toBeNull();

    // Re-searching the same username keeps the cached games.
    ensureChesscomUserCache('HIKARU');
    expect(getCachedChesscomGames('hikaru', 2025, 12)).toEqual([GAME]);
  });

  it('discards the previous player cache once another user is searched', () => {
    cacheChesscomLookup('Hikaru', PLAYER, ARCHIVES);
    cacheChesscomGames('Hikaru', 2025, 12, [GAME]);

    ensureChesscomUserCache('Magnus');
    expect(getCachedChesscomUser('hikaru')).toBeNull();
    expect(getCachedChesscomGames('hikaru', 2025, 12)).toBeNull();
    expect(getCachedChesscomUser('magnus')?.username).toBe('magnus');

    cacheChesscomLookup('Magnus', { ...PLAYER, username: 'Magnus' }, ARCHIVES);
    cacheChesscomGames('Magnus', 2025, 12, [{ ...GAME, uuid: 'game-2' }]);
    expect(getCachedChesscomGames('magnus', 2025, 12)?.[0]?.uuid).toBe('game-2');
  });

  it('survives a remount through sessionStorage and ignores corrupted entries', () => {
    cacheChesscomLookup('Hikaru', PLAYER, ARCHIVES);
    cacheChesscomGames('Hikaru', 2025, 12, [GAME]);
    const stored = window.sessionStorage.getItem('knightscope:chesscom-user-cache:v1');
    expect(stored).toContain('game-1');

    window.sessionStorage.setItem('knightscope:chesscom-user-cache:v1', '{broken json');
    expect(getCachedChesscomUser('hikaru')).toBeNull();

    window.sessionStorage.setItem('knightscope:chesscom-user-cache:v1', JSON.stringify({ username: '', archives: [], games: {} }));
    expect(getCachedChesscomUser('hikaru')).toBeNull();

    clearChesscomUserCache();
    expect(window.sessionStorage.getItem('knightscope:chesscom-user-cache:v1')).toBeNull();
  });
});
