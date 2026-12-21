import { AtSign, ClipboardPaste, Lock, ShieldCheck, Target, UploadCloud, Zap } from 'lucide-react';
import * as React from 'react';
import { useSearchParams } from 'react-router';
import { ChesscomBrowser } from '@/features/chesscom/chesscom-browser';
import { FenStudio } from '@/features/fen/fen-studio';
import { PgnImportPanel } from '@/features/pgn/pgn-import-panel';
import { cn } from '@/lib/utils';

type EntryMode = 'chesscom' | 'upload' | 'paste' | 'fen';

const TABS: Array<{ id: EntryMode; label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'chesscom', label: 'Chess.com username', shortLabel: 'Chess.com', icon: AtSign },
  { id: 'upload', label: 'Upload PGN file', shortLabel: 'Upload PGN', icon: UploadCloud },
  { id: 'paste', label: 'Paste PGN', shortLabel: 'Paste PGN', icon: ClipboardPaste },
  { id: 'fen', label: 'FEN position', shortLabel: 'FEN', icon: Target },
];

function isMode(value: string | null): value is EntryMode {
  return value === 'chesscom' || value === 'upload' || value === 'paste' || value === 'fen';
}

export function AnalyzePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawMode = searchParams.get('mode');
  const mode: EntryMode = isMode(rawMode) ? rawMode : 'chesscom';
  const initialUsername = searchParams.get('username') ?? '';
  const initialFen = searchParams.get('fen') ?? undefined;
  const heading = TABS.find((tab) => tab.id === mode) ?? TABS[0]!;

  const selectMode = (next: EntryMode) => {
    if (next === mode) return;
    const params = new URLSearchParams();
    params.set('mode', next);
    setSearchParams(params, { replace: true });
  };

  return (
    <div className="relative isolate overflow-hidden">
      <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
        <div className="paper-grid absolute inset-0 opacity-40 [mask-image:linear-gradient(to_bottom,black,transparent_56%)]" />
        <div className="absolute -right-48 -top-40 size-[560px] rounded-full bg-[radial-gradient(circle,rgba(23,105,76,0.13),transparent_66%)]" />
        <div className="absolute -left-40 top-72 size-[420px] rounded-full bg-[radial-gradient(circle,rgba(184,137,60,0.1),transparent_68%)]" />
      </div>

      <div className="mx-auto max-w-[1280px] px-4 pb-14 pt-8 sm:px-6 sm:pt-10 lg:px-8 lg:pb-20">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-2 text-[0.68rem] font-bold uppercase tracking-[0.2em] text-primary">
              <span className="h-px w-6 bg-primary/50" />
              Analysis studio
            </p>
            <h1 className="mt-4 font-display text-[clamp(2.25rem,5vw,3.65rem)] font-semibold leading-[0.98] tracking-[-0.04em]">
              {mode === 'fen' ? 'Analyze any position.' : mode === 'chesscom' ? 'Start with your Chess.com games.' : 'Bring a PGN. Leave with understanding.'}
            </h1>
            <p className="mt-3.5 max-w-xl text-[0.95rem] leading-relaxed text-muted-foreground">
              {mode === 'chesscom' &&
                'Look up a public Chess.com profile, browse monthly archives and send one game — or a whole archive — to Stockfish running locally in this tab.'}
              {mode === 'upload' && 'Drop a single game or a multi-game PGN collection. Every game is validated move by move before a full review begins.'}
              {mode === 'paste' && 'Paste PGN notation from anywhere: headers, comments, clock annotations, variations and multi-game collections are supported.'}
              {mode === 'fen' && 'Paste a FEN string or arrange pieces on the board. Stockfish evaluates the position live, with best moves, alternatives and principal variations — all on this device.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 text-[0.7rem] font-semibold text-muted-foreground">
            {[
              { icon: Zap, label: 'Stockfish 19 WASM' },
              { icon: Lock, label: 'No account' },
              { icon: ShieldCheck, label: 'Analyzed on-device' },
            ].map((item) => (
              <span key={item.label} className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-card/80 px-3 py-1.5 backdrop-blur">
                <item.icon className="size-3.5 text-primary" />
                {item.label}
              </span>
            ))}
          </div>
        </div>

        {/* Entry mode tabs */}
        <div className="mt-8 rounded-[1.6rem] border border-border/80 bg-card/80 p-2 shadow-soft backdrop-blur sm:p-2.5">
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4" role="tablist" aria-label="Analysis entry method">
            {TABS.map((tab) => {
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => selectMode(tab.id)}
                  className={cn(
                    'group flex items-center justify-center gap-2 rounded-2xl px-3 py-3 text-[0.82rem] font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-[0.86rem]',
                    active
                      ? 'bg-primary text-primary-foreground shadow-[0_8px_20px_-12px_color-mix(in_srgb,var(--primary)_70%,transparent)]'
                      : 'text-muted-foreground hover:bg-secondary/70 hover:text-foreground',
                  )}
                >
                  <tab.icon className={cn('size-4 transition-transform', active ? 'scale-110' : 'group-hover:scale-105')} />
                  <span className="hidden sm:inline">{tab.label}</span>
                  <span className="sm:hidden">{tab.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-6" role="tabpanel" aria-label={heading.label}>
          {mode === 'chesscom' && <ChesscomBrowser key={`chesscom-${initialUsername}`} initialUsername={initialUsername} />}
          {mode === 'upload' && <PgnImportPanel key="upload" initialMode="upload" startImport={searchParams.get('import') === '1'} />}
          {mode === 'paste' && <PgnImportPanel key="paste" initialMode="paste" startImport={searchParams.get('import') === '1'} />}
          {mode === 'fen' && <FenStudio key={`fen-${initialFen ?? 'start'}`} initialFen={initialFen} />}
        </div>
      </div>
    </div>
  );
}
