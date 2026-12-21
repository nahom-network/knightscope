import { cn } from '@/lib/utils';

export function KnightMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'relative inline-flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-[11px] bg-primary text-[#f6f1e6] shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_6px_14px_-6px_color-mix(in_srgb,var(--primary)_75%,transparent)]',
        className,
      )}
      aria-hidden="true"
    >
      <svg viewBox="0 0 40 40" className="size-full" fill="none">
        <path
          d="M28.6 29.6H10.9c0-5.9 3.1-9.4 7.8-11.9l-3-3.3.9-5.7 5.5 2.2 2.6-4.7 3 6.3-1.1 4.7c4 1.1 6.2 4.6 6.4 8.4l-2.3 1.7c.5.8.9 1.2 1.4 1.8-1.3.7-3 .6-4.1.3l.6.2Z"
          fill="currentColor"
        />
        <circle cx="22.2" cy="13.2" r="1.05" fill="var(--primary)" />
        <path d="M8.5 32.2h21" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
      </svg>
    </span>
  );
}

export function Logo({
  className,
  inverted = false,
  compact = false,
  markClassName,
}: {
  className?: string;
  inverted?: boolean;
  compact?: boolean;
  markClassName?: string;
}) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <KnightMark className={markClassName} />
      {!compact && (
        <span
          className={cn(
            'font-display text-[1.42rem] font-semibold leading-none tracking-[-0.035em]',
            inverted ? 'text-[#f5f0e5]' : 'text-foreground',
          )}
        >
          Knight<span className={inverted ? 'text-gold' : 'text-primary'}>Scope</span>
          <span className="ml-0.5 inline-block size-1.5 translate-y-[-0.38em] rounded-full bg-gold" aria-hidden="true" />
        </span>
      )}
    </span>
  );
}
