import type {
  ApiErrorShape,
  ChesscomArchiveRef,
  ChesscomGamesResponse,
  ChesscomPlayer,
  ChesscomRating,
  ChesscomStats,
} from '../lib/chess/chesscom-meta';

const UPSTREAM_ORIGIN = 'https://api.chess.com/pub';
const USERNAME_PATTERN = /^[A-Za-z0-9_-]{2,50}$/;
const REQUEST_TIMEOUT_MS = 10_000;
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const BASE_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Referrer-Policy': 'no-referrer',
};

export class ApiException extends Error {
  status: number;
  code: string;
  retryAfter?: string;

  constructor(status: number, code: string, message: string, retryAfter?: string) {
    super(message);
    this.name = 'ApiException';
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

export function jsonResponse(data: unknown, init: { status?: number; cacheControl?: string; extraHeaders?: Record<string, string> } = {}): Response {
  const headers = new Headers(BASE_HEADERS);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('Cache-Control', init.cacheControl ?? 'no-store');
  for (const [key, value] of Object.entries(init.extraHeaders ?? {})) headers.set(key, value);
  return new Response(JSON.stringify(data), { status: init.status ?? 200, headers });
}

export function errorResponse(error: ApiException): Response {
  const body: ApiErrorShape = { error: { code: error.code, message: error.message } };
  const extra: Record<string, string> = {};
  if (error.retryAfter) extra['Retry-After'] = error.retryAfter;
  return jsonResponse(body, { status: error.status, cacheControl: 'no-store', extraHeaders: extra });
}

function getDefaultCache(): Cache | null {
  try {
    const globalCaches = (globalThis as unknown as { caches?: { default?: Cache } }).caches;
    return globalCaches?.default ?? null;
  } catch {
    return null;
  }
}

interface CachedOptions<T> {
  request: Request;
  ctx?: ExecutionContext;
  cacheName: string;
  ttlSeconds: number;
  browserMaxAgeSeconds: number;
  load: () => Promise<T>;
}

async function cachedJson<T>({ request, ctx, cacheName, ttlSeconds, browserMaxAgeSeconds, load }: CachedOptions<T>): Promise<Response> {
  const cache = getDefaultCache();
  const cacheKey = new Request(new URL(`/__knightscope_cache/chesscom/${cacheName}`, new URL(request.url).origin).toString(), {
    method: 'GET',
  });
  const browserCache = `public, max-age=${browserMaxAgeSeconds}, stale-while-revalidate=${Math.max(60, browserMaxAgeSeconds * 2)}`;

  if (cache) {
    try {
      const hit = await cache.match(cacheKey);
      if (hit) {
        const headers = new Headers(hit.headers);
        headers.set('Cache-Control', browserCache);
        headers.set('X-KnightScope-Cache', 'HIT');
        Object.entries(BASE_HEADERS).forEach(([key, value]) => headers.set(key, value));
        return new Response(hit.body, { status: 200, headers });
      }
    } catch {
      // Cache API unavailable in this runtime — continue without it.
    }
  }

  const data = await load();
  const payload = JSON.stringify(data);
  const browserHeaders = new Headers(BASE_HEADERS);
  browserHeaders.set('Content-Type', 'application/json; charset=utf-8');
  browserHeaders.set('Cache-Control', browserCache);
  browserHeaders.set('X-KnightScope-Cache', 'MISS');

  if (cache) {
    const storeHeaders = new Headers(BASE_HEADERS);
    storeHeaders.set('Content-Type', 'application/json; charset=utf-8');
    storeHeaders.set('Cache-Control', `public, max-age=${ttlSeconds}`);
    const store = new Response(payload, { status: 200, headers: storeHeaders });
    try {
      const put = cache.put(cacheKey, store);
      if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(put.catch(() => undefined));
      else await put.catch(() => undefined);
    } catch {
      // Ignore cache write failures; the upstream request already succeeded.
    }
  }

  return new Response(payload, { status: 200, headers: browserHeaders });
}

function serviceUnavailableMessage(error: unknown): ApiException {
  if (error instanceof ApiException) return error;
  return new ApiException(502, 'upstream_error', 'Chess.com could not be reached right now.');
}

/** Fetch a fixed Chess.com Published Data API URL. The URL is always built from validated parts. */
async function fetchUpstreamJson(url: string, notFound: { code: string; message: string }): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'KnightScope/1.0 (browser-based chess analysis; https://knightscope.app)',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    if (name === 'TimeoutError' || name === 'AbortError') {
      throw new ApiException(504, 'upstream_timeout', 'Chess.com took too long to respond. Please try again.');
    }
    throw new ApiException(502, 'upstream_unreachable', 'Chess.com could not be reached. Check your connection and try again.');
  }

