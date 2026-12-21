import {
  ArrowRight,
  ArrowUpRight,
  AtSign,
  BarChart3,
  BookOpen,
  Check,
  CheckCheck,
  ClipboardPaste,
  Cpu,
  FileText,
  Flame,
  Layers,
  Lightbulb,
  Lock,
  LockKeyhole,
  OctagonX,
  ScanSearch,
  ShieldCheck,
  Sparkles,
  Star,
  Target,
  Trophy,
  TriangleAlert,
  Upload,
  WifiOff,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Badge } from '@/components/ui/badge';
import { MOVE_CLASS_META, MOVE_CLASS_ORDER } from '@/features/game-analysis/classify';
import type { MoveClass } from '@/features/game-analysis/types';
import { HeroBoardPreview } from '@/features/landing/hero-preview';
import { QuickAnalysis } from '@/features/landing/quick-analysis';
import { SampleEvaluationGraph } from '@/features/landing/sample-eval-graph';
import { getOpeningDatabaseSize } from '@/features/openings/detect';
import { cn } from '@/lib/utils';

const CLASS_ICONS: Record<MoveClass, LucideIcon> = {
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

const FAQ_ITEMS = [
  {
    question: 'Is my chess analysis really private?',
    answer:
      'Yes. Stockfish is compiled to WebAssembly and runs inside a Web Worker on your device. Your PGNs, positions and analysis results are never sent to KnightScope. Lookups by Chess.com username ask the official Chess.com API for public games through a small caching proxy; that proxy only fetches the requested public data and never evaluates chess positions.',
  },
  {
    question: 'Do I need an account or an installation?',
    answer:
      'No account, no extension and no desktop app. Open KnightScope in a modern browser, paste a PGN or enter a Chess.com username, and the engine loads only when you start an analysis. On mobile, the engine loads when you tap Analyze.',
  },
  {
    question: 'How are accuracy and move classifications calculated?',
    answer:
      'Accuracy uses a win-probability estimate adapted from the open-source Lichess formula, based on the drop in expected score for the player who moved. Move classifications combine centipawn loss, win-probability swing, forced moves, MultiPV alternatives and sound-sacrifice detection. They are transparent, heuristic guidance — not a reproduction of Chess.com’s proprietary metrics. The full methodology is linked from every game review.',
  },
  {
    question: 'Which Stockfish version runs in my browser?',
    answer:
      'KnightScope ships Stockfish 19 Lite compiled to WebAssembly with its NNUE neural network. The app prefers the multi-threaded build when the page is cross-origin isolated and SharedArrayBuffer is available, and automatically falls back to the single-threaded build on browsers or devices where it is not. Interactive board analysis always uses the single-threaded build so the UI stays responsive.',
  },
  {
    question: 'Does KnightScope work offline?',
    answer:
      'Once the app and engine are loaded, imported PGNs and FEN positions can be analyzed without a network connection. Chess.com username lookups need internet access because the games live on Chess.com. Your saved games and completed analyses are stored in IndexedDB in this browser.',
  },
  {
    question: 'Will the full-game analysis be slow on my phone?',
    answer:
      'Full-game review evaluates every position, then takes a deeper look at the key moments. That takes real computation, so KnightScope offers Quick, Normal and Deep presets. Quick is designed for slower devices; every search stops at a depth or time limit, whichever comes first, and you can stop an analysis at any time without losing completed positions.',
  },
  {
    question: 'Can I import variations, comments and multiple games?',
    answer:
      'Yes. Multi-game PGN files are split and validated game by game, and invalid games are reported without discarding the valid ones. Original comments, clock annotations and variations stay in the stored PGN and are preserved on export. When you analyze, KnightScope follows the main line.',
  },
  {
    question: 'Is KnightScope affiliated with Chess.com?',
    answer:
      'No. KnightScope is an independent project. It uses the official public Chess.com Published Data API to retrieve public player profiles and games, and Stockfish.js is maintained by Chess.com, LLC under GPLv3. Chess.com is a trademark of Chess.com, LLC.',
  },
];

function Eyebrow({ children, light = false }: { children: React.ReactNode; light?: boolean }) {
  return (
    <p
      className={cn(
        'inline-flex items-center gap-2 text-[0.68rem] font-bold uppercase tracking-[0.2em]',
        light ? 'text-gold' : 'text-primary',
      )}
    >
      <span className={cn('h-px w-6', light ? 'bg-gold/70' : 'bg-primary/50')} />
      {children}
    </p>
  );
}

export function HomePage() {
  const openingCount = React.useMemo(() => getOpeningDatabaseSize(), []);

  return (
    <div className="overflow-hidden">
      {/* ── Hero ─────────────────────────────────────────────────────────────── */}
      <section className="relative isolate overflow-hidden">
        <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
          <div className="paper-grid absolute inset-0 opacity-60 [mask-image:linear-gradient(to_bottom,black,transparent_82%)]" />
          <div className="absolute -right-40 -top-52 size-[720px] rounded-full bg-[radial-gradient(circle,rgba(23,105,76,0.16),transparent_64%)]" />
          <div className="absolute -left-52 top-40 size-[520px] rounded-full bg-[radial-gradient(circle,rgba(184,137,60,0.14),transparent_66%)]" />
          <svg className="absolute right-[42%] top-16 hidden h-24 w-24 text-gold/35 lg:block" viewBox="0 0 100 100" fill="none">
            <path d="M50 4v16M50 80v16M4 50h16M80 50h16M17 17l11 11M72 72l11 11M83 17 72 28M28 72 17 83" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
        </div>

        <div className="mx-auto max-w-[1240px] px-4 pb-12 pt-9 sm:px-6 sm:pb-16 sm:pt-12 lg:px-8 lg:pb-20 lg:pt-14">
          <div className="grid items-center gap-12 lg:grid-cols-[1.03fr_0.97fr] lg:gap-8 xl:gap-14">
            <div className="reveal">
              <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-border/80 bg-card/80 py-1.5 pl-2 pr-4 text-xs shadow-sm backdrop-blur">
                <Badge variant="default" className="px-2.5 py-1">
                  <Sparkles className="size-3" />
                  Stockfish 19 · WASM
                </Badge>
                <span className="font-medium text-muted-foreground">Private browser-powered chess analysis</span>
              </div>

              <h1 className="mt-6 font-display text-[clamp(2.85rem,7.2vw,5.45rem)] font-semibold leading-[0.94] tracking-[-0.048em] text-foreground">
                Understand every move.
                <span className="relative mt-1 block text-primary">
                  Improve every game.
                  <svg
                    className="absolute -bottom-3 left-0 h-3 w-[68%] text-gold sm:-bottom-4 sm:h-4"
                    viewBox="0 0 360 18"
                    fill="none"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <path d="M4 12.5C82 4.5 205 3 356 9.5" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
                  </svg>
                </span>
              </h1>

              <p className="mt-7 max-w-[35rem] text-[1.02rem] leading-[1.75] text-muted-foreground sm:text-[1.08rem]">
                Analyze your Chess.com games with a powerful chess engine running directly in your browser. Discover mistakes, find
                better moves, and understand your games more deeply.
              </p>

              <QuickAnalysis className="mt-7" />

              <ul className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-[0.78rem] font-semibold text-muted-foreground">
                {['No account needed', 'Games never leave your device', 'Stockfish runs locally'].map((item) => (
                  <li key={item} className="inline-flex items-center gap-1.5">
                    <span className="flex size-4 items-center justify-center rounded-full bg-primary/12 text-primary">
                      <Check className="size-2.5" strokeWidth={3} />
                    </span>
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <div className="reveal reveal-delay-2 lg:pl-2">
              <HeroBoardPreview />
            </div>
          </div>

          <dl className="reveal reveal-delay-3 mt-14 grid grid-cols-2 gap-y-7 border-t border-border/80 pt-8 sm:mt-16 lg:grid-cols-4 lg:gap-0">
            {[
              { value: openingCount.toLocaleString('en-US'), label: 'ECO opening lines built in' },
              { value: '11', label: 'Move classifications with context' },
              { value: '0', label: 'Games or positions uploaded to us' },
              { value: '100%', label: 'Engine evaluation done on your device' },
            ].map((stat, index) => (
              <div
                key={stat.label}
                className={cn('px-1 sm:px-5', index > 0 && 'lg:border-l lg:border-border/80', index % 2 === 1 && 'border-l border-border/80 lg:border-l')}
              >
                <dt className="order-2 mt-1.5 block max-w-[11rem] text-[0.78rem] font-medium leading-snug text-muted-foreground">{stat.label}</dt>
                <dd className="order-1 font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">{stat.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* ── How it works ─────────────────────────────────────────────────────── */}
      <section id="how-it-works" className="scroll-mt-24 border-y border-border/70 bg-surface">
        <div className="mx-auto max-w-[1240px] px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
          <div className="grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end">
            <div className="max-w-2xl">
              <Eyebrow>How KnightScope works</Eyebrow>
              <h2 className="mt-4 font-display text-[clamp(2.1rem,4.5vw,3.4rem)] font-semibold leading-[1.02] tracking-[-0.035em]">
                From username to understanding in three moves.
              </h2>
            </div>
            <p className="max-w-sm text-sm leading-relaxed text-muted-foreground lg:pb-1.5 lg:text-right">
              No setup, no upload queue and no black-box server. Just a strong engine, a clear review and a plan for your next game.
            </p>
          </div>

          <div className="mt-12 grid gap-5 lg:grid-cols-3">
            <article className="group relative flex flex-col overflow-hidden rounded-[1.6rem] border border-border/80 bg-card p-6 shadow-soft transition-all duration-300 hover:-translate-y-1 hover:shadow-lift sm:p-7">
              <div className="flex items-start justify-between">
                <span className="font-display text-6xl font-semibold leading-none tracking-tighter text-border">01</span>
                <span className="flex size-11 items-center justify-center rounded-2xl bg-secondary text-foreground">
                  <Layers className="size-5" />
                </span>
              </div>
              <h3 className="mt-8 font-display text-2xl font-semibold tracking-tight">Bring your games</h3>
              <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
                Enter a Chess.com username, drop a PGN file, or paste a single game, a whole archive or a FEN position. KnightScope
                validates everything before a single move is analyzed.
              </p>
              <div className="mt-6 space-y-2">
                {[
                  { icon: AtSign, label: 'Chess.com username', detail: 'Browse public archives' },
                  { icon: Upload, label: 'PGN file or paste', detail: 'One or many games' },
                  { icon: Target, label: 'FEN position', detail: 'Or build one on the board' },
                ].map((row) => (
                  <div key={row.label} className="flex items-center gap-3 rounded-xl border border-border/70 bg-elevated/70 px-3.5 py-2.5 transition-colors group-hover:border-primary/25">
                    <row.icon className="size-4 text-primary" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[0.82rem] font-semibold leading-tight">{row.label}</p>
                      <p className="text-[0.72rem] text-muted-foreground">{row.detail}</p>
                    </div>
                    <Check className="size-3.5 text-primary/70" />
                  </div>
                ))}
              </div>
            </article>

            <article className="relative flex flex-col overflow-hidden rounded-[1.6rem] border border-[#214438] bg-[#10251d] p-6 text-[#edf2ec] shadow-lift sm:p-7">
              <div className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-primary/25 blur-3xl" aria-hidden="true" />
              <div className="relative flex items-start justify-between">
                <span className="font-display text-6xl font-semibold leading-none tracking-tighter text-white/15">02</span>
                <span className="flex size-11 items-center justify-center rounded-2xl bg-white/10 text-gold">
                  <Cpu className="size-5" />
                </span>
              </div>
              <h3 className="relative mt-8 font-display text-2xl font-semibold tracking-tight">Stockfish goes to work — locally</h3>
              <p className="relative mt-2.5 text-sm leading-relaxed text-[#afc1b7]">
                Your browser loads Stockfish WebAssembly once, then scans every position in a background Web Worker. Key moments get a
                second, deeper look. The page never freezes.
              </p>

              <div className="relative mt-6 rounded-2xl border border-white/10 bg-black/20 p-4 font-mono text-[0.7rem] leading-relaxed text-[#b9cfc2]">
                <div className="flex items-center justify-between text-[#7f9c8c]">
                  <span>knightscope / worker</span>
                  <span className="inline-flex items-center gap-1.5 text-[#6fd1a8]">
                    <span className="size-1.5 animate-pulse-soft rounded-full bg-[#6fd1a8]" />
                    running
                  </span>
                </div>
                <div className="mt-3 space-y-1.5">
                  <p><span className="text-gold">›</span> position fen &lt;your game&gt;</p>
                  <p><span className="text-gold">›</span> go depth 14 multipv 3</p>
                  <p className="text-[#7f9c8c]">NNUE evaluation · principal variations</p>
                  <div className="mt-3 grid grid-cols-3 gap-1.5">
                    {['Quick pass', 'Key moments', 'Final report'].map((phase, index) => (
                      <div key={phase} className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-2">
                        <div className="h-1 overflow-hidden rounded-full bg-white/10">
                          <div className={cn('h-full rounded-full bg-[#6fd1a8]', index === 2 ? 'w-[72%]' : 'w-full')} />
                        </div>
                        <p className="mt-1.5 truncate text-[0.62rem] text-[#cfe0d6]">{phase}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </article>

            <article className="group relative flex flex-col overflow-hidden rounded-[1.6rem] border border-border/80 bg-card p-6 shadow-soft transition-all duration-300 hover:-translate-y-1 hover:shadow-lift sm:p-7">
              <div className="flex items-start justify-between">
                <span className="font-display text-6xl font-semibold leading-none tracking-tighter text-border">03</span>
                <span className="flex size-11 items-center justify-center rounded-2xl bg-gold/15 text-[#9a712e] dark:text-gold">
                  <Target className="size-5" />
                </span>
              </div>
              <h3 className="mt-8 font-display text-2xl font-semibold tracking-tight">See what you missed. Then fix it.</h3>
              <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
                Get a full review with accuracy, evaluation swings, critical moments and opening identification — then replay your
                mistakes in Practice mode until the right idea feels natural.
              </p>
              <div className="mt-6 flex flex-wrap gap-1.5">
                {MOVE_CLASS_ORDER.slice(0, 8).map((id) => {
                  const meta = MOVE_CLASS_META[id];
                  return (
                    <span key={id} className={cn('inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[0.66rem] font-bold', meta.chipClass)}>
                      {meta.label}
                    </span>
                  );
                })}
              </div>
              <Link to="/analyze" className="mt-6 inline-flex items-center gap-1.5 text-sm font-bold text-primary underline-offset-4 hover:underline">
                Start with a game
                <ArrowUpRight className="size-4" />
              </Link>
            </article>
          </div>
        </div>
      </section>

      {/* ── Features bento ───────────────────────────────────────────────────── */}
      <section id="features" className="relative scroll-mt-24 overflow-hidden bg-[#0d1a15] text-[#edf1ea]">
        <div className="pointer-events-none absolute inset-0 opacity-[0.05]" aria-hidden="true">
          <div className="paper-grid h-full w-full" />
        </div>
        <div className="pointer-events-none absolute -left-40 top-24 size-[480px] rounded-full bg-primary/20 blur-[110px]" aria-hidden="true" />
        <div className="pointer-events-none absolute -right-40 bottom-0 size-[420px] rounded-full bg-gold/12 blur-[100px]" aria-hidden="true" />

        <div className="relative mx-auto max-w-[1240px] px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
          <div className="max-w-3xl">
            <Eyebrow light>The review desk</Eyebrow>
            <h2 className="mt-4 font-display text-[clamp(2.15rem,4.6vw,3.6rem)] font-semibold leading-[1.02] tracking-[-0.035em] text-[#f5f2e9]">
              Everything a serious post-game review needs.
            </h2>
            <p className="mt-5 max-w-2xl text-[0.98rem] leading-relaxed text-[#a7b8ae]">
              KnightScope doesn’t stop at one number. It explains the turning points, shows the engine’s candidates, names the opening
              and turns your mistakes into training positions.
            </p>
          </div>

          <div className="mt-12 grid gap-4 lg:grid-cols-3 lg:grid-rows-[auto_auto_auto]">
            {/* Engine card */}
            <article className="relative overflow-hidden rounded-[1.6rem] border border-white/10 bg-white/[0.045] p-6 backdrop-blur-sm sm:p-7 lg:col-span-2">
              <div className="flex flex-col gap-8 md:flex-row md:items-center">
                <div className="max-w-md">
                  <span className="inline-flex size-11 items-center justify-center rounded-2xl bg-[#61c79d]/12 text-[#7cdbb4]">
                    <Cpu className="size-5" />
                  </span>
                  <h3 className="mt-5 font-display text-[1.65rem] font-semibold tracking-tight text-[#f4f1e8]">
                    Real Stockfish. Zero server calls.
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-[#a7b8ae]">
                    Stockfish 19 Lite with NNUE runs in dedicated Web Workers. Multi-threaded WASM is used when your browser is
                    cross-origin isolated; otherwise KnightScope falls back to single-threaded automatically. During a review, a second
                    worker keeps interactive board analysis responsive.
                  </p>
                  <div className="mt-5 flex flex-wrap gap-2 text-[0.7rem] font-semibold text-[#c3d5ca]">
                    {['UCI protocol', 'MultiPV', 'Mate detection', 'Skill level', 'Cancellation'].map((tag) => (
                      <span key={tag} className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1">{tag}</span>
                    ))}
                  </div>
                </div>
                <div className="grid flex-1 grid-cols-2 gap-2.5" aria-hidden="true">
                  <div className="col-span-2 rounded-2xl border border-[#61c79d]/25 bg-[#10271e] p-3.5">
                    <div className="flex items-center justify-between text-[0.65rem] font-bold uppercase tracking-[0.12em] text-[#81d8b5]">
                      <span>Review worker</span>
                      <span className="flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-[#7ce0b8]" />WASM · NNUE</span>
                    </div>
                    <div className="mt-3 flex items-end gap-1">
                      {[30, 48, 38, 66, 55, 82, 62, 90, 74, 58, 86, 68, 44, 78, 52, 70].map((height, index) => (
                        <span key={index} className="flex-1 rounded-sm bg-gradient-to-t from-[#1b6c51] to-[#7fe1ba]" style={{ height: `${height * 0.55}px`, opacity: 0.35 + (index % 4) * 0.16 }} />
                      ))}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3.5">
                    <p className="text-[0.62rem] font-bold uppercase tracking-[0.12em] text-[#8fa59a]">Board worker</p>
                    <p className="mt-2 font-display text-2xl font-semibold text-[#f4f1e8]">Live</p>
                    <p className="mt-1 text-[0.7rem] leading-snug text-[#93a89d]">Top candidates on the position you’re viewing.</p>
                  </div>
                  <div className="rounded-2xl border border-[#d4ab62]/25 bg-[#241d10]/60 p-3.5">
                    <p className="text-[0.62rem] font-bold uppercase tracking-[0.12em] text-[#d9b471]">Fallback</p>
                    <p className="mt-2 font-display text-2xl font-semibold text-[#f4f1e8]">Automatic</p>
                    <p className="mt-1 text-[0.7rem] leading-snug text-[#bba98a]">Single-threaded build needs no special headers.</p>
                  </div>
                </div>
              </div>
            </article>

            {/* Move-by-move card */}
            <article className="flex flex-col rounded-[1.6rem] border border-white/10 bg-white/[0.045] p-6 backdrop-blur-sm sm:p-7">
              <span className="inline-flex size-11 items-center justify-center rounded-2xl bg-gold/12 text-gold">
                <BarChart3 className="size-5" />
              </span>
              <h3 className="mt-5 font-display text-[1.5rem] font-semibold tracking-tight text-[#f4f1e8]">Every move gets a story</h3>
              <p className="mt-2.5 text-sm leading-relaxed text-[#a7b8ae]">
                Before and after evaluations, best alternatives, candidate lines and a plain-English explanation for each move.
              </p>
              <div className="mt-6 space-y-2">
                {[
                  { move: '16. Qb8+', label: MOVE_CLASS_META.brilliant, note: 'A queen lands where it can be captured.' },
                  { move: '16… Nxb8', label: MOVE_CLASS_META.forced, note: 'Only one legal move.' },
                  { move: '17. Rd8#', label: MOVE_CLASS_META.best, note: 'Checkmate.' },
                ].map((row) => (
                  <div key={row.move} className="flex items-center justify-between gap-3 rounded-xl border border-white/8 bg-black/15 px-3 py-2.5">
                    <div>
                      <p className="font-mono text-[0.78rem] font-bold text-[#f4f1e8]">{row.move}</p>
                      <p className="mt-0.5 text-[0.68rem] text-[#8fa59a]">{row.note}</p>
                    </div>
                    <span className={cn('shrink-0 rounded-lg border px-2 py-1 text-[0.62rem] font-bold', row.label.chipClass)}>{row.label.label}</span>
                  </div>
                ))}
              </div>
              <p className="mt-auto pt-4 text-[0.68rem] leading-relaxed text-[#7f968b]">
                Example from the Opera Game. Your classifications are computed from your engine lines.
              </p>
            </article>

            {/* Opening explorer */}
            <article className="flex flex-col rounded-[1.6rem] border border-white/10 bg-white/[0.045] p-6 backdrop-blur-sm sm:p-7">
              <span className="inline-flex size-11 items-center justify-center rounded-2xl bg-[#7f9cff]/12 text-[#a8bcff]">
                <BookOpen className="size-5" />
              </span>
              <h3 className="mt-5 font-display text-[1.5rem] font-semibold tracking-tight text-[#f4f1e8]">Openings, named locally</h3>
              <p className="mt-2.5 text-sm leading-relaxed text-[#a7b8ae]">
                A bundled ECO book matches the moves you actually played — not just a PGN tag — and reports the longest named line.
              </p>
              <div className="mt-6 rounded-2xl border border-white/10 bg-black/15 p-4">
                <p className="text-[0.62rem] font-bold uppercase tracking-[0.14em] text-[#8fa59a]">One line from the local book</p>
                <p className="mt-2 font-mono text-[0.76rem] leading-relaxed text-[#d8e4dc]">1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6</p>
                <div className="mt-3 rounded-xl border border-[#7f9cff]/20 bg-[#7f9cff]/8 px-3 py-2.5">
                  <p className="font-mono text-[0.68rem] font-bold text-[#b8c8ff]">B90 · Sicilian Defense</p>
                  <p className="mt-0.5 text-[0.72rem] text-[#a7b8ae]">Najdorf Variation</p>
                </div>
              </div>
              <p className="mt-auto pt-4 text-[0.68rem] leading-relaxed text-[#7f968b]">
                {openingCount.toLocaleString('en-US')} move sequences from Lichess’ CC0 opening database.
              </p>
            </article>

            {/* Evaluation card */}
            <article className="flex flex-col rounded-[1.6rem] border border-white/10 bg-white/[0.045] p-6 backdrop-blur-sm sm:p-7">
              <span className="inline-flex size-11 items-center justify-center rounded-2xl bg-[#61c79d]/12 text-[#7cdbb4]">
                <Zap className="size-5" />
              </span>
              <h3 className="mt-5 font-display text-[1.5rem] font-semibold tracking-tight text-[#f4f1e8]">Evaluations you can read at a glance</h3>
              <p className="mt-2.5 text-sm leading-relaxed text-[#a7b8ae]">
                A smooth vertical evaluation bar sits beside the board. Bounded win-probability scaling keeps huge advantages from
                looking silly.
              </p>
              <div className="mt-6 grid flex-1 grid-cols-[54px_1fr] items-stretch gap-4">
                <div className="relative mx-auto flex h-full min-h-[140px] w-12 flex-col overflow-hidden rounded-full border border-white/15 bg-[#0d1713] shadow-inner" aria-hidden="true">
                  <div className="h-[64%] bg-gradient-to-b from-[#f3ead8] to-[#d9d0bd]" />
                  <div className="relative flex-1 bg-gradient-to-b from-[#223129] to-[#0e1713]">
                    <span className="absolute left-1/2 top-0 h-px w-full -translate-x-1/2 -translate-y-1/2 bg-gold" />
                  </div>
                  <span className="absolute left-1/2 top-[64%] size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gold shadow" />
                </div>
                <div className="flex flex-col justify-center gap-2.5 text-[0.78rem]">
                  <div className="rounded-xl border border-white/10 bg-black/15 px-3 py-2.5">
                    <p className="font-mono font-bold text-[#f4f1e8]">+1.35</p>
                    <p className="mt-0.5 text-[0.68rem] text-[#8fa59a]">White is ahead by 1.35 pawns</p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-black/15 px-3 py-2.5">
                    <p className="font-mono font-bold text-[#f4f1e8]">−0.85</p>
                    <p className="mt-0.5 text-[0.68rem] text-[#8fa59a]">Black is ahead by 0.85 pawns</p>
                  </div>
                  <div className="rounded-xl border border-gold/20 bg-gold/8 px-3 py-2.5">
                    <p className="font-mono font-bold text-gold">M5</p>
                    <p className="mt-0.5 text-[0.68rem] text-[#c6b18b]">Forced mate in five moves</p>
                  </div>
                  <p className="text-[0.66rem] leading-relaxed text-[#7f968b]">Display formats, not a live evaluation.</p>
                </div>
              </div>
            </article>

            {/* Practice card */}
            <article id="practice" className="relative flex scroll-mt-24 flex-col overflow-hidden rounded-[1.6rem] border border-[#61c79d]/25 bg-gradient-to-br from-[#132e24] via-[#10271f] to-[#1d2a17] p-6 sm:p-7 lg:col-span-2">
              <div className="grid gap-8 md:grid-cols-[1.15fr_0.85fr] md:items-center">
                <div>
                  <span className="inline-flex size-11 items-center justify-center rounded-2xl bg-gold/15 text-gold">
                    <Target className="size-5" />
                  </span>
                  <h3 className="mt-5 font-display text-[1.75rem] font-semibold tracking-tight text-[#f5f2e9]">
                    Practice your mistakes, not random puzzles.
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-[#b4c6bb]">
                    Every error in your review becomes a training position. KnightScope hides the engine’s move, lets you try again, then
                    evaluates your attempt with Stockfish and explains why the right idea works.
                  </p>
                  <ul className="mt-5 space-y-2.5">
                    {['The exact position where you slipped', 'Unlimited retries with real engine feedback', 'See the original move and its consequence', 'Track how many positions you solve'].map((item) => (
                      <li key={item} className="flex items-start gap-2.5 text-sm text-[#d8e4dc]">
                        <span className="mt-0.5 flex size-4.5 shrink-0 items-center justify-center rounded-full bg-[#61c79d]/15 text-[#7fe1ba]">
                          <Check className="size-3" strokeWidth={3} />
                        </span>
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="relative" aria-hidden="true">
                  <div className="rounded-2xl border border-white/12 bg-[#0b1712]/70 p-4 shadow-2xl backdrop-blur">
                    <div className="flex items-center justify-between">
                      <span className="text-[0.63rem] font-bold uppercase tracking-[0.15em] text-[#8fa59a]">Practice · Position 1 of 3</span>
                      <span className="rounded-full bg-gold/15 px-2 py-0.5 text-[0.62rem] font-bold text-gold">Your turn</span>
                    </div>
                    <p className="mt-4 font-display text-2xl font-semibold leading-tight text-[#f5f2e9]">Find a better move.</p>
                    <p className="mt-1.5 text-[0.76rem] leading-relaxed text-[#9db0a5]">You played a move that let the advantage slip. Try again from the position before it.</p>
                    <div className="mt-4 grid grid-cols-4 gap-1.5">
                      {Array.from({ length: 8 }).map((_, index) => (
                        <span key={index} className={cn('h-7 rounded-md border border-white/5', index % 2 === 0 ? 'bg-[#e7d6b9]/80' : 'bg-[#3f6d59]')} />
                      ))}
                    </div>
                    <div className="mt-4 flex items-center gap-2">
                      <span className="flex-1 rounded-full border border-white/12 bg-white/[0.04] px-3 py-2 text-[0.7rem] text-[#9db0a5]">Your move…</span>
                      <span className="rounded-full bg-[#61c79d] px-3.5 py-2 text-[0.7rem] font-bold text-[#07150f]">Check</span>
                    </div>
                  </div>
                  <div className="absolute -bottom-4 -left-4 hidden rotate-[-4deg] rounded-xl border border-gold/25 bg-[#221c0f] px-3.5 py-2.5 text-[0.7rem] font-semibold text-gold shadow-xl sm:block">
                    Solved: 1 / 3
                  </div>
                </div>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* ── Interactive evaluation graph ─────────────────────────────────────── */}
      <section id="evaluation" className="relative scroll-mt-24 overflow-hidden">
        <div className="pointer-events-none absolute -left-40 top-24 size-[420px] rounded-full bg-primary/8 blur-[90px]" aria-hidden="true" />
        <div className="relative mx-auto max-w-[1240px] px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
          <div className="grid items-center gap-12 lg:grid-cols-[0.86fr_1.14fr] lg:gap-16">
            <div>
              <Eyebrow>The whole game, in one curve</Eyebrow>
              <h2 className="mt-4 font-display text-[clamp(2.1rem,4.4vw,3.4rem)] font-semibold leading-[1.03] tracking-[-0.035em]">
                See where the game actually turned.
              </h2>
              <p className="mt-5 text-[0.98rem] leading-relaxed text-muted-foreground">
                The interactive evaluation graph plots Stockfish’s verdict after every move. White’s advantage rises above the centre
                line, Black’s falls below it. Hover for details, click a point to pin the story, and open any moment in the board
                workspace.
              </p>
              <ul className="mt-7 space-y-4">
                {[
                  { icon: BarChart3, title: 'Every move, plotted', text: 'Move number on the horizontal axis, evaluation on the vertical axis. Mate scores sit on the edge and are labelled.' },
                  { icon: Zap, title: 'Turning points stand out', text: 'Critical points are marked so the biggest swings and missed wins are impossible to miss.' },
                  { icon: Layers, title: 'Synchronised with the board', text: 'In a review, click any point to jump the board and move list to that exact position.' },
                ].map((item) => (
                  <li key={item.title} className="flex gap-3.5">
                    <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-primary shadow-sm">
                      <item.icon className="size-4" />
                    </span>
                    <div>
                      <h3 className="text-[0.92rem] font-bold text-foreground">{item.title}</h3>
                      <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{item.text}</p>
                    </div>
                  </li>
                ))}
              </ul>
              <Button asChild variant="outline" className="mt-8">
                <Link to="/analyze">
                  Build your own evaluation graph
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
            </div>
            <SampleEvaluationGraph />
          </div>
        </div>
      </section>

      {/* ── Move classifications ─────────────────────────────────────────────── */}
      <section id="classifications" className="scroll-mt-24 border-y border-border/70 bg-surface">
        <div className="mx-auto max-w-[1240px] px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
          <div className="grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end">
            <div className="max-w-2xl">
              <Eyebrow>The language of a good move</Eyebrow>
              <h2 className="mt-4 font-display text-[clamp(2.1rem,4.4vw,3.4rem)] font-semibold leading-[1.03] tracking-[-0.035em]">
                Eleven ways to understand a move.
              </h2>
            </div>
            <p className="max-w-sm text-sm leading-relaxed text-muted-foreground lg:text-right">
              Labels are computed from evaluation loss, win-probability swing, legal alternatives and sacrifice checks — never from a
              single fixed threshold.
            </p>
          </div>

          <div className="mt-11 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {MOVE_CLASS_ORDER.map((id, index) => {
              const meta = MOVE_CLASS_META[id];
              const Icon = CLASS_ICONS[id];
              return (
                <article
                  key={id}
                  className={cn(
                    'group relative flex flex-col rounded-2xl border border-border/80 bg-card p-5 shadow-soft transition-all duration-300 hover:-translate-y-1 hover:border-foreground/15 hover:shadow-lift',
                    index === 0 && 'sm:col-span-2 lg:col-span-1',
                  )}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className={cn('inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[0.72rem] font-bold', meta.chipClass)}>
                      <Icon className="size-3.5" />
                      {meta.label}
                    </span>
                    <span className="font-mono text-xs font-bold text-muted-foreground/70">{meta.short}</span>
                  </div>
                  <p className="mt-3.5 text-[0.86rem] leading-relaxed text-muted-foreground">{meta.description}</p>
                  <span className="absolute inset-x-5 bottom-0 h-[2px] origin-left scale-x-0 rounded-full transition-transform duration-300 group-hover:scale-x-100" style={{ backgroundColor: meta.color }} aria-hidden="true" />
                </article>
              );
            })}
          </div>
          <p className="mt-6 text-xs leading-relaxed text-muted-foreground">
            KnightScope’s labels are transparent, heuristic guidance — not an official Chess.com rating or a claim of objective truth.
          </p>
        </div>
      </section>

      {/* ── Privacy ──────────────────────────────────────────────────────────── */}
      <section id="privacy" className="relative scroll-mt-24 overflow-hidden">
        <div className="mx-auto max-w-[1240px] px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
          <div className="relative overflow-hidden rounded-[2rem] border border-border/80 bg-card p-6 shadow-lift sm:p-10 lg:p-14">
            <div className="pointer-events-none absolute -right-24 -top-24 size-80 rounded-full bg-primary/10 blur-3xl" aria-hidden="true" />
            <div className="pointer-events-none absolute -bottom-24 -left-16 size-72 rounded-full bg-gold/10 blur-3xl" aria-hidden="true" />

            <div className="relative grid gap-12 lg:grid-cols-[0.95fr_1.05fr] lg:gap-16">
              <div>
                <Eyebrow>Privacy by architecture</Eyebrow>
                <h2 className="mt-4 font-display text-[clamp(2.05rem,4.2vw,3.25rem)] font-semibold leading-[1.04] tracking-[-0.035em]">
                  Your games are yours. That’s a design decision.
                </h2>
                <p className="mt-5 text-[0.98rem] leading-relaxed text-muted-foreground">
                  Most analysis sites need your games on their servers. KnightScope doesn’t. The engine, the rules, the opening book and
                  your saved reviews all live in your browser.
                </p>
                <div className="mt-7 space-y-4">
                  {[
                    { icon: LockKeyhole, title: 'No game uploads, ever', text: 'PGN files, FEN positions and move calculations stay on this device. There is no analysis endpoint to send them to.' },
                    { icon: WifiOff, title: 'Offline after import', text: 'Once the app and engine are cached, imported games can be analyzed with no network connection at all.' },
                    { icon: ShieldCheck, title: 'A narrow, audited server surface', text: 'The interface is served as static files from Cloudflare Pages. A separate Cloudflare API Worker only proxies public Chess.com data through fixed, validated routes — it never evaluates chess.' },
                  ].map((item) => (
                    <div key={item.title} className="flex gap-3.5">
                      <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                        <item.icon className="size-4" />
                      </span>
                      <div>
                        <h3 className="text-[0.9rem] font-bold">{item.title}</h3>
                        <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{item.text}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-col justify-center">
                <div className="rounded-[1.5rem] border-2 border-primary/35 bg-elevated/80 p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                    <span className="inline-flex items-center gap-2 text-sm font-bold text-foreground">
                      <span className="flex size-6 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                        <Lock className="size-3.5" />
                      </span>
                      Your browser
                    </span>
                    <span className="rounded-full bg-primary/10 px-2.5 py-1 text-[0.65rem] font-bold uppercase tracking-[0.12em] text-primary">
                      Private boundary
                    </span>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-2.5">
                    {[
                      { icon: FileText, title: 'PGN & FEN', text: 'Parsed with chess.js' },
                      { icon: Cpu, title: 'Stockfish WASM', text: 'Runs in Web Workers' },
                      { icon: BarChart3, title: 'Review & practice', text: 'Computed locally' },
                      { icon: Layers, title: 'IndexedDB', text: 'Saved only on this device' },
                    ].map((item) => (
                      <div key={item.title} className="rounded-xl border border-border/80 bg-card px-3.5 py-3.5">
                        <item.icon className="size-4 text-primary" />
                        <p className="mt-2.5 text-[0.8rem] font-bold leading-tight">{item.title}</p>
                        <p className="mt-1 text-[0.7rem] leading-snug text-muted-foreground">{item.text}</p>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 flex items-center gap-2 rounded-xl bg-primary/8 px-3.5 py-2.5 text-[0.72rem] font-semibold text-primary">
                    <ShieldCheck className="size-4 shrink-0" />
                    Games, positions and evaluations never cross this line.
                  </div>
                </div>

                <div className="my-2 flex items-center justify-center gap-2 text-[0.68rem] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                  <span className="h-px w-10 bg-border" />
                  Only if you look up a Chess.com username
                  <span className="h-px w-10 bg-border" />
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div className="rounded-2xl border border-border/80 bg-secondary/50 p-4">
                    <div className="flex items-center gap-2 text-[0.8rem] font-bold">
                      <span className="flex size-7 items-center justify-center rounded-lg bg-card text-primary shadow-sm">
                        <Cpu className="size-3.5" />
                      </span>
                      KnightScope API Worker
                    </div>
                    <p className="mt-2 text-[0.76rem] leading-relaxed text-muted-foreground">
                      Runs on Cloudflare Workers and fetches public profiles and games from Chess.com through fixed routes, caching
                      responses at the edge. It never sees your PGNs or engine output.
                    </p>
                  </div>
                  <div className="rounded-2xl border border-border/80 bg-secondary/50 p-4">
                    <div className="flex items-center gap-2 text-[0.8rem] font-bold">
                      <span className="flex size-7 items-center justify-center rounded-lg bg-card text-gold shadow-sm">
                        <AtSign className="size-3.5" />
                      </span>
                      Chess.com public API
                    </div>
                    <p className="mt-2 text-[0.76rem] leading-relaxed text-muted-foreground">
                      Supplies the public username, ratings, archive list and PGNs you ask for. No private data and no write access.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Formats ──────────────────────────────────────────────────────────── */}
      <section id="formats" className="scroll-mt-24 border-y border-border/70 bg-surface">
        <div className="mx-auto max-w-[1240px] px-4 py-20 sm:px-6 lg:px-8 lg:py-24">
          <div className="grid gap-10 lg:grid-cols-[0.75fr_1.25fr] lg:items-start lg:gap-16">
            <div>
              <Eyebrow>Import anything</Eyebrow>
              <h2 className="mt-4 font-display text-[clamp(2rem,4vw,3rem)] font-semibold leading-[1.04] tracking-[-0.035em]">
                Four ways in. One clear review.
              </h2>
              <p className="mt-4 text-[0.95rem] leading-relaxed text-muted-foreground">
                Bring the games you already play. KnightScope validates each position with the same rules engine that drives the board.
              </p>
              <div className="mt-6 flex flex-wrap gap-1.5">
                {['Event', 'Site', 'Date', 'Round', 'White', 'Black', 'WhiteElo', 'BlackElo', 'Result', 'ECO', 'Opening', 'TimeControl', 'FEN', 'SetUp'].map((tag) => (
                  <span key={tag} className="rounded-lg border border-border bg-card px-2.5 py-1 font-mono text-[0.68rem] font-semibold text-muted-foreground">
                    {tag}
                  </span>
                ))}
              </div>
              <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                Standard PGN headers are preserved alongside comments, clock annotations and variations in the stored PGN.
              </p>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              {[
                { icon: AtSign, title: 'Chess.com username', text: 'Look up a public profile, browse monthly archives, filter by time class, colour, result, opponent or rating, then send one game or a whole archive to review.', tag: 'Public API' },
                { icon: Upload, title: 'PGN file upload', text: 'Drop a single game or a multi-game collection. Each game is validated separately, and invalid games are reported with a clear reason.', tag: '.pgn up to 5 MB' },
                { icon: ClipboardPaste, title: 'Paste PGN notation', text: 'Copy a game from anywhere — including headers, comments and variations — and import it without touching a file picker.', tag: 'Single or multi-game' },
                { icon: Target, title: 'FEN & custom positions', text: 'Paste a FEN for immediate evaluation, best moves and principal variations, or arrange pieces by hand to build a position from scratch.', tag: 'Position study' },
              ].map((item) => (
                <article key={item.title} className="group rounded-2xl border border-border/80 bg-card p-5 shadow-soft transition-all duration-300 hover:-translate-y-1 hover:shadow-lift sm:p-6">
                  <div className="flex items-center justify-between">
                    <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary transition-transform group-hover:scale-105">
                      <item.icon className="size-[18px]" />
                    </span>
                    <span className="rounded-full border border-border bg-elevated/70 px-2.5 py-0.5 text-[0.65rem] font-bold uppercase tracking-[0.1em] text-muted-foreground">{item.tag}</span>
                  </div>
                  <h3 className="mt-4 text-[1rem] font-bold tracking-tight">{item.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{item.text}</p>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── FAQ ──────────────────────────────────────────────────────────────── */}
      <section id="faq" className="scroll-mt-24">
        <div className="mx-auto max-w-[1240px] px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
          <div className="grid gap-10 lg:grid-cols-[0.7fr_1.3fr] lg:gap-20">
            <div>
              <Eyebrow>Questions, answered</Eyebrow>
              <h2 className="mt-4 font-display text-[clamp(2.1rem,4.2vw,3.25rem)] font-semibold leading-[1.03] tracking-[-0.035em]">
                Good to know before your first review.
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
                Still curious? Every number in a KnightScope report can be traced back to an engine line and a documented formula.
              </p>
            </div>
            <Accordion type="single" collapsible className="w-full">
              {FAQ_ITEMS.map((item, index) => (
                <AccordionItem key={item.question} value={`faq-${index}`}>
                  <AccordionTrigger>{item.question}</AccordionTrigger>
                  <AccordionContent>{item.answer}</AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </div>
        </div>
      </section>

      {/* ── Final CTA ────────────────────────────────────────────────────────── */}
      <section className="px-4 pb-20 sm:px-6 lg:px-8 lg:pb-28">
        <div className="relative mx-auto max-w-[1240px] overflow-hidden rounded-[2rem] bg-[#123d2e] px-6 py-12 text-[#f4f0e6] shadow-lift sm:px-10 sm:py-14 lg:px-16 lg:py-16">
          <div className="pointer-events-none absolute inset-0 opacity-[0.08]" aria-hidden="true">
            <div
              className="h-full w-full"
              style={{
                backgroundImage:
                  'linear-gradient(45deg, transparent 46%, #f4f0e6 46%, #f4f0e6 54%, transparent 54%), linear-gradient(45deg, transparent 46%, #f4f0e6 46%, #f4f0e6 54%, transparent 54%)',
                backgroundSize: '64px 64px',
                backgroundPosition: '0 0, 32px 32px',
              }}
            />
          </div>
          <div className="pointer-events-none absolute -right-20 -top-28 size-80 rounded-full bg-gold/20 blur-3xl" aria-hidden="true" />
          <div className="relative grid items-center gap-8 lg:grid-cols-[1fr_auto]">
            <div className="max-w-2xl">
              <p className="text-[0.68rem] font-bold uppercase tracking-[0.2em] text-gold">Your next game starts here</p>
              <h2 className="mt-4 font-display text-[clamp(2.1rem,4.8vw,3.7rem)] font-semibold leading-[0.98] tracking-[-0.038em]">
                Your next game deserves a closer look.
              </h2>
              <p className="mt-4 max-w-xl text-[0.97rem] leading-relaxed text-[#b7cdbf]">
                Bring a Chess.com username, a PGN or a single position. Stockfish will do the calculating — privately, right here in
                your browser.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row lg:flex-col xl:flex-row">
              <Button asChild size="xl" variant="gold" className="h-13 px-7">
                <Link to="/analyze">
                  Analyze a game
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
              <Button asChild size="xl" variant="outline" className="h-13 border-white/20 px-7 text-[#f4f0e6] hover:border-white/35 hover:bg-white/8">
                <Link to="/analyze?mode=fen">Analyze a position</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
