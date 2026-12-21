import { Menu, Play, Settings2 } from 'lucide-react';
import * as React from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { Logo } from '@/components/brand/logo';
import { ThemeToggle } from '@/components/theme/theme-toggle';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  { label: 'Analyze', to: '/analyze', type: 'route' as const },
  { label: 'Coach', to: '/coach', type: 'route' as const },
  { label: 'My games', to: '/games', type: 'route' as const },
  { label: 'How it works', to: '/#how-it-works', type: 'hash' as const },
  { label: 'Privacy', to: '/#privacy', type: 'hash' as const },
];

export function SiteHeader() {
  const location = useLocation();
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [scrolled, setScrolled] = React.useState(false);
  const isHome = location.pathname === '/';

  React.useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  React.useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname, location.search]);

  return (
    <>
      <header
        className={cn(
          'sticky top-0 z-40 w-full border-b transition-all duration-300',
          scrolled || !isHome
            ? 'border-border/80 bg-background/88 shadow-[0_8px_28px_-24px_rgba(12,30,22,0.45)] backdrop-blur-xl'
            : 'border-transparent bg-background/70 backdrop-blur-md',
        )}
      >
        <div className="mx-auto flex h-[66px] max-w-[1240px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link to="/" aria-label="KnightScope home" className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Logo />
          </Link>

          <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) =>
              item.type === 'route' ? (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    cn(
                      'rounded-full px-4 py-2 text-[0.86rem] font-semibold transition-colors',
                      isActive ? 'bg-secondary text-foreground' : 'text-muted-foreground hover:bg-secondary/60 hover:text-foreground',
                    )
                  }
                >
                  {item.label}
                </NavLink>
              ) : (
                <Link
                  key={item.to}
                  to={item.to}
                  className="rounded-full px-4 py-2 text-[0.86rem] font-semibold text-muted-foreground transition-colors hover:bg-secondary/60 hover:text-foreground"
                >
                  {item.label}
                </Link>
              ),
            )}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <ThemeToggle />
            <NavLink
              to="/settings"
              aria-label="Settings"
              className={({ isActive }) =>
                cn(
                  'hidden size-10 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary/70 hover:text-foreground sm:inline-flex',
                  isActive && 'bg-secondary text-foreground',
                )
              }
            >
              <Settings2 className="size-[18px]" />
            </NavLink>
            <Button asChild size="sm" className="hidden h-9 px-4 sm:inline-flex">
              <Link to="/analyze">
                <Play className="size-3.5 fill-current" />
                Analyze a game
              </Link>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => setMenuOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu className="size-5" />
            </Button>
          </div>
        </div>
      </header>

      <Dialog open={menuOpen} onOpenChange={setMenuOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Navigate KnightScope</DialogTitle>
            <DialogDescription>Private chess analysis, powered by Stockfish in your browser.</DialogDescription>
          </DialogHeader>
          <nav className="mt-2 flex flex-col gap-1" aria-label="Mobile navigation">
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMenuOpen(false)}
                className="flex items-center justify-between rounded-xl px-3.5 py-3 text-[0.98rem] font-semibold text-foreground transition-colors hover:bg-secondary"
              >
                {item.label}
              </Link>
            ))}
            <Link
              to="/settings"
              onClick={() => setMenuOpen(false)}
              className="flex items-center justify-between rounded-xl px-3.5 py-3 text-[0.98rem] font-semibold text-foreground transition-colors hover:bg-secondary"
            >
              Settings
            </Link>
          </nav>
          <Button asChild size="lg" className="mt-2 w-full">
            <Link to="/analyze" onClick={() => setMenuOpen(false)}>
              <Play className="size-4 fill-current" />
              Analyze a game
            </Link>
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
