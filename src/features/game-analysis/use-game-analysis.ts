import * as React from 'react';
import type { DownloadProgress } from '@/features/engine/types';
import { useSettings } from '@/features/settings/settings-context';
import { getAnalysis, getGame, type StoredAnalysis, type StoredGame } from '@/lib/storage/repository';
import { canResumeAnalysis } from './analyze-game';
import { startSingleReview, stopReview, useReviewRunnerState } from './review-runner';
import type { AnalysisProgress } from './types';

function normalizeLoadedAnalysis(record: StoredAnalysis | undefined): StoredAnalysis | null {
  if (!record) return null;
  if (record.status === 'running') {
    return {
      ...record,
      status: 'cancelled',
      progress: {
        ...record.progress,
        stage: 'cancelled',
        label: 'Previous analysis was interrupted',
        detail: `${Object.keys(record.positions ?? {}).length} saved position evaluations are ready to resume.`,
      },
    };
  }
  return record;
}

export interface StartAnalysisOptions {
  /** Reuse saved partial positions when the engine configuration matches. */
  resume?: boolean;
}

export interface UseGameAnalysisResult {
  game: StoredGame | null;
  analysis: StoredAnalysis | null;
  loading: boolean;
  loadError: string | null;
  isAnalyzing: boolean;
  progress: AnalysisProgress | null;
  engineDownload: DownloadProgress | null;
  engineError: string | null;
  canResume: boolean;
  startAnalysis: (options?: StartAnalysisOptions) => Promise<void>;
  stopAnalysis: () => void;
  reload: () => void;
}

export function useGameAnalysis(gameId: string | undefined): UseGameAnalysisResult {
  const { engine: engineConfig } = useSettings();
  const runner = useReviewRunnerState();
  const [game, setGame] = React.useState<StoredGame | null>(null);
  const [analysis, setAnalysis] = React.useState<StoredAnalysis | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [reloadKey, setReloadKey] = React.useState(0);
  const [progress, setProgress] = React.useState<AnalysisProgress | null>(null);
  const [engineError, setEngineError] = React.useState<string | null>(null);
  const finishedKeyRef = React.useRef('');

  const active = gameId && runner.active?.gameId === gameId ? runner.active : null;
  const lastFinished = gameId && runner.lastFinished?.gameId === gameId ? runner.lastFinished : null;
  const isAnalyzing = Boolean(active);

  React.useEffect(() => {
    let activeLoad = true;
    setLoading(true);
    setLoadError(null);
    if (!gameId) {
      setGame(null);
      setAnalysis(null);
      setLoading(false);
      setLoadError('No game was selected.');
      return () => {
        activeLoad = false;
      };
    }
    Promise.all([getGame(gameId), getAnalysis(gameId)])
      .then(([loadedGame, loadedAnalysis]) => {
        if (!activeLoad) return;
        setGame(loadedGame ?? null);
        setAnalysis(normalizeLoadedAnalysis(loadedAnalysis));
        if (!loadedGame) setLoadError('This game is not saved in this browser. Import it again or choose another game.');
      })
      .catch((error: unknown) => {
        if (!activeLoad) return;
        setLoadError(error instanceof Error ? error.message : 'Could not read local storage.');
      })
      .finally(() => {
        if (activeLoad) setLoading(false);
      });
    return () => {
      activeLoad = false;
    };
  }, [gameId, reloadKey]);

  // Mirror live background checkpoints into the page that is showing this game.
  React.useEffect(() => {
    if (!active) return;
    setProgress(active.progress);
    setEngineError(null);
    if (active.analysis) setAnalysis(active.analysis);
  }, [active]);

  // When the shared runner finishes this game (even after a route change), sync the final record.
  React.useEffect(() => {
    if (!lastFinished || active) return;
    const key = `${lastFinished.gameId}:${lastFinished.at}`;
    if (finishedKeyRef.current === key) return;
    finishedKeyRef.current = key;
    if (lastFinished.analysis) {
      setAnalysis(lastFinished.analysis);
      setProgress(lastFinished.analysis.progress);
    } else if (gameId) {
      void getAnalysis(gameId)
        .then((loaded) => {
          if (loaded) setAnalysis(normalizeLoadedAnalysis(loaded));
        })
        .catch(() => undefined);
    }
    if (lastFinished.status === 'error') {
      setEngineError(lastFinished.error ?? 'Analysis failed unexpectedly.');
    } else {
      setEngineError(null);
    }
  }, [lastFinished, active, gameId]);

  const startAnalysis = React.useCallback(
    async (options: StartAnalysisOptions = {}) => {
      if (!game) return;
      if (runner.active?.gameId === game.id) return;
      startSingleReview(game, engineConfig, { resume: Boolean(options.resume) });
    },
    [game, engineConfig, runner.active?.gameId],
  );

  const stopAnalysis = React.useCallback(() => {
    if (gameId) stopReview(gameId);
  }, [gameId]);

  const reload = React.useCallback(() => setReloadKey((n) => n + 1), []);

  return {
    game,
    analysis,
    loading,
    loadError,
    isAnalyzing,
    progress: active?.progress ?? progress,
    engineDownload: active?.engineDownload ?? null,
    engineError: active?.engineError ?? engineError,
    canResume: canResumeAnalysis(analysis, engineConfig),
    startAnalysis,
    stopAnalysis,
    reload,
  };
}
