import { CheckCircle2, CircleStop, Eye, EyeOff, GraduationCap, Lightbulb, Target, Trophy, Volume2 } from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router';
import { MoveClassIcon } from '@/components/analysis/move-class-icon';
import { Button } from '@/components/ui/button';
import type { CoachGameNotes, CoachLesson, CoachTone } from '@/features/coach/coach';
import { buildCoachSpeech, isSpeechSupported, primeCoachSpeech, speakCoachText, stopCoachSpeech } from '@/features/coach/speech';
import { cn } from '@/lib/utils';

const TONE_STYLES: Record<CoachTone, { chip: string; panel: string; icon: string }> = {
  lesson: {
    chip: 'border-primary/25 bg-primary/10 text-primary',
    panel: 'border-primary/25 bg-primary/[0.035]',
    icon: 'bg-primary/10 text-primary',
  },
  positive: {
    chip: 'border-emerald-600/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    panel: 'border-emerald-600/20 bg-emerald-500/[0.035]',
    icon: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
  },
  neutral: {
    chip: 'border-border bg-secondary text-muted-foreground',
    panel: 'border-border/80 bg-card',
    icon: 'bg-secondary text-muted-foreground',
  },
  caution: {
    chip: 'border-amber-500/30 bg-amber-400/14 text-amber-800 dark:text-amber-200',
    panel: 'border-amber-500/25 bg-amber-400/[0.045]',
    icon: 'bg-amber-400/16 text-amber-800 dark:text-amber-200',
  },
  critical: {
    chip: 'border-destructive/25 bg-destructive/10 text-destructive',
    panel: 'border-destructive/25 bg-destructive/[0.035]',
    icon: 'bg-destructive/10 text-destructive',
  },
};

