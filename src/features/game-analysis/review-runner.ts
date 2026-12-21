import * as React from 'react';
import type { EngineConfig } from '@/features/engine/config';
import type { DownloadProgress } from '@/features/engine/types';
import { EngineAbortError } from '@/features/engine/types';
import { clearAnalysisQueue, setAnalysisQueue, type QueueEntry } from '@/lib/analysis-queue';
import { getAnalysis, getGame, markGameReviewed, saveAnalysis, type StoredAnalysis, type StoredGame } from '@/lib/storage/repository';
import { canResumeAnalysis, runGameAnalysis } from './analyze-game';
import { acquireBatchEngine, releaseBatchEngine } from './batch-engine';
import type { AnalysisProgress, AnalysisRecord } from './types';

export interface ReviewRunnerActive {
  gameId: string;
  title: string;
  progress: AnalysisProgress;
  engineDownload: DownloadProgress | null;
  engineError: string | null;
  analysis: StoredAnalysis | null;
}

export type ReviewFinishedStatus = 'complete' | 'cancelled' | 'error';

export interface ReviewRunnerLastFinished {
  gameId: string;
  title: string;
  status: ReviewFinishedStatus;
  analysis: StoredAnalysis | null;
  error?: string;
  at: number;
}

export interface ReviewRunnerState {
  active: ReviewRunnerActive | null;
  /** Batch entries waiting behind the active review. */
  queue: QueueEntry[];
  /** True when the current run was started as a batch request. */
  batch: boolean;
  batchTotal: number;
  batchCompleted: number;
  lastFinished: ReviewRunnerLastFinished | null;
}

interface RunnerJob {
  id: string;
  title: string;
  config: EngineConfig;
  /** Whether a saved partial analysis matching the config may be reused. */
  resume: boolean;
  /** Batch jobs skip games that already have a completed review. */
  skipIfComplete: boolean;
}

const INITIAL_STATE: ReviewRunnerState = {
  active: null,
  queue: [],
  batch: false,
  batchTotal: 0,
  batchCompleted: 0,
  lastFinished: null,
};

let state: ReviewRunnerState = INITIAL_STATE;
const listeners = new Set<() => void>();

