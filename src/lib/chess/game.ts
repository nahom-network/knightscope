import { Chess } from 'chess.js';
import { hashString } from '@/lib/hash';
import { formatDate, formatTimeControl, titleCase } from '@/lib/utils';
import { moveToUci } from './moves';
import { START_FEN } from './fen';
import type { GameDisplayInfo, GameRecord, GameResult, GameSource, GameTree, MoveContext } from './types';
import type { ChesscomGame } from './chesscom-meta';

export function normalizeResult(value: string | undefined | null): GameResult {
  if (!value) return '*';
  const clean = value.trim();
  if (clean === '1-0' || clean === '0-1' || clean === '1/2-1/2' || clean === '1/2' || clean === '½-½') {
    return clean === '1-0' || clean === '0-1' ? clean : '1/2-1/2';
  }
  return '*';
}

export function gameStatusLabel(isCheckmate: boolean, isStalemate: boolean, isDraw: boolean): string {
  if (isCheckmate) return 'Checkmate';
  if (isStalemate) return 'Stalemate';
  if (isDraw) return 'Draw';
  return 'Game over';
}

export function resultLabel(result: GameResult): string {
  switch (result) {
    case '1-0':
      return 'White wins';
    case '0-1':
      return 'Black wins';
    case '1/2-1/2':
      return 'Draw';
    default:
      return 'Unfinished';
  }
}

export function parseRating(value: string | number | undefined | null): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return Math.round(value);
  if (typeof value === 'string') {
    const parsed = Number(value.trim());
    if (Number.isFinite(parsed) && parsed > 0) return Math.round(parsed);
  }
  return undefined;
}

/** Rebuild every move with its before/after FEN using chess.js as the single rules authority. */
export function buildGameTree(initialFen: string, sans: string[]): GameTree {
  let chess: Chess;
  try {
    chess = new Chess(initialFen || undefined);
  } catch {
    chess = new Chess();
  }
  const fens: string[] = [chess.fen()];
  const moves: MoveContext[] = [];
  const uciPath: string[] = [];

  for (const san of sans) {
    const fenBefore = chess.fen();
    let move;
    try {
      move = chess.move(san);
    } catch {
      break;
    }
    if (!move) break;
    const fenAfter = chess.fen();
    const uci = moveToUci(move);
    uciPath.push(uci);
    moves.push({
      san: move.san,
      uci,
      from: move.from,
      to: move.to,
      ...(move.promotion ? { promotion: move.promotion } : {}),
      fenBefore,
      fenAfter,
      color: move.color,
      piece: move.piece,
      ...(move.captured ? { captured: move.captured } : {}),
      uciPath: [...uciPath],
    });
    fens.push(fenAfter);
  }

  return { initialFen: fens[0] ?? START_FEN, moves, fens };
}

export function treeFromRecord(game: Pick<GameRecord, 'initialFen' | 'moves'>): GameTree {
  return buildGameTree(game.initialFen, game.moves);
}

export function pgnHeadersFromRecord(game: GameRecord): Record<string, string> {
  return {
    ...game.headers,
    White: game.white,
    Black: game.black,
    Result: game.result,
    ...(game.whiteElo ? { WhiteElo: String(game.whiteElo) } : {}),
    ...(game.blackElo ? { BlackElo: String(game.blackElo) } : {}),
    ...(game.timeControl ? { TimeControl: game.timeControl } : {}),
    ...(game.eco ? { ECO: game.eco } : {}),
    ...(game.opening ? { Opening: game.opening } : {}),
    ...(game.initialFen !== START_FEN ? { SetUp: '1', FEN: game.initialFen } : {}),
  };
}

/** Build a clean PGN from moves via chess.js. Used for FEN positions and rebuilt games. */
export function buildPgnFromMoves(
  initialFen: string,
  sans: string[],
  headers: Record<string, string> = {},
): string {
  try {
    const chess = new Chess(initialFen || undefined);
    const defaults: Record<string, string> = {
      Event: '?',
      Site: '?',
      Date: '????.??.??',
      Round: '?',
      White: '?',
      Black: '?',
      Result: '*',
    };
    const allHeaders = { ...defaults, ...headers };
    if (initialFen && initialFen !== START_FEN) {
      allHeaders.SetUp = '1';
      allHeaders.FEN = initialFen;
    }
    for (const [key, value] of Object.entries(allHeaders)) {
      chess.setHeader(key, String(value));
    }
    for (const san of sans) {
      try {
        const move = chess.move(san);
        if (!move) break;
      } catch {
        break;
      }
    }
    return chess.pgn({ maxWidth: 92, newline: '\n' });
  } catch {
    return '';
  }
}