  if (response.status === 404) {
    throw new ApiException(404, notFound.code, notFound.message);
  }
  if (response.status === 429) {
    const retryAfter = response.headers.get('retry-after') ?? '60';
    throw new ApiException(429, 'rate_limited', 'Chess.com is rate limiting requests. Please wait a moment and try again.', retryAfter);
  }
  if (response.status === 403) {
    throw new ApiException(502, 'upstream_blocked', 'Chess.com refused this request. Please try again shortly.');
  }
  if (!response.ok) {
    throw new ApiException(502, 'upstream_error', `Chess.com returned an unexpected response (${response.status}). Please try again.`);
  }
  try {
    return (await response.json()) as unknown;
  } catch {
    throw new ApiException(502, 'upstream_invalid', 'Chess.com returned a response KnightScope could not read.');
  }
}

/** Optional request: returns null instead of throwing, for enrichment data like stats and country. */
async function fetchOptionalJson(url: string): Promise<unknown | null> {
  try {
    return await fetchUpstreamJson(url, { code: 'not_found', message: 'Not found' });
  } catch {
    return null;
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function normalizeStats(raw: unknown): ChesscomStats | null {
  const record = asRecord(raw);
  if (!record) return null;
  const readRating = (key: string): ChesscomRating | undefined => {
    const value = asRecord(record[`chess_${key}`]) ?? asRecord(record[key]);
    if (!value) return undefined;
    const last = asRecord(value.last);
    const best = asRecord(value.best);
    const rec = asRecord(value.record);
    const rating = typeof last?.rating === 'number' ? last.rating : undefined;
    if (rating === undefined) return undefined;
    return {
      rating,
      best: typeof best?.rating === 'number' ? best.rating : undefined,
      record: rec
        ? {
            win: typeof rec.win === 'number' ? rec.win : undefined,
            loss: typeof rec.loss === 'number' ? rec.loss : undefined,
            draw: typeof rec.draw === 'number' ? rec.draw : undefined,
          }
        : undefined,
    };
  };
  const tactics = asRecord(record.tactics);
  const puzzleRush = asRecord(record.puzzle_rush);
  const bestRush = asRecord(puzzleRush?.best);
  return {
    bullet: readRating('bullet'),
    blitz: readRating('blitz'),
    rapid: readRating('rapid'),
    daily: readRating('daily'),
    ...(typeof tactics?.rating === 'number' ? { tactics: { rating: tactics.rating } } : {}),
    ...(typeof bestRush?.score === 'number' ? { puzzle_rush: { best: { score: bestRush.score } } } : {}),
  };
}

function validateUsername(raw: string): string {
  if (!USERNAME_PATTERN.test(raw)) {
    throw new ApiException(
      400,
      'invalid_username',
      'Chess.com usernames use 2–50 letters, numbers, underscores or hyphens.',
    );
  }
  return raw;
}

function parsePlayerPayload(raw: unknown, username: string, statsRaw: unknown, countryRaw: unknown): ChesscomPlayer & Record<string, unknown> {
  const player = asRecord(raw);
  if (!player) throw new ApiException(502, 'upstream_invalid', 'Chess.com returned an unreadable player profile.');
  const country = asRecord(countryRaw);
  const countryUrl = typeof player.country === 'string' ? player.country : undefined;
  const countryCode = typeof country?.code === 'string' ? country.code : undefined;
  const countryName = typeof country?.name === 'string' ? country.name : undefined;
  return {
    ...player,
    username: typeof player.username === 'string' ? player.username : username,
    ...(typeof player.name === 'string' ? { name: player.name } : {}),
    ...(typeof player.avatar === 'string' ? { avatar: player.avatar } : {}),
    ...(typeof player.title === 'string' ? { title: player.title } : {}),
    ...(typeof player.player_id === 'number' ? { playerId: player.player_id } : {}),
    ...(typeof player.followers === 'number' ? { followers: player.followers } : {}),
    ...(typeof player.status === 'string' ? { status: player.status } : {}),
    ...(typeof player.joined === 'number' ? { joined: player.joined } : {}),
    ...(typeof player.last_online === 'number' ? { lastOnline: player.last_online } : {}),
    ...(typeof player.location === 'string' ? { location: player.location } : {}),
    ...(countryUrl ? { countryUrl } : {}),
    ...(countryCode ? { countryCode } : {}),
    ...(countryName ? { countryName } : {}),
    profileUrl: typeof player.url === 'string' ? player.url : `https://www.chess.com/member/${encodeURIComponent(username)}`,
    stats: normalizeStats(statsRaw),
  };
}

function parseArchives(raw: unknown): ChesscomArchiveRef[] {
  const record = asRecord(raw);
  const urls = Array.isArray(record?.archives) ? record.archives : [];
  const archives: ChesscomArchiveRef[] = [];
  for (const rawUrl of urls) {
    if (typeof rawUrl !== 'string') continue;
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      continue;
    }
    if (parsedUrl.protocol !== 'https:' || parsedUrl.hostname !== 'api.chess.com') continue;
    const match = /^\/pub\/player\/[^/]+\/games\/(\d{4})\/(\d{2})\/?$/.exec(parsedUrl.pathname);
    if (!match) continue;
    const year = Number(match[1]);
    const month = Number(match[2]);
    if (!Number.isInteger(year) || month < 1 || month > 12) continue;
    archives.push({
      year,
      month,
      label: `${MONTH_NAMES[month - 1]} ${year}`,
      url: rawUrl,
    });
  }
  archives.sort((a, b) => b.year - a.year || b.month - a.month);
  return archives;
}

function upstreamPlayerUrl(username: string): string {
  return `${UPSTREAM_ORIGIN}/player/${encodeURIComponent(username.toLowerCase())}`;
}

function upstreamGamesUrl(username: string, year: number, month: number): string {
  return `${UPSTREAM_ORIGIN}/player/${encodeURIComponent(username.toLowerCase())}/games/${year}/${String(month).padStart(2, '0')}`;
}

function parseYearMonth(yearRaw: string, monthRaw: string): { year: number; month: number } {
  const currentYear = new Date().getUTCFullYear();
  if (!/^\d{4}$/.test(yearRaw) || !/^\d{1,2}$/.test(monthRaw)) {
    throw new ApiException(400, 'invalid_archive', 'Provide a valid archive year and month.');
  }
  const year = Number(yearRaw);
  const month = Number(monthRaw);
  if (year < 2007 || year > currentYear + 1 || month < 1 || month > 12) {
    throw new ApiException(400, 'invalid_archive', 'Chess.com archives start in 2007; choose a valid year and month.');
  }
  return { year, month };
}

async function handlePlayer(request: Request, ctx: ExecutionContext | undefined, rawUsername: string): Promise<Response> {
  const username = validateUsername(rawUsername);
  return cachedJson({
    request,
    ctx,
    cacheName: `player/${username.toLowerCase()}`,
    ttlSeconds: 3600,
    browserMaxAgeSeconds: 300,
    load: async () => {
      const player = await fetchUpstreamJson(upstreamPlayerUrl(username), {
        code: 'player_not_found',
        message: `No Chess.com player named “${username}” was found. Check the spelling and try again.`,
      });
      const playerRecord = asRecord(player);
      if (!playerRecord) throw new ApiException(502, 'upstream_invalid', 'Chess.com returned an unreadable player profile.');
      const statsUrl = `${upstreamPlayerUrl(username)}/stats`;
      const countryUrl =
        typeof playerRecord.country === 'string' && /^https:\/\/api\.chess\.com\/pub\/country\/[A-Za-z0-9_-]+$/.test(playerRecord.country)
          ? playerRecord.country
          : null;
      const [stats, country] = await Promise.all([
        fetchOptionalJson(statsUrl),
        countryUrl ? fetchOptionalJson(countryUrl) : Promise.resolve(null),
      ]);
      return parsePlayerPayload(player, username, stats, country);
    },
  });
}

async function handleArchives(request: Request, ctx: ExecutionContext | undefined, rawUsername: string): Promise<Response> {
  const username = validateUsername(rawUsername);
  return cachedJson({
    request,
    ctx,
    cacheName: `archives/${username.toLowerCase()}`,
    ttlSeconds: 6 * 3600,
    browserMaxAgeSeconds: 900,
    load: async () => {
      const raw = await fetchUpstreamJson(`${upstreamPlayerUrl(username)}/games/archives`, {
        code: 'player_not_found',
        message: `No game archives were found for “${username}”. Check the username and try again.`,
      });
      return { archives: parseArchives(raw) };
    },
  });
}

async function handleGames(
  request: Request,
  ctx: ExecutionContext | undefined,
  rawUsername: string,
  yearRaw: string,
  monthRaw: string,
): Promise<Response> {
  const username = validateUsername(rawUsername);
  const { year, month } = parseYearMonth(yearRaw, monthRaw);
  const now = new Date();
  const isCurrentMonth = year === now.getUTCFullYear() && month === now.getUTCMonth() + 1;
  return cachedJson({
    request,
    ctx,
    cacheName: `games/${username.toLowerCase()}/${year}/${String(month).padStart(2, '0')}`,
    ttlSeconds: isCurrentMonth ? 15 * 60 : 6 * 3600,
    browserMaxAgeSeconds: isCurrentMonth ? 120 : 900,
    load: async (): Promise<ChesscomGamesResponse> => {
      const raw = await fetchUpstreamJson(upstreamGamesUrl(username, year, month), {
        code: 'archive_not_found',
        message: `No public games were found for ${username} in ${MONTH_NAMES[month - 1]} ${year}.`,
      });
      const record = asRecord(raw);
      const games = Array.isArray(record?.games) ? record.games : [];
      return { games: games as ChesscomGamesResponse['games'], fetchedAt: Date.now() };
    },
  });
}

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    throw new ApiException(400, 'invalid_path', 'The request path contains invalid characters.');
  }
}

