import { handleChesscomApi } from './workers/chesscom';

export interface Env {
  ASSETS: Fetcher;
  ALLOWED_ORIGINS?: string;
}

/**
 * Local development / preview entry only (used by `pnpm dev`, `pnpm preview` and
 * the Playwright suite). It combines the Vite dev/preview experience with the
 * same API handler. Production uses two separate deployments instead:
 *   - Cloudflare Pages → dist/client (static frontend, no Worker/API logic)
 *   - Cloudflare Worker `knightscope` → src/worker.ts (API only, no static assets)
 */
export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      return handleChesscomApi(request, ctx, { allowedOrigins: env.ALLOWED_ORIGINS });
    }
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
