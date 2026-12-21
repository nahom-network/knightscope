import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronDown,
  ExternalLink,
  Filter,
  History,
  LoaderCircle,
  MapPin,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trophy,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import * as React from 'react';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiClientError, fetchChesscomArchives, fetchChesscomGames, fetchChesscomPlayer, normalizeChesscomUsername, validateChesscomUsernameClient } from '@/lib/api/chesscom';
import { startBatchReviews } from '@/features/game-analysis/review-runner';
import { useSettings } from '@/features/settings/settings-context';
import { clearAnalysisQueue, type QueueEntry } from '@/lib/analysis-queue';
import type { ChesscomArchiveRef, ChesscomGame, ChesscomPlayer, ChesscomRating } from '@/lib/chess/chesscom-meta';
import { recordFromChesscomGame, timeClassFromTimeControl } from '@/lib/chess/game';
import type { GameRecord } from '@/lib/chess/types';
import { formatDate, formatTimeControl, titleCase, cn } from '@/lib/utils';
import { listAnalyses, listGames, saveGames } from '@/lib/storage/repository';
import {
  cacheChesscomGames,
  cacheChesscomLookup,
  ensureChesscomUserCache,
  getCachedChesscomGames,
  getCachedChesscomUser,
} from '@/features/chesscom/user-cache';

type ResultFilter = 'all' | 'win' | 'loss' | 'draw';
type ColorFilter = 'all' | 'white' | 'black';
type TimeFilter = 'all' | 'bullet' | 'blitz' | 'rapid' | 'daily';
type SortOption = 'newest' | 'oldest' | 'rating-desc' | 'rating-asc';

interface GameView {
  raw: ChesscomGame;
  record: GameRecord;
  id: string;
  white: string;
  black: string;
  playerColor: 'white' | 'black' | 'unknown';
  opponent: string;
  playerRating?: number;
  opponentRating?: number;
  playerResult: 'win' | 'loss' | 'draw' | 'unknown';
  resultLabel: '1-0' | '0-1' | '1/2-1/2' | '*';
  timeClass: string;
  timeControl: string;
  playedAt: number;
  opening: string;
  eco?: string;
  url?: string;
}

interface LocalStatus {
  saved: boolean;
  analyzed: boolean;
}

function countryFlag(code: string | undefined): string {
  if (!code || !/^[A-Za-z]{2}$/.test(code)) return '';
  return String.fromCodePoint(...code.toUpperCase().split('').map((char) => 127397 + char.charCodeAt(0)));
}

function formatJoined(timestamp: number | undefined): string {
  if (!timestamp) return '';
  return formatDate(timestamp * 1000, { month: 'short', year: 'numeric' });
}

function ratingEntries(player: ChesscomPlayer): Array<{ label: string; rating?: ChesscomRating }> {
  const stats = player.stats;
  if (!stats) return [];
  return [
    { label: 'Bullet', rating: stats.bullet },
    { label: 'Blitz', rating: stats.blitz },
    { label: 'Rapid', rating: stats.rapid },
    { label: 'Daily', rating: stats.daily },
  ].filter((entry) => typeof entry.rating?.rating === 'number');
}

function buildGameView(raw: ChesscomGame, username: string): GameView | null {
  const record = recordFromChesscomGame(raw, username);
  if (!record) return null;
  const playerColor = record.chesscom?.playerColor ?? 'unknown';
  const result = record.result;
  let playerResult: GameView['playerResult'] = 'unknown';
  if (result === '1/2-1/2') playerResult = 'draw';
  else if (playerColor === 'white') playerResult = result === '1-0' ? 'win' : result === '0-1' ? 'loss' : 'unknown';
  else if (playerColor === 'black') playerResult = result === '0-1' ? 'win' : result === '1-0' ? 'loss' : 'unknown';

  const white = raw.white?.username ?? record.white;
  const black = raw.black?.username ?? record.black;
  const opponent = playerColor === 'white' ? black : playerColor === 'black' ? white : `${white} / ${black}`;
  const playerRating = playerColor === 'white' ? raw.white?.rating : playerColor === 'black' ? raw.black?.rating : undefined;
  const opponentRating = playerColor === 'white' ? raw.black?.rating : playerColor === 'black' ? raw.white?.rating : undefined;
  const timeClass = raw.time_class ?? timeClassFromTimeControl(raw.time_control, record.timeClass) ?? 'unknown';

  return {
    raw,
    record,
    id: record.id,
    white,
    black,
    playerColor,
    opponent: opponent || 'Unknown opponent',
    ...(playerRating ? { playerRating } : {}),
    ...(opponentRating ? { opponentRating } : {}),
    playerResult,
    resultLabel: result,
    timeClass,
    timeControl: formatTimeControl(raw.time_control ?? record.timeControl, timeClass),
    playedAt: raw.end_time ? raw.end_time * 1000 : record.playedAt ?? 0,
    opening: record.opening ?? 'Opening not named',
    ...(record.eco ? { eco: record.eco } : {}),
    ...(record.sourceUrl ? { url: record.sourceUrl } : {}),
  };
}

