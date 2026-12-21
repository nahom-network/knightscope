import { EngineClient } from '@/features/engine/engine-client';
import type { EngineConfig } from '@/features/engine/config';
import type { DownloadProgress } from '@/features/engine/types';

interface BatchEngineSlot {
  key: string;
  client: EngineClient;
}

let batchEngine: BatchEngineSlot | null = null;

function batchKey(config: EngineConfig): string {
  return `${config.allowMultithread ? 'mt' : 'st'}:${config.threads}`;
}

/** Shared Stockfish worker for full-game reviews, kept alive across the whole batch. */
export function acquireBatchEngine(
  config: EngineConfig,
  callbacks: { onDownload?: (progress: DownloadProgress) => void },
): EngineClient {
  const key = batchKey(config);
  if (batchEngine && batchEngine.key !== key) {
    batchEngine.client.dispose();
    batchEngine = null;
  }
  if (!batchEngine) {
    batchEngine = {
      key,
      client: new EngineClient({
        preferMultithread: config.allowMultithread,
        threads: config.threads,
        hashMb: 48,
        label: 'game review',
      }),
    };
  }
  batchEngine.client.setCallbacks({ onDownload: callbacks.onDownload });
  return batchEngine.client;
}

/** Terminate the review worker and release its WASM memory. */
export function releaseBatchEngine(): void {
  if (batchEngine) {
    batchEngine.client.dispose();
    batchEngine = null;
  }
}
