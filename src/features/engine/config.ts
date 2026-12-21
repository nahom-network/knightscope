export type PresetName = 'quick' | 'normal' | 'deep' | 'custom';

export interface EngineConfig {
  preset: PresetName;
  /** Maximum depth for interactive / live position analysis. */
  depth: number;
  /** Maximum thinking time (ms) for a live position analysis. */
  movetimeMs: number;
  /** Number of candidate lines (MultiPV) requested for live analysis and the deep review pass. */
  multipv: number;
  /** Requested Stockfish threads (only effective in the multi-threaded WASM build). */
  threads: number;
  /** UCI Skill Level (0–20). */
  skill: number;
  /** Allow the multi-threaded WASM build when the page is cross-origin isolated. */
  allowMultithread: boolean;
  /** Quick pass over every position: depth limit. */
  quickDepth: number;
  /** Quick pass over every position: time limit per position. */
  quickMovetimeMs: number;
  /** Deep pass over key positions: depth limit. */
  deepDepth: number;
  /** Deep pass over key positions: time limit per position. */
  deepMovetimeMs: number;
  /** Number of key moves that receive a second, deeper evaluation (each side of the move). */
  deepMoves: number;
}

export const ENGINE_PRESETS: Record<Exclude<PresetName, 'custom'>, Omit<EngineConfig, 'preset' | 'threads' | 'skill' | 'allowMultithread'>> = {
  quick: {
    depth: 12,
    movetimeMs: 900,
    multipv: 2,
    quickDepth: 7,
    quickMovetimeMs: 100,
    deepDepth: 11,
    deepMovetimeMs: 350,
    deepMoves: 4,
  },
  normal: {
    depth: 15,
    movetimeMs: 1600,
    multipv: 3,
    quickDepth: 9,
    quickMovetimeMs: 180,
    deepDepth: 14,
    deepMovetimeMs: 700,
    deepMoves: 6,
  },
  deep: {
    depth: 18,
    movetimeMs: 3200,
    multipv: 4,
    quickDepth: 11,
    quickMovetimeMs: 350,
    deepDepth: 17,
    deepMovetimeMs: 1400,
    deepMoves: 10,
  },
};

export const PRESET_META: Record<
  Exclude<PresetName, 'custom'>,
  { label: string; tagline: string; detail: string; time: string; depth: string; candidates: string }
> = {
  quick: {
    label: 'Quick',
    tagline: 'Fast scan',
    detail: 'A fast first pass for slow devices or rapid browsing. Great for spotting the biggest swings.',
    time: '~10–20s / game',
    depth: 'Quick 7 · Deep 11',
    candidates: '2 lines',
  },
  normal: {
    label: 'Normal',
    tagline: 'Balanced review',
    detail: 'A quick scan of every position followed by a deeper look at the key turning points.',
    time: '~25–50s / game',
    depth: 'Quick 9 · Deep 14',
    candidates: '3 lines',
  },
  deep: {
    label: 'Deep',
    tagline: 'Maximum insight',
    detail: 'Slower, more thorough analysis. Best on a desktop or when you want the most precise report.',
    time: '~1–2 min / game',
    depth: 'Quick 11 · Deep 17',
    candidates: '4 lines',
  },
};

export const DEFAULT_ENGINE_CONFIG: EngineConfig = {
  preset: 'normal',
  threads: 2,
  skill: 20,
  allowMultithread: true,
  ...ENGINE_PRESETS.normal,
};

export const ENGINE_LIMITS = {
  depth: { min: 6, max: 24 },
  movetimeMs: { min: 200, max: 8000 },
  multipv: { min: 1, max: 5 },
  threads: { min: 1, max: 8 },
  skill: { min: 0, max: 20 },
  quickDepth: { min: 5, max: 16 },
  quickMovetimeMs: { min: 50, max: 1500 },
  deepDepth: { min: 8, max: 24 },
  deepMovetimeMs: { min: 150, max: 5000 },
  deepMoves: { min: 0, max: 20 },
} as const;