export function exportGamePgn(game: GameRecord): string {
  const headers = pgnHeadersFromRecord(game);
  const raw = game.pgn?.trim() ?? '';
  if (raw) {
    // Imported games keep their original PGN (including comments and variations).
    // Only headerless movetext needs a generated header block in front.
    if (/^\s*\[[A-Za-z]/.test(raw)) return raw;
    return `${formatHeaderBlock(headers)}\n\n${raw}`;
  }
  return buildPgnFromMoves(game.initialFen, game.moves, headers);
}

function formatHeaderBlock(headers: Record<string, string>): string {
  return Object.entries(headers)
    .map(([key, value]) => `[${key} "${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`)
    .join('\n');
}

export function gameDateLabel(game: GameRecord): string {
  if (game.playedAt) return formatDate(game.playedAt, { year: 'numeric', month: 'short', day: 'numeric' });
  const raw = game.date ?? game.headers.Date;
  if (!raw || raw.startsWith('????')) return 'Date unknown';
  const match = /^(\d{4})\.(\d{2})\.(\d{2})$/.exec(raw);
  if (match) {
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return formatDate(date, { year: 'numeric', month: 'short', day: 'numeric' });
  }
  const parsed = Date.parse(raw);
  return Number.isNaN(parsed) ? raw : formatDate(parsed, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function gameDisplayInfo(game: GameRecord): GameDisplayInfo {
  const isPosition = game.source === 'fen' || game.moves.length === 0;
  return {
    title: isPosition ? 'Position study' : `${game.white} vs ${game.black}`,
    white: game.white,
    black: game.black,
    whiteElo: game.whiteElo,
    blackElo: game.blackElo,
    result: game.result,
    resultLabel: resultLabel(game.result),
    dateLabel: gameDateLabel(game),
    timeControlLabel: formatTimeControl(game.timeControl, game.timeClass),
    event: game.event ?? game.headers.Event ?? 'Casual game',
    site: game.site ?? game.headers.Site ?? '',
    eco: game.eco ?? game.headers.ECO,
    opening: game.opening ?? game.headers.Opening,
    moveCount: Math.ceil(game.moves.length / 2),
  };
}

export function makeGameId(source: GameSource, key: string): string {
  return `${source}-${hashString(`${source}:${key}`)}`;
}

/** Ensure predictable values in headers and fields derived from them. */
export function hydrateGameFields(input: {
  headers: Record<string, string>;
  initialFen: string;
  moves: string[];
  source: GameSource;
}): Pick<
  GameRecord,
  'headers' | 'initialFen' | 'moves' | 'result' | 'white' | 'black' | 'whiteElo' | 'blackElo' | 'timeControl' | 'eco' | 'opening' | 'event' | 'site' | 'date'
> {
  const h = input.headers;
  return {
    headers: h,
    initialFen: input.initialFen || START_FEN,
    moves: input.moves,
    result: normalizeResult(h.Result),
    white: h.White && h.White !== '?' ? h.White : input.source === 'fen' ? 'Position' : 'Unknown',
    black: h.Black && h.Black !== '?' ? h.Black : input.source === 'fen' ? 'Study' : 'Unknown',
    whiteElo: parseRating(h.WhiteElo),
    blackElo: parseRating(h.BlackElo),
    timeControl: h.TimeControl !== '?' && h.TimeControl !== '-' ? h.TimeControl : undefined,
    eco: h.ECO && h.ECO !== '?' ? h.ECO : undefined,
    opening: h.Opening && h.Opening !== '?' ? h.Opening : undefined,
    event: h.Event && h.Event !== '?' ? h.Event : undefined,
    site: h.Site && h.Site !== '?' ? h.Site : undefined,
    date: h.Date && !h.Date.startsWith('????') ? h.Date : undefined,
  };
}

export function timeClassFromTimeControl(timeControl: string | undefined, fallback?: string): string | undefined {
  if (fallback) return titleCase(fallback).toLowerCase();
  if (!timeControl) return undefined;
  const base = Number(timeControl.split('+')[0]);
  if (!Number.isFinite(base)) return undefined;
  if (base >= 86400) return 'daily';
  if (base < 180) return 'bullet';
  if (base < 600) return 'blitz';
  return 'rapid';
}

/** Convert a raw Chess.com game into a KnightScope game record. */
export function recordFromChesscomGame(raw: ChesscomGame, username: string): GameRecord | null {
  if (!raw.pgn) return null;
  const lowerUser = username.toLowerCase();
  let chess: Chess;
  try {
    chess = new Chess();
    chess.loadPgn(raw.pgn);
  } catch {
    return null;
  }
  const pgnHeaders = chess.getHeaders() as Record<string, string>;
  const sans = chess.history();
  const setupFen = pgnHeaders.SetUp === '1' && pgnHeaders.FEN ? pgnHeaders.FEN : undefined;
  const initialFen = setupFen || START_FEN;
  const white = pgnHeaders.White || raw.white?.username || 'Unknown';
  const black = pgnHeaders.Black || raw.black?.username || 'Unknown';
  const playerColor: 'white' | 'black' | undefined =
    white.toLowerCase() === lowerUser ? 'white' : black.toLowerCase() === lowerUser ? 'black' : undefined;
  const key = raw.uuid || raw.url || `${raw.end_time}-${white}-${black}-${raw.pgn.slice(0, 60)}`;
  const now = Date.now();
  const eco = pgnHeaders.ECO && pgnHeaders.ECO !== '?' ? pgnHeaders.ECO : undefined;
  const opening = pgnHeaders.Opening && pgnHeaders.Opening !== '?' ? pgnHeaders.Opening : undefined;
  const result = normalizeResult(pgnHeaders.Result || deriveResultFromChesscom(raw));
  const headers: Record<string, string> = {
    ...pgnHeaders,
    Event: pgnHeaders.Event && pgnHeaders.Event !== '?' ? pgnHeaders.Event : raw.rated ? 'Rated game' : 'Casual game',
    Site: pgnHeaders.Site && pgnHeaders.Site !== '?' ? pgnHeaders.Site : 'Chess.com',
    Date: pgnHeaders.Date ?? (raw.end_time ? formatPgnDate(raw.end_time) : '????.??.??'),
    Round: pgnHeaders.Round ?? '?',
    White: white,
    Black: black,
    Result: result,
    ...(pgnHeaders.WhiteElo || raw.white?.rating ? { WhiteElo: pgnHeaders.WhiteElo ?? String(raw.white?.rating) } : {}),
    ...(pgnHeaders.BlackElo || raw.black?.rating ? { BlackElo: pgnHeaders.BlackElo ?? String(raw.black?.rating) } : {}),
    ...(pgnHeaders.TimeControl || raw.time_control ? { TimeControl: pgnHeaders.TimeControl ?? raw.time_control ?? '' } : {}),
    ...(eco ? { ECO: eco } : {}),
    ...(opening ? { Opening: opening } : {}),
    ...(setupFen ? { SetUp: '1', FEN: setupFen } : {}),
  };
  const hydrated = hydrateGameFields({ headers, initialFen, moves: sans, source: 'chesscom' });
  const meta = {
    uuid: raw.uuid,
    url: raw.url || pgnHeaders.Link,
    timeClass: raw.time_class,
    timeControl: raw.time_control,
    rated: raw.rated,
    rules: raw.rules,
    endTime: raw.end_time,
    eco,
    opening,
    whiteResult: raw.white?.result,
    blackResult: raw.black?.result,
    pgn: raw.pgn,
    fen: raw.fen,
    accuracies: raw.accuracies,
    playerColor,
  };
  return {
    id: makeGameId('chesscom', key),
    source: 'chesscom',
    ...hydrated,
    pgn: raw.pgn.trim(),
    timeControl: raw.time_control ?? pgnHeaders.TimeControl ?? hydrated.timeControl,
    timeClass: raw.time_class,
    eco: eco ?? hydrated.eco,
    opening: opening ?? hydrated.opening,
    event: hydrated.event ?? (raw.rated ? 'Rated game' : 'Casual game'),
    sourceUrl: raw.url || pgnHeaders.Link,
    playedAt: raw.end_time ? raw.end_time * 1000 : undefined,
    createdAt: now,
    updatedAt: now,
    chesscom: meta,
  };
}

function deriveResultFromChesscom(raw: ChesscomGame): GameResult {
  const w = raw.white?.result;
  const b = raw.black?.result;
  if (w === 'win') return '1-0';
  if (b === 'win') return '0-1';
  const draws = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient']);
  if ((w && draws.has(w)) || (b && draws.has(b))) return '1/2-1/2';
  return '*';
}

function formatPgnDate(timestampSeconds: number): string {
  const d = new Date(timestampSeconds * 1000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}.${m}.${day}`;
}

export type { ChesscomMeta } from './chesscom-meta';