export function CoachPanel({
  lesson,
  practiceHref,
  voiceEnabled = false,
  className,
}: {
  lesson: CoachLesson;
  practiceHref?: string;
  /** Automatically read new lessons aloud when the user has coach voice enabled. */
  voiceEnabled?: boolean;
  className?: string;
}) {
  const [revealed, setRevealed] = React.useState(false);
  const [speaking, setSpeaking] = React.useState(false);
  const speechSupported = React.useMemo(() => isSpeechSupported(), []);
  const tone = TONE_STYLES[lesson.tone];

  React.useEffect(() => {
    primeCoachSpeech();
  }, []);

  React.useEffect(() => {
    setRevealed(false);
    setSpeaking(false);
    stopCoachSpeech();
    if (!voiceEnabled || !speechSupported) return;
    const timer = window.setTimeout(() => {
      const ok = speakCoachText(buildCoachSpeech(lesson), { onEnd: () => setSpeaking(false) });
      if (ok) setSpeaking(true);
    }, 80);
    return () => {
      window.clearTimeout(timer);
      stopCoachSpeech();
    };
    // Re-speak when the selected move or the lesson message changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson.title, lesson.summary, lesson.question, voiceEnabled, speechSupported]);

  const hasAnswer = Boolean(lesson.answer);

  const toggleSpeech = () => {
    if (speaking) {
      stopCoachSpeech();
      setSpeaking(false);
      return;
    }
    const ok = speakCoachText(buildCoachSpeech(lesson, { includeAnswer: revealed }), {
      onEnd: () => setSpeaking(false),
    });
    if (ok) setSpeaking(true);
    else setSpeaking(false);
  };

  return (
    <section
      className={cn('rounded-2xl border p-4 shadow-soft sm:p-5', tone.panel, className)}
      aria-label="Coach lesson"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-xl', tone.icon)}>
            <GraduationCap className="size-4.5" />
          </span>
          <div>
            <p className="text-[0.62rem] font-bold uppercase tracking-[0.16em] text-muted-foreground">Coach mode</p>
            <h3 className="mt-0.5 font-display text-[1.15rem] font-semibold leading-tight tracking-tight">{lesson.title}</h3>
          </div>
        </div>
        <span className={cn('inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[0.62rem] font-bold uppercase tracking-[0.08em]', tone.chip)}>
          {lesson.moveClass ? <MoveClassIcon classification={lesson.moveClass} className="size-3.5" /> : <GraduationCap className="size-3.5" />}
          {lesson.badge}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="rounded-full border border-border/70 bg-card/80 px-2.5 py-0.5 text-[0.64rem] font-bold uppercase tracking-[0.1em] text-muted-foreground">
          {lesson.concept}
        </span>
        {speechSupported ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={toggleSpeech}
            aria-pressed={speaking}
            className="h-7 rounded-full bg-card px-2.5 text-[0.66rem]"
          >
            {speaking ? <CircleStop className="size-3.5" /> : <Volume2 className="size-3.5" />}
            {speaking ? 'Stop coach' : 'Listen to coach'}
          </Button>
        ) : (
          <span className="text-[0.62rem] font-semibold text-muted-foreground">Voice unavailable in this browser</span>
        )}
      </div>

      <p className="mt-3 text-[0.82rem] leading-relaxed text-muted-foreground">{lesson.summary}</p>

      <div className="mt-4">
        <h4 className="text-[0.64rem] font-bold uppercase tracking-[0.14em] text-muted-foreground">What to notice</h4>
        <ul className="mt-2 space-y-2" aria-label="What to notice">
          {lesson.cues.map((cue) => (
            <li key={cue} className="flex items-start gap-2 text-[0.78rem] leading-relaxed text-foreground/85">
              <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-primary" />
              <span>{cue}</span>
            </li>
          ))}
        </ul>
      </div>

      {lesson.question && (
        <div className="mt-4 rounded-xl border border-border/70 bg-card/85 px-3.5 py-3">
          <p className="flex items-start gap-2 text-[0.8rem] font-semibold leading-relaxed text-foreground">
            <Lightbulb className="mt-0.5 size-3.5 shrink-0 text-gold" />
            {lesson.question}
          </p>
          {hasAnswer && (
            <>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setRevealed((value) => !value)}
                  aria-expanded={revealed}
                  className="h-8 bg-card"
                >
                  {revealed ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                  {revealed ? 'Hide coach’s answer' : 'Reveal coach’s answer'}
                </Button>
              </div>
              {revealed && (
                <p className="mt-2.5 rounded-lg border border-primary/20 bg-primary/[0.06] px-3 py-2.5 text-[0.78rem] leading-relaxed text-foreground/85">
                  {lesson.answer}
                </p>
              )}
            </>
          )}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
        <p className="flex items-start gap-2 text-[0.74rem] leading-relaxed text-muted-foreground">
          <Target className="mt-0.5 size-3.5 shrink-0 text-primary" />
          <span>
            <span className="font-semibold text-foreground">Next step: </span>
            {lesson.nextStep}
          </span>
        </p>
        {practiceHref && (
          <Button asChild variant="outline" size="sm" className="h-8 shrink-0 bg-card">
            <Link to={practiceHref}>Practice this idea</Link>
          </Button>
        )}
      </div>
    </section>
  );
}

export function CoachGameNotesCard({ notes, className }: { notes: CoachGameNotes; className?: string }) {
  const items = [
    { icon: GraduationCap, ...notes.opening },
    { icon: Trophy, ...notes.strength },
    { icon: Target, ...notes.focus },
  ];
  return (
    <section className={cn('rounded-[1.5rem] border border-border/80 bg-card p-4 shadow-soft sm:p-5', className)} aria-label="Coach game notes">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[0.64rem] font-bold uppercase tracking-[0.16em] text-primary">Coach mode</p>
          <h3 className="mt-0.5 font-display text-xl font-semibold tracking-tight">Your game notebook</h3>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/8 px-2.5 py-1 text-[0.64rem] font-bold text-primary">
          <GraduationCap className="size-3.5" />
          Three things to remember
        </span>
      </div>
      <div className="mt-4 grid gap-3 md:grid-cols-3">
        {items.map((item) => (
          <article key={item.title} className="rounded-2xl border border-border/70 bg-elevated/50 p-3.5">
            <p className="flex items-center gap-2 text-[0.74rem] font-bold text-foreground">
              <item.icon className="size-3.5 text-primary" />
              {item.title}
            </p>
            <p className="mt-2 text-[0.76rem] leading-relaxed text-muted-foreground">{item.body}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