export interface ChesscomApiOptions {
  /** Comma-separated list of browser origins allowed to call the API (supports one `*` wildcard per origin). */
  allowedOrigins?: string;
}

export const DEFAULT_ALLOWED_ORIGINS = 'https://knightscope.pages.dev,https://*.knightscope.pages.dev';

function escapeRegExp(value: string): string {
  return value.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Check an Origin header against the allow-list. Exact origins compare
 * case-insensitively; patterns like `https://*.knightscope.pages.dev` match
 * subdomains only (the `*` is substituted with `[a-z0-9.-]+`).
 */
export function isOriginAllowed(origin: string | null | undefined, allowedOrigins: string = DEFAULT_ALLOWED_ORIGINS): boolean {
  if (!origin) return false;
  let normalized: string;
  try {
    const parsed = new URL(origin);
    if (parsed.origin !== origin) return false;
    normalized = parsed.origin;
  } catch {
    return false;
  }
  return allowedOrigins
    .split(',')
    .map((pattern) => pattern.trim())
    .filter(Boolean)
    .some((pattern) => {
      if (!pattern.includes('*')) return pattern.toLowerCase() === normalized.toLowerCase();
      const regex = new RegExp(`^${pattern.split('*').map(escapeRegExp).join('[a-z0-9.-]+')}$`, 'i');
      return regex.test(normalized);
    });
}

function buildCorsHeaders(origin: string): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Expose-Headers': 'X-KnightScope-Cache, Retry-After',
    Vary: 'Origin',
  };
}

