import * as React from 'react';
import { EngineClient } from './engine-client';
import type { EngineConfig } from './config';
import {
  EngineAbortError,
  type DownloadProgress,
  type EngineEvaluation,
  type EngineInfo,
  type EngineSearchProgress,
} from './types';

let liveClient: EngineClient | null = null;

function getLiveClient(onDownload: (progress: DownloadProgress | null) => void, onState: (state: string) => void): EngineClient {
  if (!liveClient) {
    liveClient = new EngineClient({ preferMultithread: false, threads: 1, hashMb: 32, label: 'live analysis' });
  }
  liveClient.setCallbacks({ onDownload, onStateChange: onState });
  return liveClient;
}

export type LiveStatus = 'idle' | 'loading' | 'searching' | 'done' | 'error';

export interface LiveEvaluationState {
  status: LiveStatus;
  /** Completed evaluation for the current FEN, or null while pending. */
  evaluation: EngineEvaluation | null;
  progress: EngineSearchProgress | null;
  engineInfo: EngineInfo | null;
  download: DownloadProgress | null;
  error: string | null;
  retry: () => void;
}

interface LiveHookState {
  fen: string | null;
  status: LiveStatus;
  evaluation: EngineEvaluation | null;
  progress: EngineSearchProgress | null;
  error: string | null;
  download: DownloadProgress | null;
  engineInfo: EngineInfo | null;
}

/**
 * Lazily evaluates one FEN on the single-threaded live engine. Searches
 * supersede each other when the position, depth or candidate count changes.
 * A result is only exposed when it belongs to the current FEN.
 */
export function useLiveEvaluation(fen: string | null, config: EngineConfig, enabled = true): LiveEvaluationState {
  const [attempt, setAttempt] = React.useState(0);
  const [state, setState] = React.useState<LiveHookState>({
    fen: null,
    status: 'idle',
    evaluation: null,
    progress: null,
    error: null,
    download: null,
    engineInfo: null,
  });

  const { depth, movetimeMs, multipv, skill } = config;
  const abortRef = React.useRef<AbortController | null>(null);

  // Pause interactive searches while the tab is hidden and restart them on return.
  React.useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        abortRef.current?.abort();
      } else {
        setAttempt((n) => n + 1);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  React.useEffect(() => {
    if (!fen || !enabled) {
      setState((prev) => ({ ...prev, fen, status: 'idle', evaluation: null, progress: null, error: null }));
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    let cancelled = false;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    setState((prev) => ({
      ...prev,
      fen,
      status: 'loading',
      evaluation: null,
      progress: null,
      error: null,
    }));

    const run = async () => {
      try {
        const client = getLiveClient(
          (download) => {
            if (!cancelled) setState((prev) => ({ ...prev, download }));
          },
          () => undefined,
        );
        const info = await client.init();
        if (cancelled) return;
        setState((prev) => ({
          ...prev,
          engineInfo: info,
          download: null,
          status: 'searching',
        }));
        const evaluation = await client.evaluate(fen, {
          depth,
          movetimeMs,
          multipv,
          skill,
          signal: controller.signal,
          onProgress: (progress) => {
            if (!cancelled) setState((prev) => (prev.fen === fen ? { ...prev, progress, status: 'searching' } : prev));
          },
        });
        if (cancelled) return;
        setState((prev) =>
          prev.fen === fen
            ? {
                ...prev,
                status: 'done',
                evaluation,
                progress: null,
                error: null,
              }
            : prev,
        );
      } catch (error) {
        if (cancelled || controller.signal.aborted || error instanceof EngineAbortError) return;
        setState((prev) =>
          prev.fen === fen
            ? {
                ...prev,
                status: 'error',
                error: error instanceof Error ? error.message : 'Stockfish could not analyze this position.',
              }
            : prev,
        );
      }
    };

    // A small debounce avoids spawning searches while the user arrows rapidly through moves.
    debounceTimer = setTimeout(() => {
      void run();
    }, 30);

    return () => {
      cancelled = true;
      if (debounceTimer) clearTimeout(debounceTimer);
      controller.abort();
      if (abortRef.current === controller) abortRef.current = null;
    };
  }, [fen, enabled, depth, movetimeMs, multipv, skill, attempt]);

  const retry = React.useCallback(() => setAttempt((n) => n + 1), []);
  const matches = state.fen === fen;

  return {
    status: matches ? state.status : fen && enabled ? 'loading' : 'idle',
    evaluation: matches ? state.evaluation : null,
    progress: matches ? state.progress : null,
    engineInfo: state.engineInfo,
    download: state.download,
    error: matches ? state.error : null,
    retry,
  };
}
