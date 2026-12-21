import {
  AlertTriangle,
  Check,
  Database,
  Download,
  ExternalLink,
  HardDrive,
  Info,
  LoaderCircle,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Trash2,
  Volume2,
} from 'lucide-react';
import * as React from 'react';
import { toast } from 'sonner';
import { EngineSettingsPanel } from '@/components/analysis/engine-settings-panel';
import { useTheme } from '@/components/theme/theme-provider';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { clearChesscomUserCache } from '@/features/chesscom/user-cache';
import { getOpeningDatabaseSize } from '@/features/openings/detect';
import { PLAYBACK_SPEEDS } from '@/features/playback/playback';
import { useSettings, type BoardTheme } from '@/features/settings/settings-context';
import { downloadText } from '@/lib/download';
import { clearAllLocalData, countLocalData, listAnalyses, listGames } from '@/lib/storage/repository';
import { cn } from '@/lib/utils';

const BOARD_THEMES: Array<{ id: BoardTheme; label: string; light: string; dark: string }> = [
  { id: 'forest', label: 'Forest', light: '#efdec1', dark: '#507f67' },
  { id: 'walnut', label: 'Walnut', light: '#f0d9b5', dark: '#a5714b' },
  { id: 'slate', label: 'Slate', light: '#dfe4e0', dark: '#63776d' },
  { id: 'midnight', label: 'Midnight', light: '#aab7c4', dark: '#3f5368' },
];

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function ToggleRow({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-border/60 py-3.5 last:border-b-0 last:pb-0 first:pt-0">
      <div>
        <p className="text-[0.86rem] font-bold text-foreground">{title}</p>
        <p className="mt-1 text-[0.76rem] leading-relaxed text-muted-foreground">{description}</p>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={title} className="mt-0.5 shrink-0" />
    </div>
  );
}

