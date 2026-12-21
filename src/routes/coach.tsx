import {
  AlertCircle,
  ArrowUpDown,
  Bot,
  CircleStop,
  GraduationCap,
  LoaderCircle,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Target,
  Volume2,
  VolumeX,
} from 'lucide-react';
import * as React from 'react';
import { MoveClassIcon } from '@/components/analysis/move-class-icon';
import { PlayerBar } from '@/components/analysis/player-bar';
import { Chessboard, type BoardMove } from '@/components/chessboard/chessboard';
import { EvalBar } from '@/components/evaluation/eval-bar';
import { Button } from '@/components/ui/button';
import { COACH_BOT_PROFILES, getCoachBotProfile } from '@/features/coach/bot-coach';
import { buildBotCoachSpeech, isSpeechSupported, primeCoachSpeech, speakCoachText, stopCoachSpeech } from '@/features/coach/speech';
import { useCoachGame } from '@/features/coach/use-coach-game';
import { useSettings } from '@/features/settings/settings-context';
import type { Orientation } from '@/lib/chess/board';
import { cn } from '@/lib/utils';

function FeedbackCard({ game, voiceEnabled }: { game: ReturnType<typeof useCoachGame>; voiceEnabled: boolean }) {
  const feedback = game.feedback;
  const [speaking, setSpeaking] = React.useState(false);
  const speechSupported = React.useMemo(() => isSpeechSupported(), []);

  React.useEffect(() => {
    primeCoachSpeech();
  }, []);

  React.useEffect(() => {
    setSpeaking(false);
    stopCoachSpeech();
    if (!feedback || !voiceEnabled || !speechSupported) return;
    const timer = window.setTimeout(() => {
      const ok = speakCoachText(buildBotCoachSpeech(feedback), { onEnd: () => setSpeaking(false) });
      if (ok) setSpeaking(true);
    }, 80);
    return () => {
      window.clearTimeout(timer);
      stopCoachSpeech();
    };
    // Only re-speak when a new coach verdict arrives or voice is toggled.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feedback?.title, feedback?.roast, feedback?.whatIf, voiceEnabled, speechSupported]);

  const toggleSpeech = () => {
    if (!feedback) return;
    if (speaking) {
      stopCoachSpeech();
      setSpeaking(false);
      return;
    }
    const ok = speakCoachText(buildBotCoachSpeech(feedback), { onEnd: () => setSpeaking(false) });
    if (ok) setSpeaking(true);
    else setSpeaking(false);
  };

  if (!feedback) {
    return (
      <section className="rounded-2xl border border-dashed border-border bg-card/70 p-4 sm:p-5" aria-label="Coach feedback">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <GraduationCap className="size-4.5" />
          </span>
          <div>
            <h2 className="text-sm font-bold">Coach mode is watching</h2>
            <p className="mt-1 text-[0.8rem] leading-relaxed text-muted-foreground">
              Make your move on the board. If you miss something or blunder, the coach will let you know in no uncertain terms — and show you
              the exact future line that would have left you winning, or even checkmating the bot.
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      className={cn(
        'rounded-2xl border p-4 shadow-soft sm:p-5',
        feedback.isBad ? 'border-destructive/30 bg-destructive/[0.04]' : 'border-primary/25 bg-primary/[0.035]',
      )}
      aria-label="Coach feedback"
      aria-live="polite"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span
            className={cn(
              'flex size-10 shrink-0 items-center justify-center rounded-xl border',
              feedback.isBad ? 'border-destructive/25 bg-destructive/10 text-destructive' : 'border-primary/25 bg-primary/10 text-primary',
            )}
          >
            <MoveClassIcon classification={feedback.classification} className="size-5" />
          </span>
          <div>
            <p className="text-[0.62rem] font-bold uppercase tracking-[0.15em] text-muted-foreground">
              Coach verdict · {feedback.label}
            </p>
            <h2 className="mt-0.5 font-display text-[1.25rem] font-semibold leading-tight tracking-tight">{feedback.title}</h2>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-lg bg-secondary px-2.5 py-1 font-mono text-[0.7rem] font-bold text-foreground">
            {feedback.evalBeforeText} → {feedback.evalAfterText}
          </span>
          {speechSupported ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={toggleSpeech}
              aria-pressed={speaking}
              className="h-8 rounded-full bg-card px-2.5 text-[0.68rem]"
            >
              {speaking ? <CircleStop className="size-3.5" /> : <Volume2 className="size-3.5" />}
              {speaking ? 'Stop coach' : 'Listen to coach'}
            </Button>
          ) : (
            <span className="text-[0.62rem] font-semibold text-muted-foreground">Voice unavailable in this browser</span>
          )}
        </div>
      </div>

      <p className="mt-3 text-[0.88rem] font-semibold leading-relaxed text-foreground">{feedback.roast}</p>

      <div className={cn('mt-3.5 rounded-xl border p-3.5', feedback.isBad ? 'border-gold/30 bg-gold/8' : 'border-primary/20 bg-card/80')}>
        <p className="flex items-center gap-1.5 text-[0.64rem] font-bold uppercase tracking-[0.14em] text-[#8b6526] dark:text-gold">
          <Sparkles className="size-3.5" />
          {feedback.isBad ? 'What could have been' : 'Coach’s line'}
        </p>
        <p className="mt-1.5 text-[0.82rem] leading-relaxed text-foreground/90">{feedback.whatIf}</p>
        {feedback.sequenceSan.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1">
            {feedback.sequenceSan.map((san, index) => (
              <span
                key={`${san}-${index}`}
                className="rounded-md border border-border/70 bg-card px-1.5 py-0.5 font-mono text-[0.7rem] font-bold text-foreground"
              >
                {san}
              </span>
            ))}
          </div>
        )}
        {feedback.isBad && feedback.betterMoveSan && (
          <p className="mt-2 text-[0.72rem] font-semibold text-muted-foreground">
            The move you missed: <span className="font-mono text-foreground">{feedback.betterMoveSan}</span>
            {feedback.mateIn !== null ? ` · forced mate in ${feedback.mateIn}` : feedback.endsInMate ? ' · leads to checkmate' : ''}
          </p>
        )}
      </div>

      <p className="mt-3 text-[0.74rem] leading-relaxed text-muted-foreground">{feedback.explanation}</p>
    </section>
  );
}

export function CoachPage() {
  const { preferences, updatePreferences } = useSettings();
  const game = useCoachGame();
  const profile = getCoachBotProfile(game.difficulty);
  const [orientation, setOrientation] = React.useState<Orientation>(game.orientationForPlayer);

  React.useEffect(() => {
    setOrientation(game.orientationForPlayer);
  }, [game.gameId, game.orientationForPlayer]);

  const bottomColor: 'w' | 'b' = orientation === 'white' ? 'w' : 'b';
  const topColor: 'w' | 'b' = bottomColor === 'w' ? 'b' : 'w';
  const bottomIsPlayer = bottomColor === game.playerColor;
  const bottomPlayer = bottomIsPlayer
    ? { name: 'You', rating: undefined as number | undefined, color: bottomColor }
    : { name: profile.name, rating: profile.rating, color: bottomColor };
  const topPlayer = bottomIsPlayer
    ? { name: profile.name, rating: profile.rating, color: topColor }
    : { name: 'You', rating: undefined as number | undefined, color: topColor };
  const topActive = !game.status.isGameOver && game.status.turn === topPlayer.color;
  const bottomActive = !game.status.isGameOver && game.status.turn === bottomPlayer.color;
  const thinking = game.phase === 'evaluating' || game.phase === 'bot';

  const moveRows = React.useMemo(() => {
    const rows: Array<{ white?: (typeof game.moves)[number]; black?: (typeof game.moves)[number] }> = [];
    for (let index = 0; index < game.moves.length; index += 2) {
      rows.push({ white: game.moves[index], black: game.moves[index + 1] });
    }
    return rows;
  }, [game.moves]);

  const handleBoardMove = (move: BoardMove) => {
    if (!game.canMove) return;
    game.playMove(move);
  };

  return (
    <div className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
        <div className="paper-grid absolute inset-0 opacity-35 [mask-image:linear-gradient(to_bottom,black,transparent_52%)]" />
        <div className="absolute -right-40 -top-32 size-[460px] rounded-full bg-[radial-gradient(circle,rgba(23,105,76,0.12),transparent_66%)]" />
      </div>

      <div className="mx-auto max-w-[1240px] px-4 pb-16 pt-7 sm:px-6 lg:px-8 lg:pb-24">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-2 text-[0.68rem] font-bold uppercase tracking-[0.2em] text-primary">
              <span className="h-px w-6 bg-primary/50" />
              Coach mode
            </p>
            <h1 className="mt-3 font-display text-[clamp(2rem,4.6vw,3.35rem)] font-semibold leading-[1.02] tracking-[-0.035em]">
              Play the bot. Get roasted. Get better.
            </h1>
            <p className="mt-2.5 text-[0.93rem] leading-relaxed text-muted-foreground">
              Every move you make is judged by Stockfish. Miss a win or blunder a piece and the coach will embarrass you — then show you the
              exact sequence you should have played and where it would have led.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => updatePreferences({ soundEnabled: !preferences.soundEnabled })}
              aria-label={preferences.soundEnabled ? 'Mute move sounds' : 'Enable move sounds'}
              className="h-9 bg-card"
            >
              {preferences.soundEnabled ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}
              {preferences.soundEnabled ? 'Sounds on' : 'Sounds off'}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => updatePreferences({ coachVoice: !preferences.coachVoice })}
              aria-pressed={preferences.coachVoice}
              className="h-9 bg-card"
            >
              {preferences.coachVoice ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}
              {preferences.coachVoice ? 'Coach voice on' : 'Coach voice off'}
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => game.newGame()} className="h-9 bg-card">
              <RotateCcw className="size-3.5" />
              New game
            </Button>
          </div>
        </div>

        <div className="mt-6 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_350px]">
          <section className="min-w-0 space-y-4" aria-label="Coach play area">
            <div className="rounded-[1.5rem] border border-border/80 bg-card p-3 shadow-soft sm:p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
                <div>
                  <p className="text-[0.62rem] font-bold uppercase tracking-[0.14em] text-primary">
                    {game.playerColor === 'w' ? 'You are White' : 'You are Black'} · {profile.label}
                  </p>
                  <h2 className="mt-0.5 font-display text-lg font-semibold leading-tight tracking-tight">
                    {game.resultText ?? (game.phase === 'evaluating' ? 'Coach is judging your move…' : game.phase === 'bot' ? `${profile.name} is thinking…` : 'Your move')}
                  </h2>
                </div>
                <div className="flex items-center gap-1.5">
                  {thinking && <LoaderCircle className="size-4 animate-spin text-primary" aria-hidden="true" />}
                  <Button type="button" variant="ghost" size="icon-sm" onClick={() => setOrientation((value) => (value === 'white' ? 'black' : 'white'))} aria-label="Flip board" title="Flip board">
                    <ArrowUpDown className="size-4" />
                  </Button>
                </div>
              </div>

              <div className="mx-auto w-full max-w-[620px]">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2.5 sm:gap-x-3">
                  <PlayerBar name={topPlayer.name} rating={topPlayer.rating} color={topPlayer.color} active={topActive} className="mb-1.5" />
                  <div aria-hidden="true" />
                  <Chessboard
                    fen={game.fen}
                    orientation={orientation}
                    interactive={game.canMove}
                    onMove={handleBoardMove}
                    lastMove={game.lastMove}
                    showCoordinates={preferences.showCoordinates}
                    boardLabel="Coach mode chessboard — play the bot"
                  />
                  <EvalBar value={game.evalWhite} orientation={orientation} />
                  <PlayerBar name={bottomPlayer.name} rating={bottomPlayer.rating} color={bottomPlayer.color} active={bottomActive} className="mt-1.5" />
                  <div aria-hidden="true" />
                </div>
              </div>

              {game.error && (
                <div role="alert" className="mt-3.5 flex items-start gap-2.5 rounded-xl border border-destructive/25 bg-destructive/8 px-3.5 py-3 text-[0.78rem] text-destructive">
                  <AlertCircle className="mt-0.5 size-4 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="font-bold">The coach bot hit a problem</p>
                    <p className="mt-0.5 leading-relaxed text-muted-foreground">{game.error}</p>
                  </div>
                  <Button type="button" variant="outline" size="sm" onClick={() => game.newGame()} className="h-8 shrink-0 bg-card">
                    Try again
                  </Button>
                </div>
              )}

              {game.resultText && (
                <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/25 bg-primary/8 px-3.5 py-3 text-[0.82rem] font-bold text-foreground">
                  <span className="inline-flex items-center gap-2">
                    <ShieldCheck className="size-4 text-primary" />
                    {game.resultText}
                  </span>
                  <Button type="button" size="sm" onClick={() => game.newGame()} className="h-8">
                    <RotateCcw className="size-3.5" />
                    Play again
                  </Button>
                </div>
              )}

              {game.engineDownload && !thinking && (
                <p className="mt-3 text-center text-[0.7rem] text-muted-foreground">
                  Loading local Stockfish… {Math.round(game.engineDownload.percent)}%
                </p>
              )}
            </div>

            <FeedbackCard game={game} voiceEnabled={preferences.coachVoice && preferences.soundEnabled} />
          </section>

          <aside className="min-w-0 space-y-4">
            <section className="rounded-[1.5rem] border border-border/80 bg-card p-4 shadow-soft sm:p-5" aria-label="Coach game setup">
              <div className="flex items-start gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Bot className="size-4.5" />
                </span>
                <div>
                  <h2 className="text-sm font-bold">Bot strength</h2>
                  <p className="mt-0.5 text-[0.72rem] leading-relaxed text-muted-foreground">{profile.tagline}</p>
                </div>
              </div>
              <div className="mt-3.5 space-y-2" role="group" aria-label="Bot difficulty">
                {COACH_BOT_PROFILES.map((option) => {
                  const active = game.difficulty === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => game.setDifficulty(option.id)}
                      className={cn(
                        'flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        active ? 'border-primary bg-primary/10' : 'border-border bg-elevated/50 hover:border-foreground/20',
                      )}
                    >
                      <span>
                        <span className="block text-[0.8rem] font-bold text-foreground">{option.label}</span>
                        <span className="mt-0.5 block text-[0.66rem] text-muted-foreground">{option.name}</span>
                      </span>
                      <span className="rounded-md bg-secondary px-1.5 py-0.5 font-mono text-[0.64rem] font-bold text-muted-foreground">{option.rating}</span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 border-t border-border/60 pt-4">
                <h3 className="text-sm font-bold">Choose your side</h3>
                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={game.playerColor === 'w' ? 'default' : 'outline'}
                    onClick={() => game.newGame({ color: 'w' })}
                  >
                    Play as White
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={game.playerColor === 'b' ? 'default' : 'outline'}
                    onClick={() => game.newGame({ color: 'b' })}
                  >
                    Play as Black
                  </Button>
                </div>
                <p className="mt-2 text-[0.68rem] leading-relaxed text-muted-foreground">
                  Changing side or pressing New game starts a fresh game. The bot moves automatically.
                </p>
              </div>
            </section>

            <section className="rounded-[1.5rem] border border-border/80 bg-card p-4 shadow-soft" aria-label="Coach move history">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold">Moves</h2>
                <span className="text-[0.66rem] font-semibold text-muted-foreground">
                  {Math.ceil(game.moves.length / 2)} {Math.ceil(game.moves.length / 2) === 1 ? 'move' : 'moves'}
                </span>
              </div>
              {game.moves.length === 0 ? (
                <p className="mt-3 rounded-xl border border-dashed border-border px-3 py-4 text-center text-[0.74rem] text-muted-foreground">
                  No moves yet. Make your first move on the board.
                </p>
              ) : (
                <ol className="mt-3 space-y-1" aria-label="Played moves">
                  {moveRows.map((row, index) => (
                    <li key={index} className="grid grid-cols-[2rem_minmax(0,1fr)_minmax(0,1fr)] items-center gap-1 rounded-lg px-1 py-1 text-[0.78rem]">
                      <span className="font-mono text-[0.68rem] font-semibold text-muted-foreground">{index + 1}.</span>
                      {[row.white, row.black].map((entry, slot) => (
                        <span
                          key={slot}
                          aria-label={entry ? `${entry.isPlayer ? 'You' : 'Bot'}: ${entry.san}` : undefined}
                          className={cn(
                            'flex min-w-0 items-center gap-1 truncate rounded-md px-1.5 py-0.5 font-mono font-semibold',
                            entry?.isPlayer ? 'bg-primary/8 text-foreground' : 'text-muted-foreground',
                          )}
                        >
                          {entry ? (
                            <>
                              {entry.classification && <MoveClassIcon classification={entry.classification} className="size-3" />}
                              <span className="truncate">{entry.san}</span>
                            </>
                          ) : (
                            <span className="text-muted-foreground/40">—</span>
                          )}
                        </span>
                      ))}
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <section className="rounded-[1.5rem] border border-border/80 bg-elevated/45 p-4 shadow-soft" aria-label="How coach mode works">
              <div className="flex items-start gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-gold/15 text-[#8b6526] dark:text-gold">
                  <Target className="size-4.5" />
                </span>
                <div>
                  <h2 className="text-sm font-bold">What the coach checks</h2>
                  <ul className="mt-2 space-y-1.5 text-[0.74rem] leading-relaxed text-muted-foreground">
                    <li>• Every move is graded by local Stockfish.</li>
                    <li>• Blunders and missed wins earn a roast — plus the better line.</li>
                    <li>• If a missed line ends in checkmate, the coach points it out.</li>
                    <li>• Nothing leaves your browser; games run locally in a Web Worker.</li>
                  </ul>
                </div>
              </div>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
