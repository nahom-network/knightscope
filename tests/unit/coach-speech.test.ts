import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BotCoachFeedback } from '@/features/coach/bot-coach';
import { buildBotCoachSpeech, buildCoachSpeech, isSpeechSupported, speakCoachText, stopCoachSpeech } from '@/features/coach/speech';

const FEEDBACK: BotCoachFeedback = {
  classification: 'blunder',
  label: 'Blunder',
  isBad: true,
  title: 'Blunder! Qh5?',
  roast: 'Ouch! Qh5 is a blunder.',
  explanation: 'It loses a piece.',
  betterMoveSan: 'Nf3',
  betterMoveUci: 'g1f3',
  sequenceSan: ['Nf3', 'Nc6'],
  sequenceText: '1. Nf3 Nc6',
  whatIf: 'If you had played Nf3 instead, the game would be better.',
  evalBefore: { cp: 20, mate: null },
  evalAfter: { cp: -300, mate: null },
  evalBeforeText: '+0.20',
  evalAfterText: '-3.00',
  mateIn: null,
  endsInMate: false,
};

function mockSpeech() {
  const spoken: Array<{ text: string; voice?: SpeechSynthesisVoice | null; lang: string }> = [];
  const voices = [
    { name: 'Google US English', lang: 'en-US' } as SpeechSynthesisVoice,
    { name: 'Some Other Voice', lang: 'fr-FR' } as SpeechSynthesisVoice,
  ];
  class MockUtterance {
    text: string;
    lang = '';
    rate = 1;
    pitch = 1;
    volume = 1;
    voice: SpeechSynthesisVoice | null = null;
    onend: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor(text: string) {
      this.text = text;
    }
  }
  const synth = {
    cancel: vi.fn(),
    resume: vi.fn(),
    getVoices: vi.fn(() => voices),
    speak: vi.fn((utterance: MockUtterance) => {
      spoken.push({ text: utterance.text, voice: utterance.voice, lang: utterance.lang });
    }),
  };
  vi.stubGlobal('speechSynthesis', synth);
  vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance);
  return { synth, spoken };
}

describe('coach speech', () => {
  afterEach(() => {
    stopCoachSpeech();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('builds speech that includes the roast, better future line and missed move', () => {
    const text = buildBotCoachSpeech(FEEDBACK);
    expect(text).toContain('Blunder! Qh5?');
    expect(text).toContain('Ouch! Qh5 is a blunder.');
    expect(text).toContain('If you had played Nf3 instead');
    expect(text).toContain('The move you missed was Nf3.');
  });

  it('builds lesson speech with optional revealed answer', () => {
    const lesson = {
      tone: 'lesson' as const,
      badge: 'Start here',
      moveClass: null,
      title: 'Opening plan',
      concept: 'Opening principles',
      summary: 'Control the centre.',
      cues: ['Develop your pieces.'],
      question: 'What are the goals?',
      answer: 'Centre, development, king safety.',
      nextStep: 'Make a move.',
    };
    expect(buildCoachSpeech(lesson)).not.toContain('Centre, development');
    expect(buildCoachSpeech(lesson, { includeAnswer: true })).toContain('Centre, development');
  });

  it('speaks through the browser speechSynthesis API with an English voice', () => {
    vi.useFakeTimers();
    const { synth, spoken } = mockSpeech();
    expect(isSpeechSupported()).toBe(true);
    expect(speakCoachText('Hello from the coach')).toBe(true);
    vi.advanceTimersByTime(60);
    expect(synth.cancel).toHaveBeenCalled();
    expect(synth.speak).toHaveBeenCalledTimes(1);
    expect(spoken[0]?.text).toBe('Hello from the coach');
    expect(spoken[0]?.lang).toBe('en-US');
    expect(spoken[0]?.voice?.name).toBe('Google US English');
  });

  it('stops pending and active speech', () => {
    vi.useFakeTimers();
    const { synth } = mockSpeech();
    speakCoachText('First');
    stopCoachSpeech();
    vi.advanceTimersByTime(60);
    expect(synth.speak).not.toHaveBeenCalled();
    expect(synth.cancel).toHaveBeenCalled();
  });

  it('returns false when speech synthesis is unavailable', () => {
    vi.unstubAllGlobals();
    expect(isSpeechSupported()).toBe(false);
    expect(speakCoachText('No voice')).toBe(false);
  });
});
