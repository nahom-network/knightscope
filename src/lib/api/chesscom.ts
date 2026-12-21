import type {
  ApiErrorShape,
  ChesscomArchivesResponse,
  ChesscomGamesResponse,
  ChesscomPlayer,
} from '@/lib/chess/chesscom-meta';

const API_BASE_URL = String(import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

export class ApiClientError extends Error {
  status: number;
  code: string;
  retryAfter?: string;

  constructor(message: string, status: number, code: string, retryAfter?: string) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

async function requestJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiClientError('KnightScope could not reach its Chess.com proxy. Check your connection and try again.', 0, 'network_error');
  }

  const contentType = response.headers.get('content-type') ?? '';
  let payload: unknown = null;
  if (contentType.includes('application/json')) {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const shape = payload as Partial<ApiErrorShape> | null;
    const message =
      shape?.error?.message ??
      (response.status === 404
        ? 'Chess.com lookup is not available on this host. You can still import PGN files and analyze locally.'
        : `Chess.com request failed (${response.status}).`);
    throw new ApiClientError(
      message,
      response.status,
      shape?.error?.code ?? 'request_failed',
      response.headers.get('retry-after') ?? undefined,
    );
  }

  if (payload === null) {
    throw new ApiClientError('KnightScope received an unreadable response from the Chess.com proxy.', response.status, 'invalid_response');
  }
  return payload as T;
}

export function normalizeChesscomUsername(raw: string): string {
  return raw.trim().replace(/^@/, '');
}

export function validateChesscomUsernameClient(raw: string): string | null {
  const username = normalizeChesscomUsername(raw);
  if (!username) return 'Enter a Chess.com username.';
  if (!/^[A-Za-z0-9_-]{2,50}$/.test(username)) return 'Usernames use 2–50 letters, numbers, underscores or hyphens.';
  return null;
}

export async function fetchChesscomPlayer(username: string, signal?: AbortSignal): Promise<ChesscomPlayer> {
  return requestJson<ChesscomPlayer>(`/api/chesscom/player/${encodeURIComponent(normalizeChesscomUsername(username))}`, signal);
}

export async function fetchChesscomArchives(username: string, signal?: AbortSignal): Promise<ChesscomArchivesResponse> {
  return requestJson<ChesscomArchivesResponse>(
    `/api/chesscom/archives/${encodeURIComponent(normalizeChesscomUsername(username))}`,
    signal,
  );
}

export async function fetchChesscomGames(
  username: string,
  year: number,
  month: number,
  signal?: AbortSignal,
): Promise<ChesscomGamesResponse> {
  return requestJson<ChesscomGamesResponse>(
    `/api/chesscom/games/${encodeURIComponent(normalizeChesscomUsername(username))}/${year}/${String(month).padStart(2, '0')}`,
    signal,
  );
}
