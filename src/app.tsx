import * as React from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { Toaster } from 'sonner';
import { RootLayout } from '@/components/layout/root-layout';
import { ThemeProvider, useTheme } from '@/components/theme/theme-provider';
import { TooltipProvider } from '@/components/ui/tooltip';
import { SettingsProvider } from '@/features/settings/settings-context';

const HomePage = React.lazy(() => import('./routes/home').then((module) => ({ default: module.HomePage })));
const AnalyzePage = React.lazy(() => import('./routes/analyze').then((module) => ({ default: module.AnalyzePage })));
const AnalysisPage = React.lazy(() => import('./routes/analysis').then((module) => ({ default: module.AnalysisPage })));
const CoachPage = React.lazy(() => import('./routes/coach').then((module) => ({ default: module.CoachPage })));
const GamesPage = React.lazy(() => import('./routes/games').then((module) => ({ default: module.GamesPage })));
const GameDetailPage = React.lazy(() => import('./routes/game-detail').then((module) => ({ default: module.GameDetailPage })));
const ReviewPage = React.lazy(() => import('./routes/review').then((module) => ({ default: module.ReviewPage })));
const PracticePage = React.lazy(() => import('./routes/practice').then((module) => ({ default: module.PracticePage })));
const SettingsPage = React.lazy(() => import('./routes/settings').then((module) => ({ default: module.SettingsPage })));
const NotFoundPage = React.lazy(() => import('./routes/not-found').then((module) => ({ default: module.NotFoundPage })));

function RouteFallback() {
  return (
    <div className="mx-auto flex min-h-[58vh] max-w-[1240px] flex-col items-center justify-center gap-4 px-4 text-center" role="status" aria-live="polite">
      <span className="relative flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-[0_22px_44px_-20px_color-mix(in_srgb,var(--primary)_75%,transparent)]">
        <svg viewBox="0 0 40 40" className="size-10" fill="none" aria-hidden="true">
          <path d="M28.6 29.6H10.9c0-5.9 3.1-9.4 7.8-11.9l-3-3.3.9-5.7 5.5 2.2 2.6-4.7 3 6.3-1.1 4.7c4 1.1 6.2 4.6 6.4 8.4l-2.3 1.7c.5.8.9 1.2 1.4 1.8-1.3.7-3 .6-4.1.3l.6.2Z" fill="currentColor" />
          <circle cx="22.2" cy="13.2" r="1.05" fill="var(--primary)" />
          <path d="M8.5 32.2h21" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
        </svg>
      </span>
      <div>
        <p className="font-display text-2xl font-semibold tracking-tight">Setting up the board…</p>
        <p className="mt-1 text-xs text-muted-foreground">Loading this section. Everything runs locally in your browser.</p>
      </div>
      <div className="h-1 w-40 overflow-hidden rounded-full bg-secondary" aria-hidden="true">
        <div className="h-full w-1/2 animate-pulse-soft rounded-full bg-gradient-to-r from-primary to-gold" />
      </div>
    </div>
  );
}

function withSuspense(node: React.ReactNode) {
  return <React.Suspense fallback={<RouteFallback />}>{node}</React.Suspense>;
}

const router = createBrowserRouter([
  {
    element: <RootLayout />,
    children: [
      { index: true, element: withSuspense(<HomePage />) },
      { path: 'analyze', element: withSuspense(<AnalyzePage />) },
      { path: 'analysis/:id', element: withSuspense(<AnalysisPage />) },
      { path: 'coach', element: withSuspense(<CoachPage />) },
      { path: 'games', element: withSuspense(<GamesPage />) },
      { path: 'games/:id', element: withSuspense(<GameDetailPage />) },
      { path: 'review/:id', element: withSuspense(<ReviewPage />) },
      { path: 'practice/:id', element: withSuspense(<PracticePage />) },
      { path: 'settings', element: withSuspense(<SettingsPage />) },
      { path: '*', element: withSuspense(<NotFoundPage />) },
    ],
  },
]);

function AppToaster() {
  const { theme } = useTheme();
  return (
    <Toaster
      theme={theme}
      position="top-center"
      closeButton
      toastOptions={{
        classNames: {
          toast: 'font-sans !rounded-2xl !border-border !bg-card !text-foreground !shadow-lift',
          description: '!text-muted-foreground',
        },
      }}
    />
  );
}

export function App() {
  React.useEffect(() => {
    // Tell the first-paint loader watchdog in /loader.js that the app actually mounted.
    window.dispatchEvent(new Event('knightscope:ready'));
  }, []);

  return (
    <ThemeProvider>
      <SettingsProvider>
        <TooltipProvider delayDuration={250}>
          <RouterProvider router={router} />
          <AppToaster />
        </TooltipProvider>
      </SettingsProvider>
    </ThemeProvider>
  );
}
