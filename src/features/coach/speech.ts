import type { CoachLesson } from './coach';

export function isSpeechSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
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

export function speakCoachText(text: string, options: { onEnd?: () => void } = {}): boolean {
  if (!isSpeechSupported()) return false;
  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-US';
    utterance.rate = 1;
    utterance.pitch = 1.05;
    const finish = () => options.onEnd?.();
    utterance.onend = finish;
    utterance.onerror = finish;
    synth.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function stopCoachSpeech(): void {
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Speech synthesis can be unavailable in restricted browsers.
  }
}
