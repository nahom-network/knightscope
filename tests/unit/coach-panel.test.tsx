import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CoachGameNotesCard, CoachPanel } from '@/components/analysis/coach-panel';
import type { CoachLesson } from '@/features/coach/coach';

const LESSON: CoachLesson = {
  tone: 'critical',
  badge: 'Blunder',
  moveClass: 'blunder',
  title: 'Let’s learn from Qh5',
  concept: 'Calculation & blunder check',
  summary: 'Qh5 is classified as blunder.',
  cues: ['The move gives check, so the opponent must respond.'],
  question: 'Can you find White’s stronger move instead of Qh5?',
  answer: 'Nf3 was the stronger choice.',
  nextStep: 'Try the same position in Practice Your Mistakes.',
};

describe('CoachPanel', () => {
  it('shows the lesson and hides the answer until the learner reveals it', () => {
    render(<CoachPanel lesson={LESSON} />);
    expect(screen.getByRole('region', { name: 'Coach lesson' })).toBeInTheDocument();
    expect(screen.getByText('Let’s learn from Qh5')).toBeInTheDocument();
    expect(screen.getByText(/What to notice/i)).toBeInTheDocument();
    expect(screen.getByText(LESSON.question!)).toBeInTheDocument();
    expect(screen.queryByText(LESSON.answer!)).not.toBeInTheDocument();

    const reveal = screen.getByRole('button', { name: /Reveal coach’s answer/i });
    fireEvent.click(reveal);
    expect(screen.getByText(LESSON.answer!)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Hide coach’s answer/i }));
    expect(screen.queryByText(LESSON.answer!)).not.toBeInTheDocument();
  });

  it('renders the three coach game notes', () => {
    render(
      <CoachGameNotesCard
        notes={{
          opening: { title: 'Opening lesson', body: 'C20 opening body' },
          strength: { title: 'What went well', body: 'White played well' },
          focus: { title: 'Focus for next game', body: 'Watch your king' },
        }}
      />,
    );
    expect(screen.getByRole('region', { name: 'Coach game notes' })).toBeInTheDocument();
    expect(screen.getByText('C20 opening body')).toBeInTheDocument();
    expect(screen.getByText('White played well')).toBeInTheDocument();
    expect(screen.getByText('Watch your king')).toBeInTheDocument();
  });
});