function publish(patch: Partial<ReviewRunnerState>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

export function subscribeReviewRunner(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getReviewRunnerState(): ReviewRunnerState {
  return state;
}

export function useReviewRunnerState(): ReviewRunnerState {
  return React.useSyncExternalStore(subscribeReviewRunner, getReviewRunnerState, getReviewRunnerState);
}

function queueEntries(jobs: RunnerJob[]): QueueEntry[] {
  return jobs.map((job) => ({ id: job.id, title: job.title }));
}

function jobTitle(game: StoredGame): string {
  return game.moves.length === 0 ? 'Position study' : `${game.white} vs ${game.black}`;
}

let pendingJobs: RunnerJob[] = [];
let running = false;
let activeAbort: AbortController | null = null;
let activeJobId: string | null = null;

function updateActive(patch: Partial<ReviewRunnerActive>): void {
  if (!state.active) return;
  publish({ active: { ...state.active, ...patch } });
}

function initialProgress(game: StoredGame): AnalysisProgress {
  return {
    stage: 'preparing',
    current: 0,
    total: game.moves.length + 1,
    percent: 0.5,
    label: 'Preparing analysis',
    detail: 'Loading Stockfish WebAssembly…',
  };
}

async function executeJob(job: RunnerJob): Promise<void> {
  const controller = new AbortController();
  activeAbort = controller;
  activeJobId = job.id;
  publish({
    active: {
      gameId: job.id,
      title: job.title,
      progress: {
        stage: 'preparing',
        current: 0,
        total: 0,
        percent: 0.5,
        label: 'Preparing analysis',
        detail: 'Loading the saved game…',
      },
      engineDownload: null,
      engineError: null,
      analysis: null,
    },
  });

  let game: StoredGame | undefined;
  let loadedAnalysis: StoredAnalysis | undefined;
  try {
    [game, loadedAnalysis] = await Promise.all([getGame(job.id), getAnalysis(job.id)]);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not read the saved game.';
    publish({
      lastFinished: { gameId: job.id, title: job.title, status: 'error', analysis: null, error: message, at: Date.now() },
      batchCompleted: state.batchCompleted + 1,
    });
    activeAbort = null;
    activeJobId = null;
    return;
  }

  if (!game) {
    publish({
      lastFinished: { gameId: job.id, title: job.title, status: 'error', analysis: null, error: 'This game is not saved in this browser.', at: Date.now() },
      batchCompleted: state.batchCompleted + 1,
    });
    activeAbort = null;
    activeJobId = null;
    return;
  }

  if (job.skipIfComplete && loadedAnalysis?.status === 'complete') {
    await markGameReviewed(job.id, loadedAnalysis.completedAt ?? loadedAnalysis.updatedAt).catch(() => undefined);
    publish({
      lastFinished: { gameId: job.id, title: job.title, status: 'complete', analysis: loadedAnalysis, at: Date.now() },
      batchCompleted: state.batchCompleted + 1,
    });
    activeAbort = null;
    activeJobId = null;
    return;
  }

  const initial = initialProgress(game);
  const resumeRecord = job.resume && canResumeAnalysis(loadedAnalysis, job.config) ? loadedAnalysis : undefined;
  updateActive({
    progress: initial,
    engineDownload: null,
    engineError: null,
    analysis: resumeRecord ?? null,
  });

  const engine = acquireBatchEngine(job.config, {
    onDownload: (download) => {
      if (activeJobId === job.id) updateActive({ engineDownload: download });
    },
  });

  let latestCheckpoint: AnalysisRecord | null = resumeRecord ?? null;
  let lastUiAt = 0;
  let lastSaveAt = 0;
  let lastStage = '';
  let saveChain = Promise.resolve();

  const persist = (record: AnalysisRecord) => {
    saveChain = saveChain
      .then(async () => {
        await saveAnalysis({ ...record, updatedAt: Date.now() });
      })
      .catch(() => undefined);
  };

  try {
    const record = await runGameAnalysis({
      game,
      config: job.config,
      engine,
      signal: controller.signal,
      seedPositions: resumeRecord?.positions,
      onProgress: (nextProgress) => {
        if (activeJobId === job.id) updateActive({ progress: nextProgress });
      },
      onCheckpoint: (partial) => {
        latestCheckpoint = partial;
        const now = performance.now();
        const stageChanged = partial.progress.stage !== lastStage;
        if (activeJobId === job.id && (stageChanged || now - lastUiAt > 110)) {
          lastUiAt = now;
          lastStage = partial.progress.stage;
          updateActive({ progress: partial.progress, analysis: { ...partial, updatedAt: Date.now() } });
        }
        if (stageChanged || now - lastSaveAt > 1200 || partial.status !== 'running') {
          lastSaveAt = now;
          persist(partial);
        }
      },
    });
    await saveChain;
    const stored = await saveAnalysis({ ...record, updatedAt: Date.now() });
    updateActive({ progress: stored.progress, analysis: stored, engineDownload: null, engineError: null });
    publish({
      lastFinished: { gameId: job.id, title: job.title, status: 'complete', analysis: stored, at: Date.now() },
      batchCompleted: state.batchCompleted + 1,
    });
  } catch (error) {
    await saveChain;
    const partial = latestCheckpoint;
    const aborted =
      controller.signal.aborted ||
      error instanceof EngineAbortError ||
      (error instanceof Error && error.name === 'EngineAbortError');
    const message = error instanceof Error ? error.message : 'Analysis failed unexpectedly.';

    let saved: StoredAnalysis | null = partial ? { ...partial, updatedAt: Date.now() } : null;
    if (partial) {
      const next: StoredAnalysis = {
        ...partial,
        status: aborted ? 'cancelled' : 'error',
        updatedAt: Date.now(),
        ...(aborted ? {} : { error: message }),
        progress: aborted
          ? {
              ...partial.progress,
              stage: 'cancelled',
              label: 'Analysis stopped',
              detail: `${Object.keys(partial.positions).length} position evaluations were saved. You can resume with the same settings.`,
            }
          : {
              ...partial.progress,
              stage: 'error',
              label: 'Analysis failed',
              detail: message,
            },
      };
      saved = await saveAnalysis(next).catch(() => null);
      if (saved) updateActive({ progress: saved.progress, analysis: saved, engineDownload: null, engineError: aborted ? null : message });
    } else {
      updateActive({ engineDownload: null, engineError: aborted ? null : message });
    }
    publish({
      lastFinished: {
        gameId: job.id,
        title: job.title,
        status: aborted ? 'cancelled' : 'error',
        analysis: saved,
        ...(aborted ? {} : { error: message }),
        at: Date.now(),
      },
      batchCompleted: state.batchCompleted + 1,
    });
  } finally {
    if (activeJobId === job.id) {
      activeAbort = null;
      activeJobId = null;
    }
  }
}

async function runQueue(): Promise<void> {
  if (running) return;
  running = true;
  try {
    while (pendingJobs.length > 0) {
      const job = pendingJobs.shift()!;
      if (state.batch) setAnalysisQueue(queueEntries(pendingJobs));
      publish({ queue: queueEntries(pendingJobs) });
      await executeJob(job);
      if (state.active?.gameId === job.id) publish({ active: null });
      if (state.batch) setAnalysisQueue(queueEntries(pendingJobs));
    }
    if (state.batch && pendingJobs.length === 0) clearAnalysisQueue();
  } finally {
    running = false;
    activeAbort = null;
    activeJobId = null;
    releaseBatchEngine();
    if (state.active) publish({ active: null });
    if (state.batch && pendingJobs.length === 0) publish({ batch: false });
  }
}

/** Queue and immediately start a batch review that survives route changes. */
export function startBatchReviews(entries: QueueEntry[], config: EngineConfig): void {
  if (entries.length === 0) return;
  const jobs: RunnerJob[] = entries.map((entry) => ({
    id: entry.id,
    title: entry.title,
    config,
    resume: true,
    skipIfComplete: true,
  }));
  if (running) {
    pendingJobs.push(...jobs);
    publish({
      queue: queueEntries(pendingJobs),
      batch: true,
      batchTotal: state.batchTotal + jobs.length,
    });
    setAnalysisQueue(queueEntries(pendingJobs));
    return;
  }
  pendingJobs = jobs;
  publish({
    active: null,
    queue: queueEntries(pendingJobs),
    batch: true,
    batchTotal: jobs.length,
    batchCompleted: 0,
  });
  setAnalysisQueue(queueEntries(pendingJobs));
  void runQueue();
}

/** Start a single review; it keeps running in the background if the user changes pages. */
export function startSingleReview(game: StoredGame, config: EngineConfig, options: { resume?: boolean } = {}): void {
  if (state.active?.gameId === game.id) return;
  const job: RunnerJob = {
    id: game.id,
    title: jobTitle(game),
    config,
    resume: Boolean(options.resume),
    skipIfComplete: false,
  };
  if (running || pendingJobs.some((item) => item.id === game.id)) {
    pendingJobs.push(job);
    publish({ queue: queueEntries(pendingJobs) });
    return;
  }
  pendingJobs = [job];
  publish({ batch: false, batchTotal: 1, batchCompleted: 0 });
  void runQueue();
}

/** Stop the active review; in a batch this also cancels the remaining queue. */
export function stopReview(gameId?: string): void {
  if (!activeAbort) return;
  if (gameId && activeJobId !== gameId) return;
  const wasBatch = state.batch;
  activeAbort.abort();
  if (wasBatch) {
    pendingJobs = [];
    clearAnalysisQueue();
    publish({ queue: [] });
  }
}

/** Cancel the whole batch and stop the active review. */
export function cancelBatchAnalysis(): void {
  pendingJobs = [];
  clearAnalysisQueue();
  activeAbort?.abort();
  publish({ queue: [], batch: false });
}

/** Test helper: reset the module-level runner between unit tests. */
export function resetReviewRunnerForTests(): void {
  cancelBatchAnalysis();
  pendingJobs = [];
  activeAbort = null;
  activeJobId = null;
  running = false;
  state = { ...INITIAL_STATE };
  for (const listener of listeners) listener();
}
