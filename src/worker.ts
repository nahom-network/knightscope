import { handleChesscomApi, jsonResponse } from './workers/chesscom';

export interface Env {
  /** Comma-separated browser origins allowed to call this API (the Pages site and its preview deployments). */
  ALLOWED_ORIGINS?: string;
}

/**
 * Production Cloudflare Worker — API only.
 *
 * Static assets (HTML, JS, CSS, fonts, chess pieces, Stockfish WASM) are hosted
 * separately on Cloudflare Pages. This Worker never serves the frontend; it only
 * proxies the fixed Chess.com Published Data API routes under /api/*.
 */
export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      return handleChesscomApi(request, ctx, { allowedOrigins: env.ALLOWED_ORIGINS });
    }
    return jsonResponse(
      {
        error: {
          code: 'not_found',
          message: 'The KnightScope API Worker only serves /api/*. The web app is hosted on Cloudflare Pages.',
        },
      },
      { status: 404, cacheControl: 'no-store' },
    );
  },
} satisfies ExportedHandler<Env>;
