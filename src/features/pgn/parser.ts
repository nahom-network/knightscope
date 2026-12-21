import { Chess } from 'chess.js';
import { START_FEN, validateFenStrict } from '@/lib/chess/fen';
import { hydrateGameFields, makeGameId, normalizeResult } from '@/lib/chess/game';
import type { GameRecord, GameSource } from '@/lib/chess/types';

export interface PgnParseIssue {
  chunk: number | null;
  level: 'error' | 'warning';
  message: string;
  snippet?: string;
}

export interface ParsePgnOptions {
  source?: Extract<GameSource, 'pgn' | 'paste' | 'sample'>;
  now?: number;
}

export interface ParsePgnResult {
  games: GameRecord[];
  issues: PgnParseIssue[];
  chunks: number;
}

const STANDARD_HEADER = /^\s*\[([A-Za-z0-9_]+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/;
const ANY_HEADER_LINE = /^\s*\[[^\]]*\]\s*$/;

function unescapeHeader(value: string): string {
  return value.replace(/\\(["\\])/g, '$1');
}

/**
 * Split a PGN database into individual game chunks.
 * Headers always start a new game when moves have already been seen. Headerless
 * collections separated by a blank line and a new `1.` move number are also split.
 */
export function splitPgnGames(input: string): string[] {
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (!text.trim()) return [];

  const chunks: string[] = [];
  let current: string[] = [];
  let hasHeaders = false;
  let hasMoves = false;
  let sawBlank = false;

  const flush = () => {
    const chunk = current.join('\n').trim();
    if (chunk) chunks.push(chunk);
    current = [];
    hasHeaders = false;
    hasMoves = false;
    sawBlank = false;
  };

  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    const isHeader = STANDARD_HEADER.test(line) || (ANY_HEADER_LINE.test(line) && /^\s*\[[A-Za-z]/.test(line));

    if (isHeader) {
      if (hasMoves) flush();
      current.push(line);
      hasHeaders = true;
      sawBlank = false;
      continue;
    }

    if (!trimmed) {
      if (current.length > 0) {
        current.push(line);
        sawBlank = true;
      }
      continue;
    }

    if (!hasHeaders && hasMoves && sawBlank && /^1\s*\./.test(trimmed)) {
      flush();
    }

    current.push(line);
    hasMoves = true;
    sawBlank = false;
  }
  flush();
  return chunks;
}

interface HeaderParse {
  headers: Record<string, string>;
  warnings: string[];
}

function parseHeaderBlock(chunk: string): HeaderParse {
  const headers: Record<string, string> = {};
  const warnings: string[] = [];
  const lines = chunk.replace(/\r\n?/g, '\n').split('\n');
  let sawHeader = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();
    if (!trimmed) {
      if (sawHeader) break;
      continue;
    }
    if (!trimmed.startsWith('[')) break;

    const match = STANDARD_HEADER.exec(line);
    if (!match) {
      warnings.push(`Line ${i + 1}: malformed PGN tag was ignored.`);
      continue;
    }
    sawHeader = true;
    const key = match[1] ?? '';
    const value = unescapeHeader(match[2] ?? '');
    if (key in headers) warnings.push(`Duplicate "${key}" tag — the last value was used.`);
    headers[key] = value;
  }
  return { headers, warnings };
}

function parsePlayedAt(date: string | undefined): number | undefined {
  if (!date) return undefined;
  const match = /^(\d{4})\.(\d{2})\.(\d{2})$/.exec(date.trim());
  if (!match) return undefined;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1400 || month < 1 || month > 12 || day < 1 || day > 31) return undefined;
  const time = Date.UTC(year, month - 1, day);
  return Number.isNaN(time) ? undefined : time;
}

/** Remove malformed tag lines from the header block so chess.js can still read the movetext. */
function stripMalformedHeaderLines(chunk: string): string {
  const lines = chunk.replace(/\r\n?/g, '\n').split('\n');
  let inHeaderBlock = true;
  const kept: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (inHeaderBlock) {
      if (!trimmed) {
        kept.push(line);
        continue;
      }
      if (trimmed.startsWith('[')) {
        if (STANDARD_HEADER.test(line)) kept.push(line);
        // Malformed tag lines are dropped only while we are still in the header block.
        continue;
      }
      inHeaderBlock = false;
    }
    kept.push(line);
  }
  return kept.join('\n');
}

function friendlyLoadError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (/Invalid move in PGN:\s*(.+)/i.test(message)) {
    const move = /Invalid move in PGN:\s*(.+)/i.exec(message)?.[1]?.trim() ?? '';
    return `Illegal or unreadable move${move ? ` "${move}"` : ''}. Check the notation around it.`;
  }
  if (/Invalid FEN/i.test(message)) return message;
  if (/Expected standard algebraic notation|end of input|Unexpected/i.test(message)) {
    return 'The movetext ends unexpectedly. A move or result may be missing.';
  }
  return message || 'The PGN could not be read.';
}