export function applyPreset(preset: Exclude<PresetName, 'custom'>, current?: Partial<EngineConfig>): EngineConfig {
  return {
    ...DEFAULT_ENGINE_CONFIG,
    threads: current?.threads ?? DEFAULT_ENGINE_CONFIG.threads,
    skill: current?.skill ?? DEFAULT_ENGINE_CONFIG.skill,
    allowMultithread: current?.allowMultithread ?? DEFAULT_ENGINE_CONFIG.allowMultithread,
    preset,
    ...ENGINE_PRESETS[preset],
  };
}

export function sanitizeEngineConfig(input: Partial<EngineConfig> | null | undefined): EngineConfig {
  const base = { ...DEFAULT_ENGINE_CONFIG, ...(input ?? {}) };
  const clampInt = (value: unknown, fallback: number, min: number, max: number) => {
    const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback;
    return Math.min(max, Math.max(min, n));
  };
  const preset: PresetName =
    base.preset === 'quick' || base.preset === 'normal' || base.preset === 'deep' || base.preset === 'custom'
      ? base.preset
      : 'normal';
  return {
    preset,
    depth: clampInt(base.depth, DEFAULT_ENGINE_CONFIG.depth, ENGINE_LIMITS.depth.min, ENGINE_LIMITS.depth.max),
    movetimeMs: clampInt(base.movetimeMs, DEFAULT_ENGINE_CONFIG.movetimeMs, ENGINE_LIMITS.movetimeMs.min, ENGINE_LIMITS.movetimeMs.max),
    multipv: clampInt(base.multipv, DEFAULT_ENGINE_CONFIG.multipv, ENGINE_LIMITS.multipv.min, ENGINE_LIMITS.multipv.max),
    threads: clampInt(base.threads, DEFAULT_ENGINE_CONFIG.threads, ENGINE_LIMITS.threads.min, ENGINE_LIMITS.threads.max),
    skill: clampInt(base.skill, DEFAULT_ENGINE_CONFIG.skill, ENGINE_LIMITS.skill.min, ENGINE_LIMITS.skill.max),
    allowMultithread: Boolean(base.allowMultithread),
    quickDepth: clampInt(base.quickDepth, DEFAULT_ENGINE_CONFIG.quickDepth, ENGINE_LIMITS.quickDepth.min, ENGINE_LIMITS.quickDepth.max),
    quickMovetimeMs: clampInt(
      base.quickMovetimeMs,
      DEFAULT_ENGINE_CONFIG.quickMovetimeMs,
      ENGINE_LIMITS.quickMovetimeMs.min,
      ENGINE_LIMITS.quickMovetimeMs.max,
    ),
    deepDepth: clampInt(base.deepDepth, DEFAULT_ENGINE_CONFIG.deepDepth, ENGINE_LIMITS.deepDepth.min, ENGINE_LIMITS.deepDepth.max),
    deepMovetimeMs: clampInt(
      base.deepMovetimeMs,
      DEFAULT_ENGINE_CONFIG.deepMovetimeMs,
      ENGINE_LIMITS.deepMovetimeMs.min,
      ENGINE_LIMITS.deepMovetimeMs.max,
    ),
    deepMoves: clampInt(base.deepMoves, DEFAULT_ENGINE_CONFIG.deepMoves, ENGINE_LIMITS.deepMoves.min, ENGINE_LIMITS.deepMoves.max),
  };
}

export function isMultiThreadSupported(): boolean {
  return typeof window !== 'undefined' && window.crossOriginIsolated === true && typeof SharedArrayBuffer !== 'undefined';
}

export function availableThreads(): number {
  if (typeof navigator === 'undefined') return 1;
  const cores = navigator.hardwareConcurrency || 2;
  return Math.max(1, Math.min(8, cores));
}

export function effectiveThreads(config: Pick<EngineConfig, 'allowMultithread' | 'threads'>): { threads: number; multithread: boolean } {
  const supported = isMultiThreadSupported();
  if (!supported || !config.allowMultithread) return { threads: 1, multithread: false };
  return { threads: Math.max(1, Math.min(config.threads, availableThreads())), multithread: true };
}

export const TIME_PRESETS_MS = [400, 900, 1600, 2500, 4000];