export function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const { engine, preferences, updatePreferences, resetPreferences, resetEngine } = useSettings();
  const [counts, setCounts] = React.useState<{ games: number; analyses: number } | null>(null);
  const [usage, setUsage] = React.useState<{ used: number; quota: number } | null>(null);
  const [clearOpen, setClearOpen] = React.useState(false);
  const [clearing, setClearing] = React.useState(false);
  const [exporting, setExporting] = React.useState(false);
  const openingCount = React.useMemo(() => getOpeningDatabaseSize(), []);

  const refreshStorage = React.useCallback(async () => {
    try {
      const [dataCounts, estimate] = await Promise.all([
        countLocalData(),
        navigator.storage?.estimate ? navigator.storage.estimate() : Promise.resolve(null),
      ]);
      setCounts(dataCounts);
      if (estimate && typeof estimate.usage === 'number') {
        setUsage({ used: estimate.usage, quota: estimate.quota ?? 0 });
      }
    } catch {
      setCounts(null);
    }
  }, []);

  React.useEffect(() => {
    void refreshStorage();
  }, [refreshStorage]);

  const exportBackup = async () => {
    setExporting(true);
    try {
      const [games, analyses] = await Promise.all([listGames(), listAnalyses()]);
      const payload = {
        app: 'KnightScope',
        version: 1,
        exportedAt: new Date().toISOString(),
        games,
        analyses,
      };
      const stamp = new Date().toISOString().slice(0, 10);
      downloadText(`knightscope-backup-${stamp}.json`, JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
      toast.success('Local library backup downloaded');
    } catch {
      toast.error('The backup could not be created.');
    } finally {
      setExporting(false);
    }
  };

  const clearLocalData = async () => {
    setClearing(true);
    try {
      await clearAllLocalData();
      try {
        const keys: string[] = [];
        for (let i = 0; i < window.localStorage.length; i += 1) {
          const key = window.localStorage.key(i);
          if (key && key.startsWith('knightscope:practice:')) keys.push(key);
        }
        for (const key of keys) window.localStorage.removeItem(key);
        window.sessionStorage.removeItem('knightscope:analysis-queue');
        clearChesscomUserCache();
      } catch {
        // Ignore storage access failures.
      }
      toast.success('Saved games, analyses and practice progress were cleared from this browser');
      setClearOpen(false);
      await refreshStorage();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Local data could not be cleared.');
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
        <div className="paper-grid absolute inset-0 opacity-30 [mask-image:linear-gradient(to_bottom,black,transparent_45%)]" />
        <div className="absolute -right-40 -top-32 size-[460px] rounded-full bg-[radial-gradient(circle,rgba(23,105,76,0.11),transparent_66%)]" />
      </div>

      <div className="mx-auto max-w-[1180px] px-4 pb-16 pt-8 sm:px-6 sm:pt-10 lg:px-8 lg:pb-24">
        <div className="max-w-2xl">
          <p className="inline-flex items-center gap-2 text-[0.68rem] font-bold uppercase tracking-[0.2em] text-primary">
            <span className="h-px w-6 bg-primary/50" />
            Settings
          </p>
          <h1 className="mt-4 font-display text-[clamp(2.25rem,5vw,3.55rem)] font-semibold leading-[0.99] tracking-[-0.04em]">
            Make KnightScope yours.
          </h1>
          <p className="mt-3.5 text-[0.95rem] leading-relaxed text-muted-foreground">
            Tune how Stockfish searches, choose how the board looks and manage the data stored in this browser. Preferences are saved on
            this device only.
          </p>
        </div>

        <div className="mt-8 grid items-start gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(320px,0.75fr)]">
          {/* Engine settings */}
          <section className="rounded-[1.6rem] border border-border/80 bg-card p-5 shadow-soft sm:p-6" aria-label="Engine settings">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <SlidersHorizontal className="size-5" />
                </span>
                <div>
                  <h2 className="font-display text-[1.55rem] font-semibold leading-tight tracking-tight">Engine &amp; analysis</h2>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                    Start with a preset, then open Advanced only if you want finer control. Changes apply to the live board immediately; game
                    reviews use the settings active when you start them.
                  </p>
                </div>
              </div>
              <Button type="button" variant="ghost" size="sm" onClick={resetEngine} className="shrink-0">
                <RotateCcw className="size-3.5" />
                Reset engine
              </Button>
            </div>
            <div className="mt-6">
              <EngineSettingsPanel />
            </div>
            <p className="mt-5 flex items-start gap-2 rounded-xl border border-border/70 bg-elevated/50 px-3.5 py-3 text-[0.74rem] leading-relaxed text-muted-foreground">
              <Info className="mt-0.5 size-3.5 shrink-0 text-primary" />
              Preset: <strong className="text-foreground">{engine.preset === 'custom' ? 'Custom' : engine.preset[0]!.toUpperCase() + engine.preset.slice(1)}</strong>.
              Full-game reviews always use two passes: a quick scan of every position, then a deeper multi-candidate look at the biggest swings.
            </p>
          </section>

          <div className="space-y-5">
            {/* Appearance */}
            <section className="rounded-[1.6rem] border border-border/80 bg-card p-5 shadow-soft sm:p-6" aria-label="Appearance settings">
              <div className="flex items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-gold/15 text-[#8b6526] dark:text-gold">
                  <Palette className="size-5" />
                </span>
                <div>
                  <h2 className="font-display text-[1.45rem] font-semibold leading-tight tracking-tight">Appearance</h2>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">Choose a light or dark interface and a board palette you enjoy reading.</p>
                </div>
              </div>

              <div className="mt-5">
                <p className="mb-2.5 text-[0.68rem] font-bold uppercase tracking-[0.14em] text-muted-foreground">Interface theme</p>
                <div className="grid grid-cols-2 gap-2.5">
                  {(
                    [
                      { id: 'light' as const, label: 'Warm paper', icon: Sun, bg: '#f4efe5', fg: '#17251f', accent: '#17694c' },
                      { id: 'dark' as const, label: 'Deep forest', icon: Moon, bg: '#0c1310', fg: '#edf0e8', accent: '#58c79b' },
                    ]
                  ).map((option) => {
                    const active = theme === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setTheme(option.id)}
                        className={cn(
                          'group relative overflow-hidden rounded-2xl border p-3 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          active ? 'border-primary ring-2 ring-primary/25' : 'border-border hover:border-foreground/20',
                        )}
                      >
                        <div className="flex h-16 items-center justify-center rounded-xl border border-black/5" style={{ backgroundColor: option.bg }}>
                          <div className="w-[72%] space-y-1.5">
                            <div className="h-2 w-1/2 rounded-full" style={{ backgroundColor: option.fg, opacity: 0.85 }} />
                            <div className="h-1.5 w-4/5 rounded-full" style={{ backgroundColor: option.fg, opacity: 0.35 }} />
                            <div className="h-4 w-16 rounded-full" style={{ backgroundColor: option.accent }} />
                          </div>
                        </div>
                        <div className="mt-2.5 flex items-center justify-between">
                          <span className="inline-flex items-center gap-1.5 text-[0.8rem] font-bold">
                            <option.icon className="size-3.5 text-muted-foreground" />
                            {option.label}
                          </span>
                          {active && <Check className="size-4 text-primary" strokeWidth={3} />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-5">
                <p className="mb-2.5 text-[0.68rem] font-bold uppercase tracking-[0.14em] text-muted-foreground">Board palette</p>
                <div className="grid grid-cols-2 gap-2.5">
                  {BOARD_THEMES.map((board) => {
                    const active = preferences.boardTheme === board.id;
                    return (
                      <button
                        key={board.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => updatePreferences({ boardTheme: board.id })}
                        className={cn(
                          'rounded-2xl border p-2.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          active ? 'border-primary ring-2 ring-primary/25' : 'border-border hover:border-foreground/20',
                        )}
                      >
                        <div className="grid aspect-[2/1] grid-cols-4 grid-rows-2 overflow-hidden rounded-xl border border-black/5">
                          {Array.from({ length: 8 }).map((_, index) => {
                            const row = Math.floor(index / 4);
                            const col = index % 4;
                            return <span key={index} style={{ backgroundColor: (row + col) % 2 === 0 ? board.light : board.dark }} />;
                          })}
                        </div>
                        <span className="mt-2 flex items-center justify-between text-[0.78rem] font-bold">
                          {board.label}
                          {active && <Check className="size-3.5 text-primary" strokeWidth={3} />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-5">
                <p className="mb-2.5 flex items-center gap-1.5 text-[0.68rem] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                  <Volume2 className="size-3.5 text-primary" />
                  Game playback speed
                </p>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Playback speed">
                  {PLAYBACK_SPEEDS.map((speed) => {
                    const active = preferences.playbackSpeed === speed.value;
                    return (
                      <button
                        key={speed.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => updatePreferences({ playbackSpeed: speed.value })}
                        className={cn(
                          'rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          active ? 'border-primary bg-primary/10 text-foreground' : 'border-border bg-elevated/50 text-muted-foreground hover:border-foreground/20',
                        )}
                      >
                        <span className="block font-mono text-[0.78rem] font-bold">{speed.label}</span>
                        <span className="mt-0.5 block text-[0.64rem] font-semibold">{speed.name}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-[0.7rem] leading-relaxed text-muted-foreground">
                  “Play through the game” waits {(PLAYBACK_SPEEDS.find((speed) => speed.value === preferences.playbackSpeed)?.delayMs ?? 1200) / 1000} seconds per move at the selected speed.
                </p>
              </div>

              <div className="mt-5">
                <ToggleRow
                  title="Show board coordinates"
                  description="Display file letters and rank numbers along the edges of the board."
                  checked={preferences.showCoordinates}
                  onChange={(checked) => updatePreferences({ showCoordinates: checked })}
                />
                <ToggleRow
                  title="Show best-move arrow"
                  description="Draw the engine’s preferred move on the analysis board and in saved reviews."
                  checked={preferences.showEngineHints}
                  onChange={(checked) => updatePreferences({ showEngineHints: checked })}
                />
                <ToggleRow
                  title="Auto-start reviews from links"
                  description="When you choose “Analyze game”, begin the local review immediately instead of waiting for a second click."
                  checked={preferences.autoAnalyze}
                  onChange={(checked) => updatePreferences({ autoAnalyze: checked })}
                />
                <ToggleRow
                  title="Move sounds"
                  description="Play chess-style sounds for moves, captures, castling, checks and promotion while stepping through or replaying games."
                  checked={preferences.soundEnabled}
                  onChange={(checked) => updatePreferences({ soundEnabled: checked })}
                />
                <ToggleRow
                  title="Coach mode"
                  description="Show plain-language lessons, questions and explanations alongside the board in the analysis workspace, full review and bot play arena."
                  checked={preferences.coachMode}
                  onChange={(checked) => updatePreferences({ coachMode: checked })}
                />
                <ToggleRow
                  title="Coach voice"
                  description="Read new coach lessons and bot-game feedback aloud using your browser’s installed speech voices."
                  checked={preferences.coachVoice}
                  onChange={(checked) => updatePreferences({ coachVoice: checked })}
                />
              </div>
              <button
                type="button"
                onClick={resetPreferences}
                className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                <RotateCcw className="size-3" />
                Reset appearance &amp; board preferences
              </button>
            </section>

            {/* Privacy & data */}
            <section className="rounded-[1.6rem] border border-border/80 bg-card p-5 shadow-soft sm:p-6" aria-label="Privacy and local data">
              <div className="flex items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <HardDrive className="size-5" />
                </span>
                <div>
                  <h2 className="font-display text-[1.45rem] font-semibold leading-tight tracking-tight">Privacy &amp; local data</h2>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">Your library lives in IndexedDB inside this browser profile. Nothing is synced anywhere.</p>
                </div>
              </div>

              <dl className="mt-5 grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl border border-border/70 bg-elevated/55 px-3.5 py-3">
                  <dt className="text-[0.64rem] font-bold uppercase tracking-[0.12em] text-muted-foreground">Saved games</dt>
                  <dd className="mt-1 font-display text-2xl font-semibold">{counts ? counts.games : '—'}</dd>
                </div>
                <div className="rounded-2xl border border-border/70 bg-elevated/55 px-3.5 py-3">
                  <dt className="text-[0.64rem] font-bold uppercase tracking-[0.12em] text-muted-foreground">Saved analyses</dt>
                  <dd className="mt-1 font-display text-2xl font-semibold">{counts ? counts.analyses : '—'}</dd>
                </div>
                <div className="col-span-2 rounded-2xl border border-border/70 bg-elevated/55 px-3.5 py-3">
                  <dt className="flex items-center justify-between text-[0.64rem] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                    <span>Browser storage used</span>
                    <Database className="size-3.5" />
                  </dt>
                  <dd className="mt-1 flex items-baseline justify-between gap-2">
                    <span className="font-mono text-sm font-bold">{usage ? `${formatBytes(usage.used)}${usage.quota ? ` of ~${formatBytes(usage.quota)}` : ''}` : 'Not reported by this browser'}</span>
                    <button type="button" onClick={() => void refreshStorage()} className="text-[0.7rem] font-semibold text-primary underline-offset-4 hover:underline">Refresh</button>
                  </dd>
                </div>
              </dl>

              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <Button type="button" variant="outline" onClick={() => void exportBackup()} disabled={exporting} className="flex-1 bg-card">
                  {exporting ? <LoaderCircle className="size-4 animate-spin" /> : <Download className="size-4" />}
                  Download JSON backup
                </Button>
                <Button type="button" variant="outline" onClick={() => setClearOpen(true)} className="flex-1 border-destructive/30 text-destructive hover:border-destructive/50 hover:bg-destructive/8 hover:text-destructive">
                  <Trash2 className="size-4" />
                  Clear local data
                </Button>
              </div>
              <p className="mt-3 flex items-start gap-2 text-[0.72rem] leading-relaxed text-muted-foreground">
                <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-primary" />
                Clearing local data removes saved games, analyses and practice progress from this browser. It does not affect your Chess.com account or
                exported files.
              </p>
            </section>

            {/* About */}
            <section className="rounded-[1.6rem] border border-border/80 bg-elevated/45 p-5 sm:p-6" aria-label="About KnightScope">
              <div className="flex items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-secondary text-muted-foreground">
                  <Monitor className="size-5" />
                </span>
                <div>
                  <h2 className="font-display text-[1.35rem] font-semibold leading-tight tracking-tight">About this build</h2>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">KnightScope 1.0 · Stockfish 19 Lite WASM with NNUE · {openingCount.toLocaleString('en-US')} local ECO opening lines.</p>
                </div>
              </div>
              <ul className="mt-4 space-y-2 text-[0.78rem]">
                {[
                  { label: 'Stockfish.js 19 (GPLv3) by Nathan Rugg / Chess.com, LLC', href: 'https://github.com/nmrugg/stockfish.js' },
                  { label: 'chess.js — chess rules, PGN parsing and FEN handling', href: 'https://github.com/jhlywa/chess.js' },
                  { label: 'Lichess chess-openings (CC0) — bundled ECO opening book', href: 'https://github.com/lichess-org/chess-openings' },
                  { label: 'Chess.com Published Data API — public player and game lookups', href: 'https://www.chess.com/news/view/published-data-api' },
                ].map((item) => (
                  <li key={item.href}>
                    <a href={item.href} target="_blank" rel="noreferrer noopener" className="inline-flex items-start gap-1.5 text-muted-foreground transition-colors hover:text-primary">
                      <ExternalLink className="mt-0.5 size-3 shrink-0" />
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-[0.7rem] leading-relaxed text-muted-foreground">
                KnightScope is an independent project, not affiliated with Chess.com. Accuracy and move classifications are transparent heuristics — not
                Chess.com’s proprietary metrics. Chess piece artwork by Colin Burnett (CC BY-SA).
              </p>
            </section>
          </div>
        </div>
      </div>

      <Dialog open={clearOpen} onOpenChange={(open) => !open && !clearing && setClearOpen(false)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Clear all local KnightScope data?</DialogTitle>
            <DialogDescription>
              This permanently removes {counts?.games ?? 0} saved game{counts?.games === 1 ? '' : 's'}, {counts?.analyses ?? 0} saved analys{(counts?.analyses ?? 0) === 1 ? 'is' : 'es'} and all Practice Your Mistakes
              progress from this browser. Download a backup first if you want to keep a copy. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-start gap-2 rounded-xl border border-destructive/25 bg-destructive/8 px-3.5 py-3 text-[0.78rem] leading-relaxed text-muted-foreground">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
            Your Chess.com account, exported PGN files and engine settings are not affected.
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setClearOpen(false)} disabled={clearing}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" onClick={() => void clearLocalData()} disabled={clearing}>
              {clearing ? <LoaderCircle className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
              Clear everything
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
