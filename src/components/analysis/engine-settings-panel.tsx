import { ChevronDown, Gauge, Microscope, RotateCcw, Scale, SlidersHorizontal, Zap } from 'lucide-react';
import * as React from 'react';
import { Switch } from '@/components/ui/switch';
import { Slider } from '@/components/ui/slider';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
  ENGINE_LIMITS,
  PRESET_META,
  availableThreads,
  effectiveThreads,
  isMultiThreadSupported,
  type PresetName,
} from '@/features/engine/config';
import { useSettings } from '@/features/settings/settings-context';
import { cn } from '@/lib/utils';

const PRESET_ICONS: Record<PresetName, React.ComponentType<{ className?: string }>> = {
  quick: Zap,
  normal: Scale,
  deep: Microscope,
  custom: SlidersHorizontal,
};

const PRESET_ORDER: PresetName[] = ['quick', 'normal', 'deep', 'custom'];

function Row({
  label,
  value,
  hint,
  children,
}: {
  label: string;
  value: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[0.82rem] font-semibold text-foreground">{label}</span>
        <span className="rounded-md bg-secondary px-2 py-0.5 font-mono text-[0.72rem] font-bold text-foreground">{value}</span>
      </div>
      <div className="mt-2.5">{children}</div>
      {hint && <p className="mt-1.5 text-[0.7rem] leading-relaxed text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function EngineSettingsPanel({
  disabled = false,
  className,
  defaultAdvancedOpen = false,
}: {
  disabled?: boolean;
  className?: string;
  defaultAdvancedOpen?: boolean;
}) {
  const { engine, selectPreset, updateEngine, resetEngine } = useSettings();
  const cores = React.useMemo(() => availableThreads(), []);
  const multiSupported = isMultiThreadSupported();
  const effective = effectiveThreads(engine);
  const approxSeconds = ((engine.quickMovetimeMs * 81 + engine.deepMovetimeMs * engine.deepMoves * 2) / 1000);
  const presetMeta = engine.preset === 'custom' ? null : PRESET_META[engine.preset];

  return (
    <div className={cn('space-y-6', className)}>
      <div>
        <div className="flex items-center justify-between gap-3">
          <p className="text-[0.7rem] font-bold uppercase tracking-[0.15em] text-muted-foreground">Analysis preset</p>
          {engine.preset !== 'normal' && (
            <button
              type="button"
              onClick={resetEngine}
              disabled={disabled}
              className="inline-flex items-center gap-1 text-xs font-semibold text-primary underline-offset-4 hover:underline disabled:opacity-50"
            >
              <RotateCcw className="size-3" />
              Reset
            </button>
          )}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {PRESET_ORDER.map((preset) => {
            const Icon = PRESET_ICONS[preset];
            const active = engine.preset === preset;
            const meta = preset === 'custom' ? null : PRESET_META[preset];
            return (
              <button
                key={preset}
                type="button"
                disabled={disabled}
                onClick={() => {
                  if (preset === 'custom') updateEngine({ preset: 'custom' });
                  else selectPreset(preset);
                }}
                aria-pressed={active}
                className={cn(
                  'group flex flex-col items-start gap-1.5 rounded-2xl border px-3.5 py-3 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60',
                  active
                    ? 'border-primary/60 bg-primary/8 shadow-[0_0_0_1px_color-mix(in_srgb,var(--primary)_35%,transparent)]'
                    : 'border-border bg-elevated/60 hover:border-foreground/20 hover:bg-elevated',
                )}
              >
                <span className={cn('flex size-8 items-center justify-center rounded-xl transition-colors', active ? 'bg-primary text-primary-foreground' : 'bg-secondary text-muted-foreground group-hover:text-foreground')}>
                  <Icon className="size-4" />
                </span>
                <span className="text-sm font-bold text-foreground">{preset === 'custom' ? 'Custom' : meta?.label}</span>
                <span className="text-[0.66rem] font-medium leading-snug text-muted-foreground">
                  {preset === 'custom' ? 'Your own values' : meta?.tagline}
                </span>
              </button>
            );
          })}
        </div>
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
          {presetMeta
            ? `${presetMeta.detail} ${presetMeta.depth} · ${presetMeta.candidates}.`
            : 'Custom settings. Changing any slider keeps you in Custom mode; pick a preset to return to a tuned starting point.'}
        </p>
      </div>

      <div className="space-y-5 rounded-2xl border border-border/80 bg-elevated/45 p-4 sm:p-5">
        <Row label="Search depth" value={`${engine.depth} ply`} hint="Interactive board analysis stops at this depth, or when the time limit is reached — whichever comes first.">
          <Slider
            value={[engine.depth]}
            min={ENGINE_LIMITS.depth.min}
            max={ENGINE_LIMITS.depth.max}
            step={1}
            disabled={disabled}
            onValueChange={(value) => updateEngine({ depth: value[0] ?? engine.depth })}
            aria-label="Search depth"
          />
          <div className="mt-1 flex justify-between font-mono text-[0.62rem] text-muted-foreground/70">
            <span>{ENGINE_LIMITS.depth.min}</span>
            <span>{ENGINE_LIMITS.depth.max}</span>
          </div>
        </Row>

        <Row
          label="Analysis time"
          value={`${(engine.movetimeMs / 1000).toFixed(1)} s`}
          hint="The maximum time Stockfish may spend on the current board position. Shorter times keep navigation snappy on phones."
        >
          <Slider
            value={[engine.movetimeMs]}
            min={ENGINE_LIMITS.movetimeMs.min}
            max={ENGINE_LIMITS.movetimeMs.max}
            step={100}
            disabled={disabled}
            onValueChange={(value) => updateEngine({ movetimeMs: value[0] ?? engine.movetimeMs })}
            aria-label="Analysis time in milliseconds"
          />
          <div className="mt-1 flex justify-between font-mono text-[0.62rem] text-muted-foreground/70">
            <span>0.2 s</span>
            <span>8.0 s</span>
          </div>
        </Row>

        <Row
          label="Candidate moves (MultiPV)"
          value={`${engine.multipv} line${engine.multipv > 1 ? 's' : ''}`}
          hint="How many engine-approved alternatives to show for the current position and for key moments in a full-game review."
        >
          <Slider
            value={[engine.multipv]}
            min={ENGINE_LIMITS.multipv.min}
            max={ENGINE_LIMITS.multipv.max}
            step={1}
            disabled={disabled}
            onValueChange={(value) => updateEngine({ multipv: value[0] ?? engine.multipv })}
            aria-label="Number of candidate moves"
          />
          <div className="mt-1 flex justify-between font-mono text-[0.62rem] text-muted-foreground/70">
            <span>1</span>
            <span>5</span>
          </div>
        </Row>

        <div className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-card px-3.5 py-3">
          <div>
            <p className="text-xs font-bold text-foreground">Full-game review passes</p>
            <p className="mt-0.5 text-[0.7rem] leading-relaxed text-muted-foreground">
              Quick {engine.quickDepth} ply / {(engine.quickMovetimeMs / 1000).toFixed(2)} s · Deep {engine.deepDepth} ply / {(engine.deepMovetimeMs / 1000).toFixed(2)} s on {engine.deepMoves} key move{engine.deepMoves === 1 ? '' : 's'}
            </p>
          </div>
          <span className="shrink-0 rounded-lg bg-secondary px-2.5 py-1 font-mono text-[0.68rem] font-bold text-foreground" title="Very rough worst-case estimate for an 80-ply game">
            ~{Math.round(approxSeconds)}s / 80 ply
          </span>
        </div>
      </div>

      <Collapsible defaultOpen={defaultAdvancedOpen}>
        <CollapsibleTrigger className="group flex w-full items-center justify-between rounded-xl border border-border/70 bg-card px-4 py-3 text-left text-sm font-semibold transition-colors hover:bg-secondary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="inline-flex items-center gap-2">
            <Gauge className="size-4 text-primary" />
            Advanced engine settings
            <span className="rounded-full bg-secondary px-2 py-0.5 text-[0.62rem] font-bold uppercase tracking-[0.08em] text-muted-foreground">Optional</span>
          </span>
          <ChevronDown className="size-4 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180" />
        </CollapsibleTrigger>
        <CollapsibleContent className="overflow-hidden">
          <div className="mt-3 space-y-5 rounded-2xl border border-border/80 bg-elevated/45 p-4 sm:p-5">
            <Row
              label="Engine strength"
              value={engine.skill >= 20 ? 'Full strength' : `Skill ${engine.skill} / 20`}
              hint="Skill 20 is Stockfish at full strength. Lower levels deliberately weaken the engine — useful for sparring, but move classifications become less authoritative."
            >
              <Slider
                value={[engine.skill]}
                min={ENGINE_LIMITS.skill.min}
                max={ENGINE_LIMITS.skill.max}
                step={1}
                disabled={disabled}
                onValueChange={(value) => updateEngine({ skill: value[0] ?? engine.skill })}
                aria-label="Engine skill level"
              />
            </Row>

            <div className="rounded-xl border border-border/70 bg-card p-3.5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-[0.82rem] font-semibold text-foreground">Multi-threaded Stockfish</p>
                  <p className="mt-1 text-[0.7rem] leading-relaxed text-muted-foreground">
                    Use the multi-threaded WASM build for full-game reviews when the page is cross-origin isolated. Interactive board analysis always stays single-threaded.
                  </p>
                </div>
                <Switch
                  checked={engine.allowMultithread}
                  disabled={disabled}
                  onCheckedChange={(checked) => updateEngine({ allowMultithread: checked })}
                  aria-label="Allow multi-threaded Stockfish for game reviews"
                />
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-[0.68rem] font-semibold">
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1',
                    multiSupported ? 'bg-primary/10 text-primary' : 'bg-gold/15 text-[#8b6526] dark:text-gold',
                  )}
                >
                  <span className={cn('size-1.5 rounded-full', multiSupported ? 'bg-primary' : 'bg-gold')} />
                  {multiSupported ? 'Cross-origin isolated — threads available' : 'Not cross-origin isolated — single-threaded fallback'}
                </span>
                <span className="rounded-full bg-secondary px-2.5 py-1 text-muted-foreground">
                  Effective: {effective.multithread ? `${effective.threads} thread${effective.threads > 1 ? 's' : ''}` : '1 thread'} · {cores} logical core{cores > 1 ? 's' : ''} detected
                </span>
              </div>
              {engine.allowMultithread && multiSupported && (
                <div className="mt-4">
                  <Row label="Threads for game review" value={`${Math.min(engine.threads, cores)} of ${cores}`}>
                    <Slider
                      value={[Math.min(engine.threads, cores)]}
                      min={1}
                      max={Math.max(1, cores)}
                      step={1}
                      disabled={disabled}
                      onValueChange={(value) => updateEngine({ threads: value[0] ?? engine.threads })}
                      aria-label="Engine threads"
                    />
                  </Row>
                </div>
              )}
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <Row label="Quick-pass depth" value={`${engine.quickDepth} ply`} hint="Every position gets this first-pass scan.">
                <Slider
                  value={[engine.quickDepth]}
                  min={ENGINE_LIMITS.quickDepth.min}
                  max={ENGINE_LIMITS.quickDepth.max}
                  step={1}
                  disabled={disabled}
                  onValueChange={(value) => updateEngine({ quickDepth: value[0] ?? engine.quickDepth })}
                  aria-label="Quick pass depth"
                />
              </Row>
              <Row label="Quick-pass time" value={`${engine.quickMovetimeMs} ms`} hint="Per-position clock limit for the quick scan.">
                <Slider
                  value={[engine.quickMovetimeMs]}
                  min={ENGINE_LIMITS.quickMovetimeMs.min}
                  max={ENGINE_LIMITS.quickMovetimeMs.max}
                  step={10}
                  disabled={disabled}
                  onValueChange={(value) => updateEngine({ quickMovetimeMs: value[0] ?? engine.quickMovetimeMs })}
                  aria-label="Quick pass time limit"
                />
              </Row>
              <Row label="Deep-pass depth" value={`${engine.deepDepth} ply`} hint="Key positions get a deeper MultiPV search.">
                <Slider
                  value={[engine.deepDepth]}
                  min={ENGINE_LIMITS.deepDepth.min}
                  max={ENGINE_LIMITS.deepDepth.max}
                  step={1}
                  disabled={disabled}
                  onValueChange={(value) => updateEngine({ deepDepth: value[0] ?? engine.deepDepth })}
                  aria-label="Deep pass depth"
                />
              </Row>
              <Row label="Deep-pass time" value={`${engine.deepMovetimeMs} ms`} hint="Per-position clock limit for each key position.">
                <Slider
                  value={[engine.deepMovetimeMs]}
                  min={ENGINE_LIMITS.deepMovetimeMs.min}
                  max={ENGINE_LIMITS.deepMovetimeMs.max}
                  step={50}
                  disabled={disabled}
                  onValueChange={(value) => updateEngine({ deepMovetimeMs: value[0] ?? engine.deepMovetimeMs })}
                  aria-label="Deep pass time limit"
                />
              </Row>
            </div>

            <Row
              label="Key moves to review deeply"
              value={`${engine.deepMoves} move${engine.deepMoves === 1 ? '' : 's'}`}
              hint="The biggest swings are chosen from the quick pass; both sides of each chosen move are then re-evaluated more deeply. Set to 0 for a quick-only review."
            >
              <Slider
                value={[engine.deepMoves]}
                min={ENGINE_LIMITS.deepMoves.min}
                max={ENGINE_LIMITS.deepMoves.max}
                step={1}
                disabled={disabled}
                onValueChange={(value) => updateEngine({ deepMoves: value[0] ?? engine.deepMoves })}
                aria-label="Number of key moves to analyze deeply"
              />
            </Row>

            <p className="text-[0.7rem] leading-relaxed text-muted-foreground">
              Full-game timing is a rough worst case for an 80-ply game. Stockfish usually hits the depth limit before the clock, and
              devices vary. A phone will take longer than a laptop; use Quick if you are in a hurry.
            </p>
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}