/**
 * Parse a single PGN game chunk. Throws an Error with a user-facing message
 * when the game is invalid; warning-level issues are returned separately.
 */
export function parsePgnChunkToRecord(
  chunk: string,
  options: { source?: Extract<GameSource, 'pgn' | 'paste' | 'sample'>; now?: number; index?: number } = {},
): { record: GameRecord; warnings: string[] } {
  const source = options.source ?? 'pgn';
  const now = options.now ?? Date.now();
  const { headers: rawHeaders, warnings } = parseHeaderBlock(chunk);

  let initialFen = START_FEN;
  if (rawHeaders.SetUp === '1' && !rawHeaders.FEN) {
    throw new Error('The PGN declares SetUp "1" but has no FEN tag, so the starting position is unknown.');
  }
  if (rawHeaders.FEN) {
    const fenCheck = validateFenStrict(rawHeaders.FEN);
    if (!fenCheck.valid || !fenCheck.fen) throw new Error(`Invalid starting position in PGN: ${fenCheck.error}`);
    initialFen = fenCheck.fen;
  }

  let chess: Chess;
  try {
    chess = new Chess(initialFen);
    chess.loadPgn(stripMalformedHeaderLines(chunk), { strict: false });
  } catch (error) {
    throw new Error(friendlyLoadError(error));
  }

  const sans = chess.history();
  if (sans.length === 0) {
    throw new Error('This PGN contains no moves. Paste movetext such as "1. e4 e5 2. Nf3 Nc6" or import a full game.');
  }

  const chessHeaders = chess.getHeaders() as Record<string, string>;
  const headers: Record<string, string> = { ...chessHeaders, ...rawHeaders };
  const parsedResult = normalizeResult(headers.Result);
  if (headers.Result && parsedResult === '*') {
    warnings.push(`Unrecognized result "${headers.Result}" — marked as unfinished.`);
  }
  headers.Result = parsedResult;

  if (!headers.White || headers.White === '?') warnings.push('White player is missing from the PGN headers.');
  if (!headers.Black || headers.Black === '?') warnings.push('Black player is missing from the PGN headers.');

  const hydrated = hydrateGameFields({ headers, initialFen, moves: sans, source });
  const normalizedRaw = chunk.replace(/\r\n?/g, '\n').trim();
  const record: GameRecord = {
    id: makeGameId(source, normalizedRaw || `${initialFen}|${sans.join(' ')}`),
    source,
    ...hydrated,
    pgn: normalizedRaw,
    playedAt: parsePlayedAt(headers.Date),
    createdAt: now,
    updatedAt: now,
  };
  return { record, warnings };
}

/** Parse one or more PGN games, collecting per-game issues instead of failing the whole import. */
export function parsePgn(input: string, options: ParsePgnOptions = {}): ParsePgnResult {
  const chunks = splitPgnGames(input);
  const games: GameRecord[] = [];
  const issues: PgnParseIssue[] = [];
  const now = options.now ?? Date.now();

  if (chunks.length === 0) {
    issues.push({ chunk: null, level: 'error', message: 'No PGN content was found.' });
    return { games, issues, chunks: 0 };
  }

  chunks.forEach((chunk, index) => {
    const chunkNumber = index + 1;
    try {
      const { record, warnings } = parsePgnChunkToRecord(chunk, { source: options.source ?? 'pgn', now, index });
      games.push(record);
      for (const warning of warnings) {
        issues.push({
          chunk: chunkNumber,
          level: 'warning',
          message: warning,
          snippet: chunk.slice(0, 180),
        });
      }
    } catch (error) {
      issues.push({
        chunk: chunkNumber,
        level: 'error',
        message: error instanceof Error ? error.message : 'Could not parse this game.',
        snippet: chunk.slice(0, 180),
      });
    }
  });

  return { games, issues, chunks: chunks.length };
}
