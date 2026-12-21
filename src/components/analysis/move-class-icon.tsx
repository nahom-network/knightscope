import {
  Check,
  CheckCheck,
  CircleAlert,
  Flame,
  Lightbulb,
  Lock,
  OctagonX,
  ScanSearch,
  Sparkles,
  Star,
  TriangleAlert,
  Trophy,
  type LucideIcon,
} from 'lucide-react';
import type { MoveClass } from '@/features/game-analysis/types';
import { cn } from '@/lib/utils';

export const MOVE_CLASS_ICONS: Record<MoveClass, LucideIcon> = {
  brilliant: Sparkles,
  great: Flame,
  best: Star,
  excellent: CheckCheck,
  good: Check,
  inaccuracy: TriangleAlert,
  mistake: ScanSearch,
  blunder: OctagonX,
  missed_win: Trophy,
  missed_opportunity: Lightbulb,
  forced: Lock,
};

export const MOVE_CLASS_ICON_LABELS: Record<MoveClass, string> = {
  brilliant: 'Brilliant move',
  great: 'Great move',
  best: 'Best move',
  excellent: 'Excellent move',
  good: 'Good move',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  blunder: 'Blunder',
  missed_win: 'Missed win',
  missed_opportunity: 'Missed opportunity',
  forced: 'Forced move',
};

export function MoveClassIcon({
  classification,
  className,
  title,
}: {
  classification: MoveClass;
  className?: string;
  title?: string;
}) {
  const Icon = MOVE_CLASS_ICONS[classification] ?? CircleAlert;
  return (
    <Icon
      className={cn('shrink-0', className)}
      aria-hidden={title ? undefined : true}
      aria-label={title ? (title || MOVE_CLASS_ICON_LABELS[classification]) : undefined}
    />
  );
}