/**
 * Public API entry with CORS support for the static Cloudflare Pages frontend.
 * Only explicitly allowed origins receive `Access-Control-Allow-Origin`.
 */
export async function handleChesscomApi(request: Request, ctx?: ExecutionContext, options: ChesscomApiOptions = {}): Promise<Response> {
  const origin = request.headers.get('Origin');
  const allowed = isOriginAllowed(origin, options.allowedOrigins ?? DEFAULT_ALLOWED_ORIGINS);

  if (request.method === 'OPTIONS') {
    if (!origin || !allowed) {
      return errorResponse(new ApiException(403, 'forbidden_origin', 'This origin is not allowed to call the KnightScope API.'));
    }
    const headers = new Headers({
      ...BASE_HEADERS,
      ...buildCorsHeaders(origin),
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Accept, Content-Type',
      'Access-Control-Max-Age': '86400',
      Allow: 'GET, OPTIONS',
      'Cache-Control': 'no-store',
    });
    return new Response(null, { status: 204, headers });
  }

  const response = await routeChesscomApi(request, ctx);
  if (!origin || !allowed) return response;

  // Add CORS headers to every API response, including errors and cache hits.
  // Responses stored in the Cache API are kept origin-neutral.
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(buildCorsHeaders(origin))) headers.set(key, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

/**
 * API router for Chess.com Published Data. Only fixed upstream URLs built from
 * validated usernames, years and months are ever fetched — there is no
 * arbitrary URL parameter, so the proxy cannot be used for SSRF.
 */
async function routeChesscomApi(request: Request, ctx?: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname;

  if (pathname === '/api/health') {
    if (request.method !== 'GET') return methodNotAllowed();
    return jsonResponse({ status: 'ok', service: 'knightscope', version: '1.0.0', time: new Date().toISOString() });
  }

  if (!pathname.startsWith('/api/')) {
    return jsonResponse({ error: { code: 'not_found', message: 'API route not found.' } }, { status: 404 });
  }

  if (request.method !== 'GET') return methodNotAllowed();

  try {
    // Decode only after splitting so an encoded slash cannot smuggle in extra path segments.
    const segments = pathname
      .split('/')
      .filter(Boolean)
      .map((segment) => safeDecode(segment));

    if (segments[0] !== 'api' || segments[1] !== 'chesscom') {
      throw new ApiException(404, 'not_found', 'API route not found.');
    }
    const resource = segments[2];
    if (resource === 'player' && segments.length === 4) {
      return await handlePlayer(request, ctx, segments[3] ?? '');
    }
    if (resource === 'archives' && segments.length === 4) {
      return await handleArchives(request, ctx, segments[3] ?? '');
    }
    if (resource === 'games' && segments.length === 6) {
      return await handleGames(request, ctx, segments[3] ?? '', segments[4] ?? '', segments[5] ?? '');
    }
    throw new ApiException(404, 'not_found', 'API route not found. Use /api/chesscom/player/:username, /archives/:username or /games/:username/:year/:month.');
  } catch (error) {
    const apiError = serviceUnavailableMessage(error);
    if (apiError.status >= 500) console.error('[KnightScope API]', apiError.code, apiError.message);
    return errorResponse(apiError);
  }
}

function methodNotAllowed(): Response {
  const response = jsonResponse(
    { error: { code: 'method_not_allowed', message: 'This endpoint only accepts GET requests.' } },
    { status: 405, cacheControl: 'no-store' },
  );
  response.headers.set('Allow', 'GET');
  return response;
}
