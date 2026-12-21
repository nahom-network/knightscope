import { cn } from '@/lib/utils';

export function PlayerBar({
  name,
  rating,
  color,
  active,
  className,
}: {
  name: string;
  rating?: number;
  color: 'w' | 'b';
  active?: boolean;
  className?: string;
}) {
  const initial = (name || (color === 'w' ? 'White' : 'Black')).trim().charAt(0).toUpperCase();
  return (
    <div className={cn('flex h-9 items-center justify-between gap-2 sm:h-10', className)}>
      <div className="flex min-w-0 items-center gap-2">
        <span
          className={cn(
            'flex size-6 shrink-0 items-center justify-center rounded-lg border text-[0.62rem] font-extrabold sm:size-7',
            color === 'w' ? 'border-black/10 bg-[#f6f1e6] text-[#1a2a22]' : 'border-white/10 bg-[#17241e] text-[#f6f1e6]',
          )}
          aria-hidden="true"
        >
          {initial}
        </span>
        <span className="truncate text-[0.82rem] font-bold text-foreground sm:text-[0.86rem]">{name || (color === 'w' ? 'White' : 'Black')}</span>
        {rating !== undefined && (
          <span className="shrink-0 rounded-md bg-secondary px-1.5 py-0.5 font-mono text-[0.65rem] font-bold text-muted-foreground">{rating}</span>
        )}
      </div>
      {active && (
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-primary/10 px-2 py-0.5 text-[0.6rem] font-bold uppercase tracking-[0.1em] text-primary">
          <span className="size-1.5 rounded-full bg-primary" />
          To move
        </span>
      )}
    </div>
  );
}
