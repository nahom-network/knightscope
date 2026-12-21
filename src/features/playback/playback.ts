export interface PlaybackSpeedOption {
  value: number;
  label: string;
  name: string;
  delayMs: number;
}

/**
 * Autoplay timing for "Play through the game".
 * The original fixed 760 ms felt rushed, so 1× is now a calm 1.2 s per move
 * and slower speeds are available for studying a game.
 */
export const PLAYBACK_SPEEDS: readonly PlaybackSpeedOption[] = [
  { value: 0.5, label: '0.5×', name: 'Slow', delayMs: 2000 },
  { value: 1, label: '1×', name: 'Normal', delayMs: 1200 },
  { value: 1.5, label: '1.5×', name: 'Fast', delayMs: 800 },
  { value: 2, label: '2×', name: 'Very fast', delayMs: 500 },
] as const;

export const DEFAULT_PLAYBACK_SPEED = 1;

export function sanitizePlaybackSpeed(value: unknown): number {
  const numeric = typeof value === 'number' ? value : Number(value);
  return PLAYBACK_SPEEDS.some((option) => option.value === numeric) ? numeric : DEFAULT_PLAYBACK_SPEED;
}

export function playbackDelayMs(speed: unknown): number {
  const safe = sanitizePlaybackSpeed(speed);
  return PLAYBACK_SPEEDS.find((option) => option.value === safe)?.delayMs ?? 1200;
}

export function playbackSpeedLabel(speed: unknown): string {
  const safe = sanitizePlaybackSpeed(speed);
  const option = PLAYBACK_SPEEDS.find((item) => item.value === safe);
  return option ? `${option.label} · ${option.name}` : '1× · Normal';
}
