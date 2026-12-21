import { existsSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

// Local preview builds use the Cloudflare Vite plugin, which writes a deploy redirect
// to the local Worker output. Production deployments must use the root wrangler.jsonc
// (API-only Worker) and never the local combined preview config.
const redirect = resolve('.wrangler/deploy/config.json');
if (existsSync(redirect)) {
  rmSync(redirect);
  console.log('Removed stale local Wrangler deploy redirect');
}
