import type { BotCoachFeedback } from './bot-coach';
import type { CoachLesson } from './coach';

let speechToken = 0;
let pendingTimer: number | null = null;

export function isSpeechSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

/** Ask the browser to populate its voice list early (Chrome loads voices asynchronously). */
export function primeCoachSpeech(): void {
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.getVoices();
  } catch {
    // Speech synthesis can be unavailable in restricted browsers.
  }
}

function pickEnglishVoice(): SpeechSynthesisVoice | null {
  if (!isSpeechSupported()) return null;
  try {
    const voices = window.speechSynthesis.getVoices();
    if (voices.length === 0) return null;
    const english = voices.filter((voice) => /^en([-_]|$)/i.test(voice.lang));
    const preferredNames = /google us english|microsoft (aria|jenny|guy|zira|david)|samantha|daniel|alex|karen|moira/i;
    return (
      english.find((voice) => /en-US/i.test(voice.lang) && preferredNames.test(voice.name)) ??
      english.find((voice) => /en-US/i.test(voice.lang)) ??
      english.find((voice) => /en-GB/i.test(voice.lang)) ??
      english[0] ??
      null
    );
  } catch {
    return null;
  }
}

export function buildCoachSpeech(lesson: CoachLesson, options: { includeAnswer?: boolean } = {}): string {
  const parts = [
    lesson.title,
    lesson.summary,
    ...lesson.cues,
    lesson.question ?? '',
    options.includeAnswer && lesson.answer ? lesson.answer : '',
    lesson.nextStep ? `Next step: ${lesson.nextStep}` : '',
  ];
  return parts
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' ');
}

export function buildBotCoachSpeech(feedback: BotCoachFeedback): string {
  const parts = [
    feedback.title,
    feedback.roast,
    feedback.whatIf,
    feedback.isBad && feedback.betterMoveSan ? `The move you missed was ${feedback.betterMoveSan}.` : '',
    feedback.isBad ? '' : feedback.explanation,
  ];
  return parts
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' ');
}

export function speakCoachText(text: string, options: { onEnd?: () => void } = {}): boolean {
  if (!isSpeechSupported()) return false;
  const cleaned = text.trim();
  if (!cleaned) return false;
  try {
    const synth = window.speechSynthesis;
    const token = ++speechToken;
    if (pendingTimer !== null) {
      window.clearTimeout(pendingTimer);
      pendingTimer = null;
    }
    synth.cancel();
    try {
      synth.resume();
    } catch {
      // resume() is not implemented in every browser.
    }
    primeCoachSpeech();
    const utterance = new SpeechSynthesisUtterance(cleaned);
    const voice = pickEnglishVoice();
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    } else {
      utterance.lang = 'en-US';
    }
    utterance.rate = 1;
    utterance.pitch = 1.05;
    utterance.volume = 1;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      options.onEnd?.();
    };
    utterance.onend = finish;
    utterance.onerror = finish;
    // Chrome sometimes drops an utterance queued in the same tick as cancel().
    pendingTimer = window.setTimeout(() => {
      pendingTimer = null;
      if (token !== speechToken) {
        finish();
        return;
      }
      try {
        synth.resume();
        synth.speak(utterance);
      } catch {
        finish();
      }
    }, 45);
    return true;
  } catch {
    return false;
  }
}

export function stopCoachSpeech(): void {
  speechToken += 1;
  if (typeof window !== 'undefined' && pendingTimer !== null) {
    window.clearTimeout(pendingTimer);
    pendingTimer = null;
  }
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Speech synthesis can be unavailable in restricted browsers.
  }
}
