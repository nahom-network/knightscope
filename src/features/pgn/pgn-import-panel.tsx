import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ClipboardPaste,
  FileText,
  FolderOpen,
  LoaderCircle,
  Save,
  ShieldCheck,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import * as React from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { startBatchReviews } from '@/features/game-analysis/review-runner';
import { useSettings } from '@/features/settings/settings-context';
import { clearAnalysisQueue, type QueueEntry } from '@/lib/analysis-queue';
import { gameDisplayInfo, parseRating } from '@/lib/chess/game';
import type { GameRecord } from '@/lib/chess/types';
import { saveGames } from '@/lib/storage/repository';
import { cn, formatDate } from '@/lib/utils';
import { MAX_PGN_CHARS, clearPgnDraft, readPgnDraft, readPgnFile } from './draft';
import { parsePgn, type PgnParseIssue, type ParsePgnResult } from './parser';

const SAMPLE_PGN = `[Event "Paris Opera House"]
[Site "Paris FRA"]
[Date "1858.11.02"]
[Round "?"]
[White "Paul Morphy"]
[Black "Duke of Brunswick and Count Isouard"]
[Result "1-0"]
[ECO "C41"]
[Opening "Philidor Defense"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7
8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7
14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;

function titleFor(record: GameRecord): string {
  return record.source === 'fen' || record.moves.length === 0 ? 'Position study' : `${record.white} vs ${record.black}`;
}

function GamePreviewCard({
  record,
  index,
  selected,
  onToggle,
  warnings,
}: {
  record: GameRecord;
  index: number;
  selected: boolean;
  onToggle: () => void;
  warnings: number;
}) {
  const info = gameDisplayInfo(record);
  const whiteElo = parseRating(record.headers.WhiteElo);
  const blackElo = parseRating(record.headers.BlackElo);
  const dateLabel = record.playedAt ? formatDate(record.playedAt) : info.dateLabel;
  return (
    <li className={cn('flex items-start gap-3 px-4 py-3.5 transition-colors sm:px-5', selected ? 'bg-primary/[0.045]' : 'hover:bg-secondary/25')}>
      <input
        type="checkbox"
        checked={selected}
        onChange={onToggle}
        className="mt-1 size-4 shrink-0 cursor-pointer accent-[var(--primary)]"
        aria-label={`Select game ${index + 1}: ${info.white} vs ${info.black}`}
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="truncate text-[0.9rem] font-bold text-foreground">
            {info.white}
            {whiteElo !== undefined && <span className="ml-1 font-mono text-[0.7rem] font-semibold text-muted-foreground">({whiteElo})</span>}
            <span className="mx-1.5 font-normal text-muted-foreground">vs</span>
            {info.black}
            {blackElo !== undefined && <span className="ml-1 font-mono text-[0.7rem] font-semibold text-muted-foreground">({blackElo})</span>}
          </p>
          <span
            className={cn(
              'rounded-md border px-1.5 py-0.5 font-mono text-[0.68rem] font-bold',
              record.result === '1-0' || record.result === '0-1'
                ? 'border-foreground/15 bg-foreground/8 text-foreground'
                : 'border-gold/30 bg-gold/12 text-[#8b6526] dark:text-gold',
            )}
          >
            {record.result === '*' ? 'Unfinished' : record.result}
          </span>
        </div>
        <p className="mt-1.5 text-[0.76rem] text-muted-foreground">
          {info.event !== 'Casual game' ? info.event : 'Imported game'} · {dateLabel} · {info.timeControlLabel}
          {record.eco ? ` · ${record.eco}` : ''}
          {record.opening ? ` ${record.opening}` : ''}
        </p>
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[0.68rem] text-muted-foreground">
          <span className="rounded-md bg-secondary px-2 py-0.5 font-semibold">{Math.ceil(record.moves.length / 2)} moves</span>
          <span>Game {index + 1}</span>
          {warnings > 0 && (
            <span className="inline-flex items-center gap-1 text-[#9a712e] dark:text-gold">
              <AlertTriangle className="size-3" />
              {warnings} warning{warnings === 1 ? '' : 's'}
            </span>
          )}
        </div>
      </div>
    </li>
  );
}

export function PgnImportPanel({ initialMode = 'upload', startImport = false }: { initialMode?: 'upload' | 'paste'; startImport?: boolean }) {
  const navigate = useNavigate();
  const { engine: engineConfig } = useSettings();
  const [intakeMode, setIntakeMode] = React.useState<'upload' | 'paste'>(initialMode);
  const [rawText, setRawText] = React.useState('');
  const [pasteText, setPasteText] = React.useState('');
  const [sourceLabel, setSourceLabel] = React.useState('');
  const [sourceKind, setSourceKind] = React.useState<'upload' | 'paste'>('upload');
  const [result, setResult] = React.useState<ParsePgnResult | null>(null);
  const [selected, setSelected] = React.useState<Set<number>>(new Set());
  const [error, setError] = React.useState<string | null>(null);
  const [parsing, setParsing] = React.useState(false);
  const [dragOver, setDragOver] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [showAllIssues, setShowAllIssues] = React.useState(false);
  const [savedNotice, setSavedNotice] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  void startImport;
  const draftConsumedRef = React.useRef(false);
  const parseTimerRef = React.useRef<number | null>(null);

  const runParse = React.useCallback((text: string, label: string, kind: 'upload' | 'paste') => {
    setError(null);
    setSavedNotice(null);
    setParsing(true);
    setResult(null);
    if (parseTimerRef.current) window.clearTimeout(parseTimerRef.current);
    parseTimerRef.current = window.setTimeout(() => {
      try {
        const parsed = parsePgn(text, { source: kind === 'paste' ? 'paste' : 'pgn' });
        setResult(parsed);
        setRawText(text);
        setSourceLabel(label);
        setSourceKind(kind);
        setSelected(new Set(parsed.games.map((_, index) => index)));
        setShowAllIssues(false);
        if (parsed.games.length === 0) {
          setError(parsed.issues.find((issue) => issue.level === 'error')?.message ?? 'No valid games were found in that PGN.');
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'That PGN could not be parsed.');
      } finally {
        setParsing(false);
      }
    }, 30);
  }, []);

  // Text handed over from the landing-page input.
  React.useEffect(() => {
    if (draftConsumedRef.current) return;
    draftConsumedRef.current = true;
    const draft = readPgnDraft();
    if (!draft) return;
    clearPgnDraft();
    if (draft.length > MAX_PGN_CHARS) {
      setError('That PGN is too large to process comfortably in a browser tab.');
      return;
    }
    setPasteText(draft);
    if (initialMode === 'paste') {
      setIntakeMode('paste');
      runParse(draft, 'Pasted PGN', 'paste');
    } else {
      setIntakeMode(initialMode);
      runParse(draft, 'Uploaded PGN file', initialMode === 'upload' ? 'upload' : 'paste');
    }
  }, [initialMode, runParse, startImport]);

  React.useEffect(
    () => () => {
      if (parseTimerRef.current) window.clearTimeout(parseTimerRef.current);
    },
    [],
  );

  const handleFile = async (file: File | undefined | null) => {
    if (!file) return;
    setError(null);
    setSavedNotice(null);
    try {
      const text = await readPgnFile(file);
      setPasteText(text);
      runParse(text, file.name, 'upload');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That file could not be read.');
    }
  };

  const submitPaste = () => {
    const text = pasteText.trim();
    if (!text) {
      setError('Paste a PGN game or collection first.');
      return;
    }
    if (text.length > MAX_PGN_CHARS) {
      setError('That PGN is too large to process comfortably in a browser tab.');
      return;
    }
    runParse(text, 'Pasted PGN', 'paste');
  };

  const resetImport = () => {
    setResult(null);
    setRawText('');
    setError(null);
    setSavedNotice(null);
    setSourceLabel('');
    setSelected(new Set());
    setShowAllIssues(false);
  };

  const toggle = (index: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  const chosenRecords = (result?.games ?? []).filter((_, index) => selected.has(index));

  const analyzeSelected = async () => {
    if (chosenRecords.length === 0 || saving) return;
    setSaving(true);
    try {
      await saveGames(chosenRecords);
      const entries: QueueEntry[] = chosenRecords.map((record) => ({ id: record.id, title: titleFor(record) }));
      if (entries.length > 1) startBatchReviews(entries, engineConfig);
      else clearAnalysisQueue();
      const first = chosenRecords[0]!;
      navigate(`/analysis/${first.id}?autostart=1${entries.length > 1 ? '&batch=1' : ''}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'The games could not be saved locally.');
      setSaving(false);
    }
  };

  const saveOnly = async () => {
    if (chosenRecords.length === 0 || saving) return;
    setSaving(true);
    try {
      await saveGames(chosenRecords);
      setSavedNotice(`${chosenRecords.length} game${chosenRecords.length === 1 ? '' : 's'} saved to My games on this device.`);
      toast.success('Saved locally. Analyze whenever you are ready.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'The games could not be saved locally.');
    } finally {
      setSaving(false);
    }
  };

  const errors = (result?.issues ?? []).filter((issue) => issue.level === 'error');
  const warnings = (result?.issues ?? []).filter((issue) => issue.level === 'warning');
  const visibleIssues: PgnParseIssue[] = showAllIssues ? [...errors, ...warnings] : [...errors, ...warnings].slice(0, 4);

  return (
    <div className="space-y-5">
      <div className="rounded-[1.4rem] border border-border/80 bg-card p-3.5 shadow-soft sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="inline-flex w-fit rounded-full bg-secondary/80 p-1" role="tablist" aria-label="PGN import method">
            <button
              type="button"
              role="tab"
              aria-selected={intakeMode === 'upload'}
              onClick={() => {
                setIntakeMode('upload');
                setError(null);
              }}
              className={cn(
                'inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-[0.8rem] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                intakeMode === 'upload' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <UploadCloud className="size-4" />
              Upload file
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={intakeMode === 'paste'}
              onClick={() => {
                setIntakeMode('paste');
                setError(null);
              }}
              className={cn(
                'inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-[0.8rem] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                intakeMode === 'paste' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <ClipboardPaste className="size-4" />
              Paste PGN
            </button>
          </div>
          <p className="flex items-center gap-1.5 text-[0.72rem] leading-snug text-muted-foreground">
            <ShieldCheck className="size-4 shrink-0 text-primary" />
            Parsed and validated entirely on this device.
          </p>
        </div>

        {intakeMode === 'upload' ? (
          <div
            role="button"
            tabIndex={0}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(event) => {
              event.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragOver(false);
              void handleFile(event.dataTransfer.files?.[0]);
            }}
            className={cn(
              'group mt-4 flex cursor-pointer flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-border bg-elevated/50 px-5 py-10 text-center transition-all hover:border-primary/50 hover:bg-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              dragOver && 'border-primary bg-primary/8',
              parsing && 'pointer-events-none opacity-70',
            )}
            aria-label="Upload a PGN file"
          >
            <span className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary transition-transform group-hover:-translate-y-0.5">
              {parsing ? <LoaderCircle className="size-5 animate-spin" /> : <UploadCloud className="size-5" />}
            </span>
            <div>
              <p className="text-[0.95rem] font-bold text-foreground">{parsing ? 'Reading and validating your PGN…' : dragOver ? 'Drop the file to import' : 'Drop a .pgn file here, or click to browse'}</p>
              <p className="mt-1 text-[0.78rem] leading-relaxed text-muted-foreground">
                Single games or multi-game collections up to 5 MB. Headers, comments and variations are preserved.
              </p>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pgn,application/x-chess-pgn,text/plain"
              className="sr-only"
              tabIndex={-1}
              onChange={(event) => {
                void handleFile(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
          </div>
        ) : (
          <div className="mt-4">
            <Textarea
              value={pasteText}
              onChange={(event) => {
                setPasteText(event.target.value);
                setError(null);
              }}
              placeholder={'[Event "Friday Night Blitz"]\n[White "You"]\n[Black "Rival"]\n[Result "1-0"]\n\n1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 1-0'}
              aria-label="Paste PGN notation"
              spellCheck={false}
              className="min-h-[180px] resize-y font-mono text-xs leading-relaxed"
            />
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <Button type="button" onClick={submitPaste} disabled={parsing} className="h-10">
                {parsing ? <LoaderCircle className="size-4 animate-spin" /> : <FileText className="size-4" />}
                Validate & preview PGN
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setPasteText(SAMPLE_PGN);
                  setError(null);
                }}
              >
                Load a sample game
              </Button>
              <span className="text-[0.72rem] text-muted-foreground">Multi-game PGNs are supported.</span>
            </div>
          </div>
        )}

        {error && (
          <div role="alert" className="mt-4 flex items-start gap-2.5 rounded-xl border border-destructive/25 bg-destructive/8 px-3.5 py-3">
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-destructive">PGN not imported</p>
              <p className="mt-0.5 text-[0.8rem] leading-relaxed text-muted-foreground">{error}</p>
            </div>
            <button type="button" onClick={() => setError(null)} aria-label="Dismiss error" className="rounded-full p-1 text-muted-foreground hover:bg-card hover:text-foreground">
              <X className="size-3.5" />
            </button>
          </div>
        )}
      </div>

      {result && (
        <section className="overflow-hidden rounded-[1.5rem] border border-border/80 bg-card shadow-soft" aria-label="PGN import preview">
          <div className="border-b border-border/70 p-4 sm:p-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <FolderOpen className="size-4.5" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="truncate font-display text-xl font-semibold tracking-tight">{sourceLabel || 'Imported PGN'}</h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {sourceKind === 'upload' ? 'Uploaded file' : 'Pasted notation'} · validated locally with chess.js
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Badge variant="default" className="px-2.5 py-1">
                    <CheckCircle2 className="size-3" />
                    {result.games.length} valid game{result.games.length === 1 ? '' : 's'}
                  </Badge>
                  {errors.length > 0 && (
                    <Badge variant="destructive" className="px-2.5 py-1">
                      <AlertCircle className="size-3" />
                      {errors.length} could not be read
                    </Badge>
                  )}
                  {warnings.length > 0 && (
                    <Badge variant="gold" className="px-2.5 py-1">
                      <AlertTriangle className="size-3" />
                      {warnings.length} warning{warnings.length === 1 ? '' : 's'}
                    </Badge>
                  )}
                  <Badge variant="outline" className="px-2.5 py-1 normal-case tracking-normal">
                    {result.chunks} section{result.chunks === 1 ? '' : 's'} scanned
                  </Badge>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={resetImport} className="h-9">
                  <Trash2 className="size-3.5" />
                  Import another
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => void saveOnly()} disabled={chosenRecords.length === 0 || saving} className="h-9 bg-card">
                  <Save className="size-3.5" />
                  Save to My games
                </Button>
                <Button type="button" size="sm" onClick={() => void analyzeSelected()} disabled={chosenRecords.length === 0 || saving} className="h-9">
                  {saving ? <LoaderCircle className="size-3.5 animate-spin" /> : <ArrowRight className="size-3.5" />}
                  Analyze selected ({chosenRecords.length})
                </Button>
              </div>
            </div>
            {savedNotice && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/20 bg-primary/6 px-3.5 py-2.5 text-xs text-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="size-3.5 text-primary" />
                  {savedNotice}
                </span>
                <button type="button" onClick={() => navigate('/games')} className="font-bold text-primary underline-offset-4 hover:underline">
                  Open My games →
                </button>
              </div>
            )}
            {chosenRecords.length > 1 && (
              <p className="mt-3 rounded-xl border border-border/70 bg-elevated/50 px-3.5 py-2.5 text-[0.74rem] leading-relaxed text-muted-foreground">
                {chosenRecords.length} games are queued. The first opens with an automatic full review, and every game continues in the
                background while you switch pages — so you can read a review or use Coach mode while the batch runs.
              </p>
            )}
          </div>

          {(errors.length > 0 || warnings.length > 0) && (
            <div className="border-b border-border/70 bg-elevated/35 p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-bold">Validation report</h3>
                {(errors.length + warnings.length) > 4 && (
                  <button type="button" onClick={() => setShowAllIssues((value) => !value)} className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
                    {showAllIssues ? 'Show fewer' : `Show all ${errors.length + warnings.length}`}
                    <ChevronDown className={cn('size-3.5 transition-transform', showAllIssues && 'rotate-180')} />
                  </button>
                )}
              </div>
              <ul className="mt-3 space-y-2">
                {visibleIssues.map((issue, index) => (
                  <li
                    key={`${issue.chunk}-${issue.level}-${index}`}
                    className={cn(
                      'rounded-xl border px-3.5 py-2.5 text-[0.78rem] leading-relaxed',
                      issue.level === 'error' ? 'border-destructive/20 bg-destructive/6 text-foreground' : 'border-gold/25 bg-gold/6 text-foreground',
                    )}
                  >
                    <div className="flex items-start gap-2">
                      {issue.level === 'error' ? <AlertCircle className="mt-0.5 size-3.5 shrink-0 text-destructive" /> : <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-gold" />}
                      <div className="min-w-0">
                        <p>
                          {issue.chunk !== null && <span className="font-bold">Game {issue.chunk}: </span>}
                          {issue.message}
                        </p>
                        {issue.snippet && issue.level === 'error' && (
                          <p className="mt-1 truncate font-mono text-[0.66rem] text-muted-foreground" title={issue.snippet}>
                            {issue.snippet.replace(/\s+/g, ' ')}
                          </p>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {result.games.length > 0 ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-elevated/35 px-4 py-2.5 text-xs text-muted-foreground sm:px-5">
                <label className="inline-flex cursor-pointer items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    className="size-4 accent-[var(--primary)]"
                    checked={chosenRecords.length === result.games.length}
                    onChange={(event) => setSelected(event.target.checked ? new Set(result.games.map((_, index) => index)) : new Set())}
                  />
                  {chosenRecords.length === result.games.length ? 'Clear selection' : `Select all (${result.games.length})`}
                </label>
                <span>{chosenRecords.length} selected</span>
              </div>
              <ul className="divide-y divide-border/60">
                {result.games.map((record, index) => (
                  <GamePreviewCard
                    key={`${record.id}-${index}`}
                    record={record}
                    index={index}
                    selected={selected.has(index)}
                    onToggle={() => toggle(index)}
                    warnings={warnings.filter((issue) => issue.chunk === index + 1).length}
                  />
                ))}
              </ul>
            </>
          ) : (
            <div className="flex flex-col items-center px-4 py-10 text-center">
              <span className="flex size-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
                <AlertCircle className="size-5" />
              </span>
              <h3 className="mt-4 font-display text-xl font-semibold tracking-tight">No valid games found</h3>
              <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted-foreground">
                Check the validation report above, or fix the PGN and try again. Unfinished movetext without a result marker is still accepted as long
                as every move is legal.
              </p>
            </div>
          )}
        </section>
      )}

      {!result && !error && (
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            { icon: FileText, title: 'Standard headers', text: 'Event, Site, Date, Round, players, ratings, Result, ECO, Opening and TimeControl are kept.' },
            { icon: ClipboardPaste, title: 'Multi-game files', text: 'Each game is validated separately. One broken game never blocks the valid ones.' },
            { icon: ShieldCheck, title: 'Stays on your device', text: 'Comments, clock annotations and variations are preserved in the stored PGN for export.' },
          ].map((item) => (
            <div key={item.title} className="rounded-2xl border border-border/70 bg-card/80 p-4">
              <item.icon className="size-4 text-primary" />
              <p className="mt-2.5 text-[0.84rem] font-bold">{item.title}</p>
              <p className="mt-1 text-[0.76rem] leading-relaxed text-muted-foreground">{item.text}</p>
            </div>
          ))}
        </div>
      )}

      {rawText && !result && (
        <p className="text-xs text-muted-foreground">Last import attempt: {rawText.length.toLocaleString('en-US')} characters from {sourceLabel || 'your input'}.</p>
      )}
      {parsing && (
        <p className="flex items-center justify-center gap-2 text-xs text-muted-foreground" role="status">
          <LoaderCircle className="size-3.5 animate-spin text-primary" />
          Validating every move against the rules of chess…
        </p>
      )}
    </div>
  );
}
