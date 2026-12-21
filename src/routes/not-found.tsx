import { ArrowLeft, Compass } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';

export function NotFoundPage() {
  return (
    <div className="relative mx-auto flex min-h-[68vh] max-w-2xl flex-col items-center justify-center px-4 py-20 text-center sm:px-6">
      <div className="pointer-events-none absolute inset-0 -z-10 opacity-40 [mask-image:radial-gradient(circle_at_center,black,transparent_70%)]" aria-hidden="true">
        <div
          className="h-full w-full"
          style={{
            backgroundImage:
              'linear-gradient(45deg, transparent 46%, var(--border) 46%, var(--border) 54%, transparent 54%), linear-gradient(45deg, transparent 46%, var(--border) 46%, var(--border) 54%, transparent 54%)',
            backgroundSize: '64px 64px',
            backgroundPosition: '0 0, 32px 32px',
          }}
        />
      </div>
      <span className="flex size-16 items-center justify-center rounded-[1.3rem] bg-primary/10 text-primary">
        <Compass className="size-8" />
      </span>
      <p className="mt-6 text-[0.68rem] font-bold uppercase tracking-[0.2em] text-primary">404 · Off the board</p>
      <h1 className="mt-3 font-display text-[clamp(2.4rem,6vw,4rem)] font-semibold leading-[0.98] tracking-[-0.04em]">
        This square is empty.
      </h1>
      <p className="mt-4 max-w-md text-[0.96rem] leading-relaxed text-muted-foreground">
        The page you were looking for isn’t here. Head back to the board, browse your saved games, or start a fresh analysis.
      </p>
      <div className="mt-7 flex flex-wrap justify-center gap-2">
        <Button asChild size="lg">
          <Link to="/">
            <ArrowLeft className="size-4" />
            Back to home
          </Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link to="/analyze">Analyze a game</Link>
        </Button>
        <Button asChild size="lg" variant="ghost">
          <Link to="/games">My games</Link>
        </Button>
      </div>
    </div>
  );
}
