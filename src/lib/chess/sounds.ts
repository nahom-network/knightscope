import { Chess } from 'chess.js';

export type MoveSound = 'move' | 'capture' | 'castle' | 'check' | 'promote' | 'checkmate' | 'end';

export interface SoundMove {
  from: string;
  to: string;
  promotion?: string;
}

/** Classify a legal move into the familiar chess-site sound categories. */
export function classifyMoveSound(fenBefore: string, move: SoundMove): MoveSound {
  try {
    const chess = new Chess(fenBefore);
    const piece = chess.get(move.from as Parameters<Chess['get']>[0]);
    const applied = chess.move({
      from: move.from,
      to: move.to,
      ...(move.promotion ? { promotion: move.promotion } : {}),
    });
    if (!applied) return 'move';
    if (chess.isCheckmate()) return 'checkmate';
    if (applied.promotion || move.promotion) return 'promote';
    if (piece?.type === 'k' && Math.abs(move.from.charCodeAt(0) - move.to.charCodeAt(0)) === 2) return 'castle';
    if (chess.inCheck()) return 'check';
    if (applied.captured) return 'capture';
    return 'move';
  } catch {
    return 'move';
  }
}

type AudioContextCtor = typeof AudioContext;

let audioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (audioContext) return audioContext;
  const scope = window as Window & { webkitAudioContext?: AudioContextCtor };
  const Ctor = window.AudioContext ?? scope.webkitAudioContext;
  if (!Ctor) return null;
  try {
    audioContext = new Ctor();
    return audioContext;
  } catch {
    return null;
  }
}

function tone(
  ctx: AudioContext,
  {
    frequency,
    start = 0,
    duration = 0.12,
    gain = 0.08,
    type = 'sine',
    endFrequency,
  }: {
    frequency: number;
    start?: number;
    duration?: number;
    gain?: number;
    type?: OscillatorType;
    endFrequency?: number;
  },
) {
  const now = ctx.currentTime + start;
  const oscillator = ctx.createOscillator();
  const envelope = ctx.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, now);
  if (endFrequency) oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), now + duration);
  envelope.gain.setValueAtTime(0.0001, now);
  envelope.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), now + 0.008);
  envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  oscillator.connect(envelope);
  envelope.connect(ctx.destination);
  oscillator.start(now);
  oscillator.stop(now + duration + 0.02);
}

function noiseClick(
  ctx: AudioContext,
  { start = 0, duration = 0.06, gain = 0.05, cutoff = 1800 }: { start?: number; duration?: number; gain?: number; cutoff?: number } = {},
) {
  const sampleRate = ctx.sampleRate;
  const frameCount = Math.max(1, Math.floor(sampleRate * duration));
  const buffer = ctx.createBuffer(1, frameCount, sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frameCount; i += 1) {
    const decay = 1 - i / frameCount;
    data[i] = (Math.random() * 2 - 1) * decay * decay;
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = cutoff;
  const envelope = ctx.createGain();
  envelope.gain.value = gain;
  source.connect(filter);
  filter.connect(envelope);
  envelope.connect(ctx.destination);
  source.start(ctx.currentTime + start);
}

function playWoodClick(ctx: AudioContext, strength: number, start = 0) {
  noiseClick(ctx, { start, duration: 0.055 + strength * 0.02, gain: 0.045 + strength * 0.02, cutoff: 1500 + strength * 600 });
  tone(ctx, { frequency: 190 - strength * 35, endFrequency: 95 - strength * 15, start, duration: 0.09 + strength * 0.03, gain: 0.055 + strength * 0.025, type: 'triangle' });
}

/** Play a short synthesized chess move sound. Audio is created lazily after a user gesture. */
export function playMoveSound(fenBefore: string, move: SoundMove, enabled = true): MoveSound | null {
  if (!enabled) return null;
  const ctx = getAudioContext();
  if (!ctx) return null;
  try {
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    const sound = classifyMoveSound(fenBefore, move);
    switch (sound) {
      case 'capture':
        playWoodClick(ctx, 1.4);
        tone(ctx, { frequency: 120, endFrequency: 70, duration: 0.16, gain: 0.085, type: 'triangle' });
        break;
      case 'castle':
        playWoodClick(ctx, 0.7, 0);
        playWoodClick(ctx, 0.8, 0.09);
        break;
      case 'check':
        playWoodClick(ctx, 0.9);
        tone(ctx, { frequency: 880, duration: 0.16, gain: 0.045, type: 'sine', start: 0.04 });
        tone(ctx, { frequency: 1175, duration: 0.2, gain: 0.035, type: 'sine', start: 0.11 });
        break;
      case 'promote':
        playWoodClick(ctx, 0.8);
        [523.25, 659.25, 783.99].forEach((frequency, index) => {
          tone(ctx, { frequency, duration: 0.16, gain: 0.04, type: 'sine', start: 0.06 + index * 0.07 });
        });
        break;
      case 'checkmate':
        playWoodClick(ctx, 1.2);
        [523.25, 415.3, 329.63].forEach((frequency, index) => {
          tone(ctx, { frequency, duration: 0.3, gain: 0.05, type: 'triangle', start: 0.08 + index * 0.13 });
        });
        break;
      case 'end':
        [392, 523.25].forEach((frequency, index) => {
          tone(ctx, { frequency, duration: 0.3, gain: 0.04, type: 'sine', start: index * 0.12 });
        });
        break;
      case 'move':
      default:
        playWoodClick(ctx, 0.5);
        break;
    }
    return sound;
  } catch {
    return null;
  }
}

/** Reset the lazily-created AudioContext (tests / hot reload). */
export function resetMoveSoundAudio(): void {
  if (audioContext) {
    void audioContext.close().catch(() => undefined);
    audioContext = null;
  }
}