const RESULT_OPTIONS: Array<{ value: ResultFilter; label: string }> = [
  { value: 'all', label: 'All results' },
  { value: 'win', label: 'Wins' },
  { value: 'loss', label: 'Losses' },
  { value: 'draw', label: 'Draws' },
];
const COLOR_OPTIONS: Array<{ value: ColorFilter; label: string }> = [
  { value: 'all', label: 'Both colours' },
  { value: 'white', label: 'As White' },
  { value: 'black', label: 'As Black' },
];
const TIME_OPTIONS: Array<{ value: TimeFilter; label: string }> = [
  { value: 'all', label: 'All time controls' },
  { value: 'bullet', label: 'Bullet' },
  { value: 'blitz', label: 'Blitz' },
  { value: 'rapid', label: 'Rapid' },
  { value: 'daily', label: 'Daily' },
];

function PillGroup<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            'rounded-full border px-3 py-1.5 text-[0.74rem] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            value === option.value
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-border bg-card text-muted-foreground hover:border-foreground/20 hover:text-foreground',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function PlayerCard({ player }: { player: ChesscomPlayer }) {
  const [avatarFailed, setAvatarFailed] = React.useState(false);
  const ratings = ratingEntries(player);
  const flag = countryFlag(player.countryCode);
  const joined = formatJoined(player.joined);

  return (
    <section className="relative overflow-hidden rounded-[1.6rem] border border-border/80 bg-card p-5 shadow-soft sm:p-6" aria-label="Chess.com player profile">
      <div className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-primary/10 blur-3xl" aria-hidden="true" />
      <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <div className="relative size-[72px] shrink-0 overflow-hidden rounded-2xl border border-border bg-secondary shadow-sm sm:size-20">
            {player.avatar && !avatarFailed ? (
              <img
                src={player.avatar}
                alt={`${player.username} avatar`}
                className="size-full object-cover"
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
              />
            ) : (
              <span className="flex size-full items-center justify-center font-display text-3xl font-semibold text-primary">
                {player.username.charAt(0).toUpperCase()}
              </span>
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {player.title && <Badge variant="gold" className="px-2 py-0.5 text-[0.62rem]">{player.title}</Badge>}
              <h2 className="truncate font-display text-[1.65rem] font-semibold leading-tight tracking-tight sm:text-[1.9rem]">
                {player.name || player.username}
              </h2>
            </div>
            <p className="mt-0.5 text-sm font-semibold text-muted-foreground">@{player.username}</p>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[0.76rem] text-muted-foreground">
              {(player.countryName || flag) && (
                <span className="inline-flex items-center gap-1.5">
                  {flag && <span aria-hidden="true">{flag}</span>}
                  <MapPin className="size-3.5" />
                  {player.countryName ?? player.countryCode}
                </span>
              )}
              {joined && (
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="size-3.5" />
                  Joined {joined}
                </span>
              )}
              {typeof player.followers === 'number' && (
                <span className="inline-flex items-center gap-1.5">
                  <Users className="size-3.5" />
                  {player.followers.toLocaleString('en-US')} followers
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center lg:flex-col lg:items-end xl:flex-row xl:items-center">
          {ratings.length > 0 && (
            <dl className="grid grid-cols-4 gap-1.5">
              {ratings.map((entry) => (
                <div key={entry.label} className="min-w-[64px] rounded-xl border border-border/70 bg-elevated/65 px-2.5 py-2 text-center">
                  <dt className="text-[0.6rem] font-bold uppercase tracking-[0.1em] text-muted-foreground">{entry.label}</dt>
                  <dd className="mt-0.5 font-mono text-[0.95rem] font-bold text-foreground">{entry.rating?.rating ?? '—'}</dd>
                </div>
              ))}
            </dl>
          )}
          <Button asChild variant="outline" size="sm" className="shrink-0 bg-card">
            <a href={player.profileUrl} target="_blank" rel="noreferrer noopener">
              Chess.com profile
              <ExternalLink className="size-3.5" />
            </a>
          </Button>
        </div>
      </div>
    </section>
  );
}

export function ChesscomBrowser({ initialUsername = '' }: { initialUsername?: string }) {
  const navigate = useNavigate();
  const { engine: engineConfig } = useSettings();
  const [query, setQuery] = React.useState(initialUsername);
  const [player, setPlayer] = React.useState<ChesscomPlayer | null>(null);
  const [archives, setArchives] = React.useState<ChesscomArchiveRef[]>([]);
  const [lookupError, setLookupError] = React.useState<string | null>(null);
  const [lookupLoading, setLookupLoading] = React.useState(false);
  const [selectedArchive, setSelectedArchive] = React.useState<ChesscomArchiveRef | null>(null);
  const [selectedYear, setSelectedYear] = React.useState<string>('');
  const [games, setGames] = React.useState<ChesscomGame[]>([]);
  const [gamesLoading, setGamesLoading] = React.useState(false);
  const [gamesError, setGamesError] = React.useState<string | null>(null);
  const [gamesRefresh, setGamesRefresh] = React.useState(0);
  const [localStatus, setLocalStatus] = React.useState<Record<string, LocalStatus>>({});
  const [saving, setSaving] = React.useState(false);
  const [loadedFromCache, setLoadedFromCache] = React.useState(false);

  const [resultFilter, setResultFilter] = React.useState<ResultFilter>('all');
  const [colorFilter, setColorFilter] = React.useState<ColorFilter>('all');
  const [timeFilter, setTimeFilter] = React.useState<TimeFilter>('all');
  const [opponentQuery, setOpponentQuery] = React.useState('');
  const [ratingMin, setRatingMin] = React.useState('');
  const [ratingMax, setRatingMax] = React.useState('');
  const [dateFrom, setDateFrom] = React.useState('');
  const [dateTo, setDateTo] = React.useState('');
  const [sort, setSort] = React.useState<SortOption>('newest');
  const [filtersOpen, setFiltersOpen] = React.useState(false);
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());

  const lookupAbortRef = React.useRef<AbortController | null>(null);
  const autoLoadedRef = React.useRef(false);

  React.useEffect(() => {
    let active = true;
    Promise.all([listGames(), listAnalyses()])
      .then(([saved, analyses]) => {
        if (!active) return;
        const analyzedIds = new Set(analyses.filter((item) => item.status === 'complete').map((item) => item.gameId));
        const map: Record<string, LocalStatus> = {};
        for (const game of saved) map[game.id] = { saved: true, analyzed: analyzedIds.has(game.id) };
        for (const id of analyzedIds) map[id] = { saved: map[id]?.saved ?? true, analyzed: true };
        setLocalStatus(map);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  React.useEffect(
    () => () => {
      lookupAbortRef.current?.abort();
    },
    [],
  );

  const lookup = React.useCallback(async (rawUsername: string) => {
    const validation = validateChesscomUsernameClient(rawUsername);
    if (validation) {
      setLookupError(validation);
      return;
    }
    const username = normalizeChesscomUsername(rawUsername);
    const cached = getCachedChesscomUser(username);
    lookupAbortRef.current?.abort();
    setLookupError(null);
    setSelectedIds(new Set());
    setGamesError(null);
    setGamesRefresh(0);

    // Re-searching the same player reuses their cached profile, archives and games.
    if (cached?.player) {
      setLookupLoading(false);
      setPlayer(cached.player);
      setArchives(cached.archives);
      const latest = cached.archives[0] ?? null;
      setSelectedArchive(latest);
      setSelectedYear(latest ? String(latest.year) : '');
      setGames([]);
      setLoadedFromCache(true);
      return;
    }

    const controller = new AbortController();
    lookupAbortRef.current = controller;
    // Replace the previous player's cache as soon as a different user is searched.
    ensureChesscomUserCache(username);
    setLookupLoading(true);
    setLoadedFromCache(false);
    setPlayer(null);
    setArchives([]);
    setSelectedArchive(null);
    setSelectedYear('');
    setGames([]);
    try {
      const [profile, archiveResponse] = await Promise.all([
        fetchChesscomPlayer(username, controller.signal),
        fetchChesscomArchives(username, controller.signal),
      ]);
      if (controller.signal.aborted) return;
      const list = archiveResponse.archives ?? [];
      cacheChesscomLookup(username, profile, list);
      setPlayer(profile);
      setArchives(list);
      if (list.length > 0) {
        const latest = list[0]!;
        setSelectedArchive(latest);
        setSelectedYear(String(latest.year));
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      const message = error instanceof ApiClientError ? error.message : 'Chess.com could not be reached. Check your connection and try again.';
      setLookupError(message);
    } finally {
      if (!controller.signal.aborted) setLookupLoading(false);
    }
  }, []);

  // Auto-load when arriving from the landing page with ?username=...
  React.useEffect(() => {
    if (autoLoadedRef.current) return;
    const initial = normalizeChesscomUsername(initialUsername);
    if (initial && !validateChesscomUsernameClient(initial)) {
      autoLoadedRef.current = true;
      setQuery(initial);
      void lookup(initial);
    }
  }, [initialUsername, lookup]);

  // Fetch the selected monthly archive, reusing the cached games for this username.
  React.useEffect(() => {
    if (!player || !selectedArchive) return;
    const cached = gamesRefresh === 0 ? getCachedChesscomGames(player.username, selectedArchive.year, selectedArchive.month) : null;
    setSelectedIds(new Set());
    if (cached) {
      setGames(cached);
      setGamesError(null);
      setGamesLoading(false);
      return;
    }
    const controller = new AbortController();
    setGamesLoading(true);
    setGamesError(null);
    setGames([]);
    setSelectedIds(new Set());
    fetchChesscomGames(player.username, selectedArchive.year, selectedArchive.month, controller.signal)
      .then((response) => {
        if (controller.signal.aborted) return;
        const loaded = response.games ?? [];
        cacheChesscomGames(player.username, selectedArchive.year, selectedArchive.month, loaded);
        setGames(loaded);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setGamesError(error instanceof ApiClientError ? error.message : 'This archive could not be loaded.');
        setGames([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setGamesLoading(false);
      });
    return () => controller.abort();
  }, [player, selectedArchive, gamesRefresh]);

  const viewGames = React.useMemo<GameView[]>(() => {
    if (!player) return [];
    const list: GameView[] = [];
    for (const raw of games) {
      const view = buildGameView(raw, player.username);
      if (view) list.push(view);
    }
    return list;
  }, [games, player]);

  const years = React.useMemo(() => {
    const unique = [...new Set(archives.map((archive) => archive.year))];
    return unique.sort((a, b) => b - a);
  }, [archives]);

  const yearMonths = React.useMemo(
    () => archives.filter((archive) => String(archive.year) === selectedYear),
    [archives, selectedYear],
  );

  const activeFilterCount =
    (resultFilter !== 'all' ? 1 : 0) +
    (colorFilter !== 'all' ? 1 : 0) +
    (timeFilter !== 'all' ? 1 : 0) +
    (opponentQuery.trim() ? 1 : 0) +
    (ratingMin.trim() ? 1 : 0) +
    (ratingMax.trim() ? 1 : 0) +
    (dateFrom ? 1 : 0) +
    (dateTo ? 1 : 0);

  const filteredGames = React.useMemo(() => {
    const min = ratingMin.trim() === '' ? null : Number(ratingMin);
    const max = ratingMax.trim() === '' ? null : Number(ratingMax);
    const from = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : null;
    const to = dateTo ? new Date(`${dateTo}T23:59:59.999`).getTime() : null;
    const opponentNeedle = opponentQuery.trim().toLowerCase();

    const filtered = viewGames.filter((game) => {
      if (resultFilter !== 'all' && game.playerResult !== resultFilter) return false;
      if (colorFilter !== 'all' && game.playerColor !== colorFilter) return false;
      if (timeFilter !== 'all' && game.timeClass !== timeFilter) return false;
      if (opponentNeedle && !game.opponent.toLowerCase().includes(opponentNeedle)) return false;
      if (min !== null && Number.isFinite(min) && (game.playerRating ?? -Infinity) < min) return false;
      if (max !== null && Number.isFinite(max) && (game.playerRating ?? Infinity) > max) return false;
      if (from !== null && Number.isFinite(from) && game.playedAt < from) return false;
      if (to !== null && Number.isFinite(to) && game.playedAt > to) return false;
      return true;
    });

    filtered.sort((a, b) => {
      switch (sort) {
        case 'oldest':
          return a.playedAt - b.playedAt;
        case 'rating-desc':
          return (b.playerRating ?? -1) - (a.playerRating ?? -1) || b.playedAt - a.playedAt;
        case 'rating-asc':
          return (a.playerRating ?? 99999) - (b.playerRating ?? 99999) || b.playedAt - a.playedAt;
        case 'newest':
        default:
          return b.playedAt - a.playedAt;
      }
    });
    return filtered;
  }, [viewGames, resultFilter, colorFilter, timeFilter, opponentQuery, ratingMin, ratingMax, dateFrom, dateTo, sort]);

  const resetFilters = () => {
    setResultFilter('all');
    setColorFilter('all');
    setTimeFilter('all');
    setOpponentQuery('');
    setRatingMin('');
    setRatingMax('');
    setDateFrom('');
    setDateTo('');
  };

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllFiltered = () => {
    setSelectedIds(new Set(filteredGames.map((game) => game.id)));
  };

  const analyzeRecords = async (records: GameRecord[], batch: boolean) => {
    if (records.length === 0 || saving) return;
    setSaving(true);
    try {
      await saveGames(records);
      const entries: QueueEntry[] = records.map((record) => ({
        id: record.id,
        title: record.moves.length === 0 ? 'Position study' : `${record.white} vs ${record.black}`,
      }));
      if (batch && entries.length > 1) startBatchReviews(entries, engineConfig);
      else clearAnalysisQueue();
      const first = records[0]!;
      navigate(`/analysis/${first.id}?autostart=1${batch && entries.length > 1 ? '&batch=1' : ''}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The games could not be saved locally.');
      setSaving(false);
    }
  };

  const analyzeSingle = (game: GameView) => {
    void analyzeRecords([game.record], false);
  };

  const analyzeSelected = () => {
    // Selected games are analyzed in archive order, even if a filter hides some of them.
    const chosen = viewGames.filter((game) => selectedIds.has(game.id));
    if (chosen.length === 0) return;
    void analyzeRecords(chosen.map((game) => game.record), chosen.length > 1);
  };

  const analyzeArchive = () => {
    if (viewGames.length === 0) return;
    void analyzeRecords(viewGames.map((game) => game.record), viewGames.length > 1);
  };

  const chooseArchive = (archive: ChesscomArchiveRef) => {
    setGamesRefresh(0);
    setSelectedArchive(archive);
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    void lookup(query);
  };

  return (
    <div className="space-y-5">
      {/* Search */}
      <form onSubmit={submit} className="flex flex-col gap-2.5 rounded-[1.4rem] border border-border/80 bg-card p-3.5 shadow-soft sm:flex-row sm:items-center sm:p-4">
        <div className="relative flex-1">
          <UserRound className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Chess.com username — e.g. hikaru"
            aria-label="Chess.com username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            className="h-12 pl-10 text-[0.95rem]"
          />
        </div>
        <Button type="submit" size="lg" disabled={lookupLoading} className="h-12 shrink-0 px-6">
          {lookupLoading ? <LoaderCircle className="size-4 animate-spin" /> : <Search className="size-4" />}
          {player ? 'Load player' : 'Look up player'}
        </Button>
        <p className="flex items-center gap-1.5 text-[0.7rem] leading-snug text-muted-foreground sm:max-w-[210px]">
          <ShieldCheck className="size-4 shrink-0 text-primary" />
          Public data from Chess.com. Games are analyzed only in your browser.
        </p>
      </form>

      {lookupError && (
        <div role="alert" className="flex items-start gap-3 rounded-2xl border border-destructive/25 bg-destructive/8 p-4">
          <AlertCircle className="mt-0.5 size-5 shrink-0 text-destructive" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-destructive">We couldn’t load that player</p>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{lookupError}</p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => void lookup(query)} className="shrink-0 bg-card">
            Try again
          </Button>
        </div>
      )}

      {lookupLoading && (
        <div className="space-y-4" aria-live="polite" aria-busy="true">
          <div className="flex items-center gap-3 rounded-[1.6rem] border border-border/70 bg-card p-5">
            <LoaderCircle className="size-5 animate-spin text-primary" />
            <div>
              <p className="text-sm font-bold">Fetching public Chess.com data…</p>
              <p className="mt-0.5 text-xs text-muted-foreground">Looking up the player profile, ratings and monthly archives.</p>
            </div>
          </div>
          <Skeleton className="h-[148px] w-full rounded-[1.6rem]" />
          <Skeleton className="h-[320px] w-full rounded-[1.6rem]" />
        </div>
      )}

      {!lookupLoading && player && (
        <div className="space-y-5">
          {loadedFromCache && (
            <div className="flex items-center gap-2 rounded-xl border border-primary/20 bg-primary/[0.05] px-3.5 py-2.5 text-[0.75rem] font-semibold text-primary" role="status">
              <History className="size-3.5 shrink-0" />
              Showing cached data for @{player.username}. It stays cached until you search another player.
            </div>
          )}
          <PlayerCard player={player} />

          {/* Archive picker */}
          <section className="rounded-[1.4rem] border border-border/80 bg-card p-4 shadow-soft sm:p-5" aria-label="Game archives">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <p className="text-[0.66rem] font-bold uppercase tracking-[0.15em] text-muted-foreground">Monthly archives</p>
                <h2 className="mt-0.5 font-display text-xl font-semibold tracking-tight">
                  {selectedArchive ? selectedArchive.label : 'No public archives yet'}
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                {years.length > 0 && (
                  <Select
                    value={selectedYear}
                    onValueChange={(year) => {
                      setSelectedYear(year);
                      const firstOfYear = archives.find((archive) => String(archive.year) === year);
                      if (firstOfYear) chooseArchive(firstOfYear);
                    }}
                  >
                    <SelectTrigger className="h-9 w-[108px] rounded-full" aria-label="Archive year">
                      <SelectValue placeholder="Year" />
                    </SelectTrigger>
                    <SelectContent>
                      {years.map((year) => (
                        <SelectItem key={year} value={String(year)}>
                          {year}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
                <span className="text-xs text-muted-foreground">
                  {archives.length} month{archives.length === 1 ? '' : 's'} of public games
                </span>
              </div>
            </div>

            {archives.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-border bg-elevated/40 px-4 py-5 text-sm text-muted-foreground">
                Chess.com has no published game archives for this player yet. Play a public game and check back later.
              </p>
            ) : (
              <div className="no-scrollbar mt-4 flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Archive months">
                {yearMonths.map((archive) => {
                  const active = selectedArchive?.year === archive.year && selectedArchive?.month === archive.month;
                  return (
                    <button
                      key={`${archive.year}-${archive.month}`}
                      type="button"
                      aria-pressed={active}
                      onClick={() => chooseArchive(archive)}
                      className={cn(
                        'shrink-0 rounded-full border px-3.5 py-1.5 text-[0.78rem] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        active
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-elevated/60 text-muted-foreground hover:border-foreground/20 hover:text-foreground',
                      )}
                    >
                      {archive.label.split(' ')[0]}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Games */}
          {selectedArchive && (
            <section className="overflow-hidden rounded-[1.5rem] border border-border/80 bg-card shadow-soft" aria-label="Games in archive">
              <div className="border-b border-border/70 p-4 sm:p-5">
                <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-[1.45rem] font-semibold tracking-tight">{selectedArchive.label}</h2>
                      {gamesLoading ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-2.5 py-0.5 text-[0.68rem] font-semibold text-muted-foreground">
                          <LoaderCircle className="size-3 animate-spin" />
                          Loading
                        </span>
                      ) : (
                        <Badge variant="secondary" className="px-2.5 py-1 text-[0.66rem]">
                          {viewGames.length} game{viewGames.length === 1 ? '' : 's'}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      Select individual games, or send a batch to the local analysis queue. Nothing leaves your browser.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {Object.keys(localStatus).length > 0 && (
                      <Button asChild variant="ghost" size="sm" className="h-9">
                        <Link to="/games">
                          <History className="size-3.5" />
                          Saved games
                        </Link>
                      </Button>
                    )}
                    <Button type="button" variant="outline" size="sm" onClick={analyzeArchive} disabled={gamesLoading || saving || viewGames.length === 0} className="h-9 bg-card">
                      Analyze archive ({viewGames.length})
                    </Button>
                    <Button type="button" size="sm" onClick={analyzeSelected} disabled={gamesLoading || saving || selectedIds.size === 0} className="h-9">
                      {saving ? <LoaderCircle className="size-3.5 animate-spin" /> : <ArrowRight className="size-3.5" />}
                      Analyze selected ({selectedIds.size})
                    </Button>
                  </div>
                </div>

                {/* Search & filters */}
                <div className="mt-4 flex flex-col gap-2.5 lg:flex-row lg:items-center">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={opponentQuery}
                      onChange={(event) => setOpponentQuery(event.target.value)}
                      placeholder="Search by opponent username"
                      aria-label="Search games by opponent"
                      className="h-10 pl-9"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Collapsible open={filtersOpen} onOpenChange={setFiltersOpen}>
                      <CollapsibleTrigger asChild>
                        <Button type="button" variant="outline" size="sm" className="h-10 bg-card">
                          <SlidersHorizontal className="size-3.5" />
                          Filters
                          {activeFilterCount > 0 && (
                            <span className="flex size-5 items-center justify-center rounded-full bg-primary text-[0.62rem] font-bold text-primary-foreground">{activeFilterCount}</span>
                          )}
                          <ChevronDown className={cn('size-3.5 transition-transform', filtersOpen && 'rotate-180')} />
                        </Button>
                      </CollapsibleTrigger>
                    </Collapsible>
                    <Select value={sort} onValueChange={(value) => setSort(value as SortOption)}>
                      <SelectTrigger className="h-10 w-[166px]" aria-label="Sort games">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="newest">Newest first</SelectItem>
                        <SelectItem value="oldest">Oldest first</SelectItem>
                        <SelectItem value="rating-desc">Your rating: high to low</SelectItem>
                        <SelectItem value="rating-asc">Your rating: low to high</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {activeFilterCount > 0 && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span>
                      Showing <strong className="font-bold text-foreground">{filteredGames.length}</strong> of {viewGames.length} games
                    </span>
                    <button type="button" onClick={resetFilters} className="inline-flex items-center gap-1 font-semibold text-primary underline-offset-4 hover:underline">
                      <X className="size-3" />
                      Reset filters
                    </button>
                  </div>
                )}
              </div>

              <Collapsible open={filtersOpen} onOpenChange={setFiltersOpen}>
                <CollapsibleContent>
                  <div className="grid gap-5 border-b border-border/70 bg-elevated/45 p-4 sm:p-5 lg:grid-cols-2">
                    <div>
                      <p className="mb-2 text-[0.68rem] font-bold uppercase tracking-[0.13em] text-muted-foreground">Result</p>
                      <PillGroup options={RESULT_OPTIONS} value={resultFilter} onChange={setResultFilter} label="Filter by result" />
                    </div>
                    <div>
                      <p className="mb-2 text-[0.68rem] font-bold uppercase tracking-[0.13em] text-muted-foreground">Colour played</p>
                      <PillGroup options={COLOR_OPTIONS} value={colorFilter} onChange={setColorFilter} label="Filter by colour" />
                    </div>
                    <div>
                      <p className="mb-2 text-[0.68rem] font-bold uppercase tracking-[0.13em] text-muted-foreground">Time control</p>
                      <PillGroup options={TIME_OPTIONS} value={timeFilter} onChange={setTimeFilter} label="Filter by time control" />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="rating-min" className="mb-2 block text-[0.68rem] font-bold uppercase tracking-[0.13em] text-muted-foreground">
                          Your rating from
                        </label>
                        <Input id="rating-min" type="number" inputMode="numeric" min={0} max={4000} value={ratingMin} onChange={(event) => setRatingMin(event.target.value)} placeholder="Min" className="h-10" />
                      </div>
                      <div>
                        <label htmlFor="rating-max" className="mb-2 block text-[0.68rem] font-bold uppercase tracking-[0.13em] text-muted-foreground">
                          Your rating to
                        </label>
                        <Input id="rating-max" type="number" inputMode="numeric" min={0} max={4000} value={ratingMax} onChange={(event) => setRatingMax(event.target.value)} placeholder="Max" className="h-10" />
                      </div>
                      <div>
                        <label htmlFor="date-from" className="mb-2 block text-[0.68rem] font-bold uppercase tracking-[0.13em] text-muted-foreground">
                          Played from
                        </label>
                        <Input id="date-from" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} className="h-10" />
                      </div>
                      <div>
                        <label htmlFor="date-to" className="mb-2 block text-[0.68rem] font-bold uppercase tracking-[0.13em] text-muted-foreground">
                          Played to
                        </label>
                        <Input id="date-to" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} className="h-10" />
                      </div>
                    </div>
                  </div>
                </CollapsibleContent>
              </Collapsible>

              {gamesError && (
                <div role="alert" className="m-4 flex flex-col gap-3 rounded-2xl border border-destructive/25 bg-destructive/8 p-4 sm:m-5 sm:flex-row sm:items-center">
                  <AlertCircle className="size-5 shrink-0 text-destructive" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-destructive">This archive isn’t available</p>
                    <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{gamesError}</p>
                  </div>
                  <Button type="button" variant="outline" size="sm" onClick={() => setGamesRefresh((value) => value + 1)} className="shrink-0 bg-card">
                    Try again
                  </Button>
                </div>
              )}

              {gamesLoading && (
                <div className="space-y-2.5 p-4 sm:p-5" aria-live="polite" aria-busy="true">
                  {[0, 1, 2, 3, 4].map((item) => (
                    <div key={item} className="flex items-center gap-3 rounded-2xl border border-border/60 p-3.5">
                      <Skeleton className="size-5 rounded-md" />
                      <Skeleton className="size-10 rounded-full" />
                      <div className="flex-1 space-y-2">
                        <Skeleton className="h-4 w-1/2" />
                        <Skeleton className="h-3 w-2/3" />
                      </div>
                      <Skeleton className="h-8 w-20 rounded-full" />
                    </div>
                  ))}
                </div>
              )}

              {!gamesLoading && !gamesError && viewGames.length === 0 && (
                <div className="flex flex-col items-center px-4 py-14 text-center">
                  <span className="flex size-12 items-center justify-center rounded-2xl bg-secondary text-muted-foreground">
                    <Trophy className="size-6" />
                  </span>
                  <h3 className="mt-4 font-display text-xl font-semibold tracking-tight">No games in this archive</h3>
                  <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted-foreground">
                    Chess.com has no public games for {player.username} in {selectedArchive.label}. Try another month.
                  </p>
                </div>
              )}

              {!gamesLoading && !gamesError && viewGames.length > 0 && filteredGames.length === 0 && (
                <div className="flex flex-col items-center px-4 py-14 text-center">
                  <span className="flex size-12 items-center justify-center rounded-2xl bg-secondary text-muted-foreground">
                    <Filter className="size-5" />
                  </span>
                  <h3 className="mt-4 font-display text-xl font-semibold tracking-tight">No games match these filters</h3>
                  <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted-foreground">Adjust the filters or search for a different opponent.</p>
                  <Button type="button" variant="outline" size="sm" onClick={resetFilters} className="mt-4">
                    Reset filters
                  </Button>
                </div>
              )}

              {!gamesLoading && !gamesError && filteredGames.length > 0 && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-elevated/35 px-4 py-2.5 text-xs text-muted-foreground sm:px-5">
                    <label className="inline-flex cursor-pointer items-center gap-2 font-semibold">
                      <input
                        type="checkbox"
                        className="size-4 accent-[var(--primary)]"
                        checked={filteredGames.every((game) => selectedIds.has(game.id))}
                        onChange={(event) => {
                          if (event.target.checked) selectAllFiltered();
                          else setSelectedIds(new Set());
                        }}
                      />
                      {filteredGames.every((game) => selectedIds.has(game.id)) ? 'Clear selection' : `Select all shown (${filteredGames.length})`}
                    </label>
                    <span>{selectedIds.size} selected</span>
                  </div>

                  <ul className="divide-y divide-border/60">
                    {filteredGames.map((game) => {
                      const status = localStatus[game.id];
                      const selected = selectedIds.has(game.id);
                      const resultTone =
                        game.playerResult === 'win'
                          ? 'border-primary/25 bg-primary/10 text-primary'
                          : game.playerResult === 'loss'
                            ? 'border-destructive/25 bg-destructive/8 text-destructive'
                            : 'border-gold/30 bg-gold/12 text-[#8b6526] dark:text-gold';
                      const resultLetter = game.playerResult === 'win' ? 'W' : game.playerResult === 'loss' ? 'L' : game.playerResult === 'draw' ? 'D' : '–';
                      return (
                        <li key={game.id} className={cn('group flex flex-col gap-3 px-4 py-3.5 transition-colors sm:px-5 lg:flex-row lg:items-center', selected ? 'bg-primary/[0.045]' : 'hover:bg-secondary/25')}>
                          <div className="flex min-w-0 flex-1 items-start gap-3">
                            <input
                              type="checkbox"
                              className="mt-1.5 size-4 shrink-0 cursor-pointer accent-[var(--primary)]"
                              checked={selected}
                              onChange={() => toggleSelected(game.id)}
                              aria-label={`Select game against ${game.opponent}`}
                            />
                            <span className={cn('mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl border font-mono text-xs font-bold', resultTone)} title={game.playerResult === 'unknown' ? 'Result unknown' : titleCase(game.playerResult)}>
                              {resultLetter}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <p className="truncate text-[0.9rem] font-bold text-foreground">vs {game.opponent}</p>
                                {game.opponentRating !== undefined && <span className="font-mono text-[0.7rem] font-semibold text-muted-foreground">({game.opponentRating})</span>}
                                <span className="rounded-md bg-secondary px-1.5 py-0.5 text-[0.64rem] font-bold text-muted-foreground">as {titleCase(game.playerColor === 'unknown' ? '—' : game.playerColor)}</span>
                                <span className="font-mono text-[0.72rem] font-bold text-foreground">{game.resultLabel === '*' ? 'unfinished' : game.resultLabel}</span>
                                {status?.analyzed && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[0.62rem] font-bold text-primary">
                                    <Check className="size-3" strokeWidth={3} />
                                    Analyzed
                                  </span>
                                )}
                                {status?.saved && !status.analyzed && (
                                  <span className="rounded-full bg-gold/15 px-2 py-0.5 text-[0.62rem] font-bold text-[#8b6526] dark:text-gold">Saved</span>
                                )}
                              </div>
                              <p className="mt-1.5 truncate text-[0.78rem] text-muted-foreground">
                                {game.eco && <span className="mr-1.5 font-mono text-[0.7rem] font-bold text-foreground/70">{game.eco}</span>}
                                {game.opening}
                              </p>
                              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.7rem] text-muted-foreground">
                                <span>{game.playedAt ? formatDate(game.playedAt, { month: 'short', day: 'numeric', year: 'numeric' }) : 'Date unknown'}</span>
                                <span className="capitalize">{game.timeClass}</span>
                                <span>{game.timeControl}</span>
                                {game.playerRating !== undefined && <span>Your rating {game.playerRating}</span>}
                                {game.url && (
                                  <a href={game.url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 font-semibold text-primary underline-offset-4 hover:underline">
                                    On Chess.com
                                    <ExternalLink className="size-3" />
                                  </a>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5 pl-7 lg:pl-0">
                            {status?.saved && (
                              <Button asChild variant="ghost" size="sm" className="h-8">
                                <Link to={status.analyzed ? `/review/${game.id}` : `/analysis/${game.id}`}>{status.analyzed ? 'Open review' : 'Open'}</Link>
                              </Button>
                            )}
                            <Button type="button" variant={status?.analyzed ? 'outline' : 'default'} size="sm" onClick={() => analyzeSingle(game)} disabled={saving} className="h-8">
                              {saving ? <LoaderCircle className="size-3.5 animate-spin" /> : <ArrowRight className="size-3.5" />}
                              Analyze
                            </Button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  {selectedIds.size > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 bg-elevated/40 px-4 py-3 text-xs sm:px-5">
                      <span className="text-muted-foreground">
                        <strong className="font-bold text-foreground">{selectedIds.size}</strong> game{selectedIds.size === 1 ? '' : 's'} selected for local analysis
                      </span>
                      <Button type="button" size="sm" onClick={analyzeSelected} disabled={saving}>
                        Analyze selected
                        <ArrowRight className="size-3.5" />
                      </Button>
                    </div>
                  )}
                </>
              )}
            </section>
          )}
        </div>
      )}

      {!lookupLoading && !player && !lookupError && (
        <div className="rounded-[1.5rem] border border-dashed border-border bg-card/60 px-5 py-12 text-center">
          <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Search className="size-5" />
          </span>
          <h2 className="mt-4 font-display text-2xl font-semibold tracking-tight">Start with your Chess.com username</h2>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-muted-foreground">
            KnightScope fetches your public profile, ratings and monthly archives through the official Chess.com API. Pick a game and
            Stockfish takes over — locally in this tab.
          </p>
          <div className="mx-auto mt-5 flex max-w-md flex-wrap justify-center gap-2 text-[0.72rem] font-semibold text-muted-foreground">
            {['Public games only', 'No Chess.com login', 'No account needed'].map((item) => (
              <span key={item} className="rounded-full border border-border bg-card px-3 py-1.5">{item}</span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
