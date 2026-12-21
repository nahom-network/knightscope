import * as React from 'react';
import {
  applyPreset,
  DEFAULT_ENGINE_CONFIG,
  sanitizeEngineConfig,
  type EngineConfig,
  type PresetName,
} from '@/features/engine/config';
import { DEFAULT_PLAYBACK_SPEED, sanitizePlaybackSpeed } from '@/features/playback/playback';

export type BoardTheme = 'forest' | 'walnut' | 'slate' | 'midnight';

export interface Preferences {
  boardTheme: BoardTheme;
  showCoordinates: boolean;
  autoAnalyze: boolean;
  showEngineHints: boolean;
  playbackSpeed: number;
  soundEnabled: boolean;
  coachMode: boolean;
  coachVoice: boolean;
}

export const DEFAULT_PREFERENCES: Preferences = {
  boardTheme: 'forest',
  showCoordinates: true,
  autoAnalyze: true,
  showEngineHints: true,
  playbackSpeed: DEFAULT_PLAYBACK_SPEED,
  soundEnabled: true,
  coachMode: false,
  coachVoice: true,
};

const STORAGE_KEY = 'knightscope:settings:v1';

interface StoredSettings {
  engine?: Partial<EngineConfig>;
  preferences?: Partial<Preferences>;
}

interface SettingsContextValue {
  engine: EngineConfig;
  preferences: Preferences;
  selectPreset: (preset: Exclude<PresetName, 'custom'>) => void;
  updateEngine: (patch: Partial<EngineConfig>) => void;
  resetEngine: () => void;
  updatePreferences: (patch: Partial<Preferences>) => void;
  resetPreferences: () => void;
}

const SettingsContext = React.createContext<SettingsContextValue | null>(null);

function loadStored(): StoredSettings {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as StoredSettings;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function sanitizePreferences(input: Partial<Preferences> | undefined): Preferences {
  const merged = { ...DEFAULT_PREFERENCES, ...(input ?? {}) };
  const boardTheme: BoardTheme = ['forest', 'walnut', 'slate', 'midnight'].includes(merged.boardTheme)
    ? merged.boardTheme
    : 'forest';
  return {
    boardTheme,
    showCoordinates: Boolean(merged.showCoordinates),
    autoAnalyze: Boolean(merged.autoAnalyze),
    showEngineHints: Boolean(merged.showEngineHints),
    playbackSpeed: sanitizePlaybackSpeed(merged.playbackSpeed),
    soundEnabled: merged.soundEnabled !== false,
    coachMode: Boolean(merged.coachMode),
    coachVoice: merged.coachVoice !== false,
  };
}

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const initial = React.useMemo(() => loadStored(), []);
  const [engine, setEngine] = React.useState<EngineConfig>(() =>
    sanitizeEngineConfig({ ...DEFAULT_ENGINE_CONFIG, ...(initial.engine ?? {}) }),
  );
  const [preferences, setPreferences] = React.useState<Preferences>(() => sanitizePreferences(initial.preferences));

  React.useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ engine, preferences }));
    } catch {
      // Storage can be unavailable in private modes; settings still work for the session.
    }
  }, [engine, preferences]);

  React.useEffect(() => {
    document.documentElement.dataset.boardTheme = preferences.boardTheme;
  }, [preferences.boardTheme]);

  const selectPreset = React.useCallback((preset: Exclude<PresetName, 'custom'>) => {
    setEngine((current) => applyPreset(preset, current));
  }, []);

  const updateEngine = React.useCallback((patch: Partial<EngineConfig>) => {
    setEngine((current) => sanitizeEngineConfig({ ...current, ...patch, preset: patch.preset ?? 'custom' }));
  }, []);

  const resetEngine = React.useCallback(() => {
    setEngine({ ...DEFAULT_ENGINE_CONFIG });
  }, []);

  const updatePreferences = React.useCallback((patch: Partial<Preferences>) => {
    setPreferences((current) => sanitizePreferences({ ...current, ...patch }));
  }, []);

  const resetPreferences = React.useCallback(() => {
    setPreferences({ ...DEFAULT_PREFERENCES });
  }, []);

  const value = React.useMemo<SettingsContextValue>(
    () => ({
      engine,
      preferences,
      selectPreset,
      updateEngine,
      resetEngine,
      updatePreferences,
      resetPreferences,
    }),
    [engine, preferences, selectPreset, updateEngine, resetEngine, updatePreferences, resetPreferences],
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const ctx = React.useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used inside SettingsProvider');
  return ctx;
}
