// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_ALLOWED_ORIGINS, handleChesscomApi, isOriginAllowed } from '@/workers/chesscom';

type FetchHandler = (url: string, init?: RequestInit) => Response | Promise<Response>;

function mockFetch(handler: FetchHandler) {
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    return handler(url, init);
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

async function readJson<T = any>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}

function makeCtx() {
  const pending: Promise<unknown>[] = [];
  return {
    ctx: {
      waitUntil(promise: Promise<unknown>) {
        pending.push(Promise.resolve(promise).catch(() => undefined));
      },
      passThroughOnException() {},
    } as unknown as ExecutionContext,
    async flush() {
      await Promise.all(pending);
    },
  };
}

function api(path: string, init?: RequestInit) {
  return new Request(`https://knightscope.test${path}`, init);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Chess.com Worker API', () => {
  it('serves a health check without touching the upstream API', async () => {
    const fetchMock = mockFetch(() => json({}));
    const response = await handleChesscomApi(api('/api/health'));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('application/json');
    expect((await readJson(response)).status).toBe('ok');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects non-GET requests and unknown routes with JSON errors', async () => {
    const post = await handleChesscomApi(api('/api/chesscom/player/hikaru', { method: 'POST' }));
    expect(post.status).toBe(405);
    expect(post.headers.get('allow')).toBe('GET');
    expect((await readJson(post)).error.code).toBe('method_not_allowed');

    const unknown = await handleChesscomApi(api('/api/unknown'));
    expect(unknown.status).toBe(404);
    expect((await readJson(unknown)).error.code).toBe('not_found');

    const extra = await handleChesscomApi(api('/api/chesscom/player/hikaru/extra'));
    expect(extra.status).toBe(404);
  });

  it('normalizes a Chess.com player profile, country and ratings', async () => {
    const fetchMock = mockFetch((url) => {
      if (url === 'https://api.chess.com/pub/player/hikaru') {
        return json({
          username: 'Hikaru',
          player_id: 15448422,
          title: 'GM',
          name: 'Hikaru Nakamura',
          avatar: 'https://images.chesscomfiles.com/uploads/v1/user/15448422.png',
          country: 'https://api.chess.com/pub/country/US',
          url: 'https://www.chess.com/member/Hikaru',
          followers: 123456,
          joined: 1389043258,
          status: 'premium',
        });
      }
      if (url === 'https://api.chess.com/pub/player/hikaru/stats') {
        return json({
          chess_blitz: { last: { rating: 3480 }, best: { rating: 3515, date: 1 }, record: { win: 100, loss: 20, draw: 10 } },
          chess_rapid: { last: { rating: 2838 }, best: { rating: 2927 }, record: { win: 5, loss: 2, draw: 3 } },
          tactics: { rating: 3500 },
          puzzle_rush: { best: { score: 80 } },
        });
      }
      if (url === 'https://api.chess.com/pub/country/US') {
        return json({ code: 'US', name: 'United States', id: 'US' });
      }
      return json({}, 404);
    });

    const response = await handleChesscomApi(api('/api/chesscom/player/Hikaru'));
    expect(response.status).toBe(200);
    const body = await readJson(response);
    expect(body.username).toBe('Hikaru');
    expect(body.name).toBe('Hikaru Nakamura');
    expect(body.title).toBe('GM');
    expect(body.playerId).toBe(15448422);
    expect(body.avatar).toContain('images.chesscomfiles.com');
    expect(body.countryCode).toBe('US');
    expect(body.countryName).toBe('United States');
    expect(body.profileUrl).toBe('https://www.chess.com/member/Hikaru');
    expect(body.stats.blitz).toEqual({ rating: 3480, best: 3515, record: { win: 100, loss: 20, draw: 10 } });
    expect(body.stats.rapid.rating).toBe(2838);
    expect(body.stats.tactics.rating).toBe(3500);
    expect(body.stats.puzzle_rush.best.score).toBe(80);
    expect(body.followers).toBe(123456);

    const calledUrls = fetchMock.mock.calls.map(([input]) => (typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url));
    expect(calledUrls.every((url) => url.startsWith('https://api.chess.com/pub/'))).toBe(true);
    expect(calledUrls).toContain('https://api.chess.com/pub/player/hikaru');
    expect(response.headers.get('cache-control')).toContain('public');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('cross-origin-resource-policy')).toBe('same-origin');
  });

  it('still returns a player when optional stats and country lookups fail', async () => {
    mockFetch((url) => {
      if (url.endsWith('/player/hikaru')) return json({ username: 'Hikaru', country: 'https://api.chess.com/pub/country/US' });
      return json({ message: 'nope' }, 500);
    });
    const response = await handleChesscomApi(api('/api/chesscom/player/hikaru'));
    expect(response.status).toBe(200);
    const body = await readJson(response);
    expect(body.username).toBe('Hikaru');
    expect(body.stats).toBeNull();
    expect(body.countryName).toBeUndefined();
  });

  it('rejects invalid usernames and encoded path traversal attempts', async () => {
    const fetchMock = mockFetch(() => json({}));
    for (const path of ['/api/chesscom/player/a', '/api/chesscom/player/bad%20name', '/api/chesscom/player/a%2Fb', '/api/chesscom/archives/%3Cscript%3E', '/api/chesscom/player/a'.padEnd(80, 'x')]) {
      const response = await handleChesscomApi(api(path));
      expect(response.status).toBe(400);
      expect((await readJson(response)).error.code).toBe('invalid_username');
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('maps upstream 404, 500, timeout and rate-limit responses appropriately', async () => {
    mockFetch(() => json({ message: 'not found' }, 404));
    const notFound = await handleChesscomApi(api('/api/chesscom/player/unknown-user'));
    expect(notFound.status).toBe(404);
    expect((await readJson(notFound)).error.code).toBe('player_not_found');

    mockFetch(() => json({ message: 'boom' }, 500));
    const failed = await handleChesscomApi(api('/api/chesscom/player/hikaru'));
    expect(failed.status).toBe(502);
    expect((await readJson(failed)).error.code).toBe('upstream_error');

    mockFetch(() => json({ message: 'slow down' }, 429, { 'Retry-After': '17' }));
    const limited = await handleChesscomApi(api('/api/chesscom/player/hikaru'));
    expect(limited.status).toBe(429);
    expect(limited.headers.get('retry-after')).toBe('17');
    expect((await readJson(limited)).error.code).toBe('rate_limited');

    mockFetch(() => {
      const error = new Error('The operation timed out');
      error.name = 'TimeoutError';
      throw error;
    });
    const timeout = await handleChesscomApi(api('/api/chesscom/player/hikaru'));
    expect(timeout.status).toBe(504);
    expect((await readJson(timeout)).error.code).toBe('upstream_timeout');

    mockFetch(() => {
      throw new TypeError('fetch failed');
    });
    const unreachable = await handleChesscomApi(api('/api/chesscom/player/hikaru'));
    expect(unreachable.status).toBe(502);
    expect((await readJson(unreachable)).error.code).toBe('upstream_unreachable');
  });

  it('normalizes archives newest-first and skips malformed URLs', async () => {
    mockFetch(() =>
      json({
        archives: [
          'https://api.chess.com/pub/player/hikaru/games/2024/03',
          'https://api.chess.com/pub/player/hikaru/games/2026/11',
          'https://api.chess.com/pub/player/hikaru/games/2026/01',
          'https://api.chess.com/pub/player/hikaru/games/not-a-date',
          'https://evil.example/games/2026/12',
        ],
      }),
    );
    const response = await handleChesscomApi(api('/api/chesscom/archives/hikaru'));
    expect(response.status).toBe(200);
    const body = await readJson(response);
    expect(body.archives.map((archive: { year: number; month: number }) => `${archive.year}-${archive.month}`)).toEqual(['2026-11', '2026-1', '2024-3']);
    expect(body.archives[0].label).toBe('November 2026');
    expect(body.archives[0].url).toBe('https://api.chess.com/pub/player/hikaru/games/2026/11');
  });

  it('returns monthly games and validates archive parameters', async () => {
    const fetchMock = mockFetch(() =>
      json({
        games: [
          { url: 'https://www.chess.com/game/live/1', pgn: '[Event "Live"]\n\n1. e4 e5 1-0', time_class: 'blitz', uuid: 'g1' },
          { url: 'https://www.chess.com/game/live/2', pgn: '[Event "Live"]\n\n1. d4 d5 *', time_class: 'bullet', uuid: 'g2' },
        ],
      }),
    );
    const response = await handleChesscomApi(api('/api/chesscom/games/hikaru/2026/11'));
    expect(response.status).toBe(200);
    const body = await readJson(response);
    expect(body.games).toHaveLength(2);
    expect(body.games[0].uuid).toBe('g1');
    expect(typeof body.fetchedAt).toBe('number');
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://api.chess.com/pub/player/hikaru/games/2026/11');

    for (const path of ['/api/chesscom/games/hikaru/2026/13', '/api/chesscom/games/hikaru/2026/0', '/api/chesscom/games/hikaru/1999/12', '/api/chesscom/games/hikaru/abcd/12', '/api/chesscom/games/hikaru/2026']) {
      const invalid = await handleChesscomApi(api(path));
      expect([400, 404]).toContain(invalid.status);
    }
    // Invalid archives never trigger an upstream request.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('returns a clear 404 for a month without a published archive', async () => {
    mockFetch(() => json({ message: 'not found' }, 404));
    const response = await handleChesscomApi(api('/api/chesscom/games/hikaru/2026/09'));
    expect(response.status).toBe(404);
    const body = (await readJson(response)) as { error: { code: string; message: string } };
    expect(body.error.code).toBe('archive_not_found');
    expect(body.error.message).toMatch(/September 2026/);
  });

  it('caches successful responses through the Cache API and marks HIT/MISS', async () => {
    const store = new Map<string, Response>();
    const fakeCache = {
      async match(request: Request) {
        return store.get(request.url)?.clone();
      },
      async put(request: Request, response: Response) {
        store.set(request.url, response.clone());
      },
    };
    vi.stubGlobal('caches', { default: fakeCache });
    const fetchMock = mockFetch(() => json({ archives: ['https://api.chess.com/pub/player/hikaru/games/2026/11'] }));
    const { ctx, flush } = makeCtx();

    const first = await handleChesscomApi(api('/api/chesscom/archives/hikaru'), ctx);
    expect(first.status).toBe(200);
    expect(first.headers.get('x-knightscope-cache')).toBe('MISS');
    await flush();

    const second = await handleChesscomApi(api('/api/chesscom/archives/hikaru'), ctx);
    expect(second.status).toBe(200);
    expect(second.headers.get('x-knightscope-cache')).toBe('HIT');
    const body = (await readJson(second)) as { archives: unknown[] };
    expect(body.archives).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(store.size).toBe(1);
  });

  it('ignores query-string URLs so the proxy cannot be used for arbitrary fetches', async () => {
    const fetchMock = mockFetch(() => json({ archives: [] }));
    const response = await handleChesscomApi(
      api('/api/chesscom/archives/hikaru?url=https://evil.example/secret&next=https://evil.example/2'),
    );
    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://api.chess.com/pub/player/hikaru/games/archives');
  });
});

describe('CORS for the static Cloudflare Pages frontend', () => {
  it('validates origins exactly and wildcard subdomains only', () => {
    expect(isOriginAllowed('https://knightscope.pages.dev')).toBe(true);
    expect(isOriginAllowed('https://abc123.knightscope.pages.dev')).toBe(true);
    expect(isOriginAllowed('https://feature-x.knightscope.pages.dev')).toBe(true);
    expect(isOriginAllowed('https://knightscope.pages.dev.evil.example')).toBe(false);
    expect(isOriginAllowed('http://knightscope.pages.dev')).toBe(false);
    expect(isOriginAllowed('https://knightscope.pages.dev/path')).toBe(false);
    expect(isOriginAllowed('null')).toBe(false);
    expect(isOriginAllowed(null)).toBe(false);
    expect(isOriginAllowed('http://localhost:5173', 'http://localhost:5173, http://127.0.0.1:5173')).toBe(true);
    expect(isOriginAllowed('http://localhost:9999', 'http://localhost:5173')).toBe(false);
    expect(DEFAULT_ALLOWED_ORIGINS).toContain('https://knightscope.pages.dev');
  });

  it('answers allowed preflight requests with 204 and CORS headers', async () => {
    const fetchMock = mockFetch(() => json({}));
    const response = await handleChesscomApi(
      api('/api/chesscom/archives/hikaru', {
        method: 'OPTIONS',
        headers: { Origin: 'https://knightscope.pages.dev', 'Access-Control-Request-Method': 'GET' },
      }),
    );
    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-origin')).toBe('https://knightscope.pages.dev');
    expect(response.headers.get('access-control-allow-methods')).toBe('GET, OPTIONS');
    expect(response.headers.get('access-control-allow-headers')).toContain('Accept');
    expect(response.headers.get('access-control-max-age')).toBe('86400');
    expect(response.headers.get('vary')).toBe('Origin');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects preflight requests from origins that are not allowed', async () => {
    const fetchMock = mockFetch(() => json({}));
    const response = await handleChesscomApi(
      api('/api/chesscom/archives/hikaru', {
        method: 'OPTIONS',
        headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'GET' },
      }),
    );
    expect(response.status).toBe(403);
    expect(response.headers.get('access-control-allow-origin')).toBeNull();
    expect((await readJson(response)).error.code).toBe('forbidden_origin');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('adds CORS headers to allowed GET responses, including branch previews and errors, without leaking them to other origins', async () => {
    const fetchMock = mockFetch(() => json({ archives: ['https://api.chess.com/pub/player/hikaru/games/2026/11'] }));

    const allowed = await handleChesscomApi(
      api('/api/chesscom/archives/hikaru', { headers: { Origin: 'https://knightscope.pages.dev' } }),
    );
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get('access-control-allow-origin')).toBe('https://knightscope.pages.dev');
    expect(allowed.headers.get('access-control-expose-headers')).toContain('X-KnightScope-Cache');
    expect(allowed.headers.get('vary')).toBe('Origin');
    expect((await readJson(allowed)).archives).toHaveLength(1);

    const preview = await handleChesscomApi(
      api('/api/chesscom/archives/hikaru', { headers: { Origin: 'https://abc123.knightscope.pages.dev' } }),
    );
    expect(preview.status).toBe(200);
    expect(preview.headers.get('access-control-allow-origin')).toBe('https://abc123.knightscope.pages.dev');

    const denied = await handleChesscomApi(
      api('/api/chesscom/archives/hikaru', { headers: { Origin: 'https://evil.example' } }),
    );
    expect(denied.status).toBe(200);
    expect(denied.headers.get('access-control-allow-origin')).toBeNull();

    expect(fetchMock).toHaveBeenCalledTimes(3);

    mockFetch(() => json({ message: 'boom' }, 500));
    const error = await handleChesscomApi(
      api('/api/chesscom/archives/hikaru', { headers: { Origin: 'https://knightscope.pages.dev' } }),
    );
    expect(error.status).toBe(502);
    expect(error.headers.get('access-control-allow-origin')).toBe('https://knightscope.pages.dev');
    expect((await readJson(error)).error.code).toBe('upstream_error');
  });

  it('honours environment-specific allowed origins', async () => {
    mockFetch(() => json({ archives: [] }));
    const local = await handleChesscomApi(
      api('/api/chesscom/archives/hikaru', { headers: { Origin: 'http://localhost:5173' } }),
      undefined,
      { allowedOrigins: 'http://localhost:5173' },
    );
    expect(local.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');

    const pages = await handleChesscomApi(
      api('/api/chesscom/archives/hikaru', { headers: { Origin: 'https://knightscope.pages.dev' } }),
      undefined,
      { allowedOrigins: 'http://localhost:5173' },
    );
    expect(pages.headers.get('access-control-allow-origin')).toBeNull();
  });
});
