import { describe, expect, it } from 'vitest';
import { DEFAULT_PLAYBACK_SPEED, PLAYBACK_SPEEDS, playbackDelayMs, playbackSpeedLabel, sanitizePlaybackSpeed } from '@/features/playback/playback';
import { START_FEN } from '@/lib/chess/fen';
import { classifyMoveSound, playMoveSound, resetMoveSoundAudio } from '@/lib/chess/sounds';

describe('playback speed', () => {
  it('slows down the default autoplay compared with the old fixed 760ms and exposes a range of speeds', () => {
    expect(DEFAULT_PLAYBACK_SPEED).toBe(1);
    expect(playbackDelayMs(DEFAULT_PLAYBACK_SPEED)).toBeGreaterThan(760);
    expect(playbackDelayMs(0.5)).toBeGreaterThan(playbackDelayMs(1));
    expect(playbackDelayMs(2)).toBeLessThan(playbackDelayMs(1));
    expect(PLAYBACK_SPEEDS.map((speed) => speed.value)).toEqual([0.5, 1, 1.5, 2]);
  });

  it('sanitizes unsupported values back to the default and labels them', () => {
    expect(sanitizePlaybackSpeed(0.5)).toBe(0.5);
    expect(sanitizePlaybackSpeed('1.5')).toBe(1.5);
    expect(sanitizePlaybackSpeed(99)).toBe(DEFAULT_PLAYBACK_SPEED);
    expect(sanitizePlaybackSpeed(undefined)).toBe(DEFAULT_PLAYBACK_SPEED);
    expect(playbackSpeedLabel(0.5)).toContain('Slow');
    expect(playbackSpeedLabel('nonsense')).toContain('Normal');
  });
});

describe('chess move sounds', () => {
  it('classifies quiet moves, captures, castling and checks', () => {
    expect(classifyMoveSound(START_FEN, { from: 'e2', to: 'e4' })).toBe('move');
    expect(classifyMoveSound('rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', { from: 'e4', to: 'd5' })).toBe('capture');
    expect(classifyMoveSound('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', { from: 'e1', to: 'g1' })).toBe('castle');
    expect(classifyMoveSound('4k3/8/8/8/8/8/4Q3/4K3 w - - 0 1', { from: 'e2', to: 'e7' })).toBe('check');
  });

  it('classifies promotion and checkmate before simpler categories', () => {
    expect(classifyMoveSound('4k3/P7/8/8/8/8/8/4K3 w - - 0 1', { from: 'a7', to: 'a8', promotion: 'q' })).toBe('promote');
    expect(classifyMoveSound('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', { from: 'd1', to: 'd8' })).toBe('checkmate');
  });

  it('never throws for invalid positions and respects the mute setting', () => {
    expect(classifyMoveSound('not-a-fen', { from: 'e2', to: 'e4' })).toBe('move');
    expect(playMoveSound(START_FEN, { from: 'e2', to: 'e4' }, false)).toBeNull();
    resetMoveSoundAudio();
  });
});
