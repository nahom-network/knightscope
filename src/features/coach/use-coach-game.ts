import { Chess } from 'chess.js';
import * as React from 'react';
import { EngineClient } from '@/features/engine/engine-client';
import { EngineAbortError, parseUciMove, type DownloadProgress, type EngineEvaluation } from '@/features/engine/types';
import { classifyMove } from '@/features/game-analysis/classify';
import { buildLineViews, whiteEvalFromUci } from '@/features/game-analysis/evaluation';
import { convertPvForFen } from '@/features/game-analysis/lines';
import type { MoveClass, WhiteEval } from '@/features/game-analysis/types';
import { useSettings } from '@/features/settings/settings-context';
import { gameStatusFromFen, type Orientation } from '@/lib/chess/board';
import { START_FEN } from '@/lib/chess/fen';
import { moveToUci } from '@/lib/chess/moves';
import { playMoveSound } from '@/lib/chess/sounds';
import {
  buildBotCoachFeedback,
  getCoachBotProfile,
  type BotCoachFeedback,
  type CoachBotDifficulty,
} from './bot-coach';

let coachEngineClient: EngineClient | null = null;

function getCoachEngine(): EngineClient {
  if (!coachEngineClient) {
    coachEngineClient = new EngineClient({
      preferMultithread: false,
      threads: 1,
      hashMb: 32,
      label: 'coach bot',
    });
  }
  return coachEngineClient;
}

export type CoachGamePhase = 'player' | 'evaluating' | 'bot' | 'over';

export interface CoachMoveEntry {
  ply: number;
  moveNumber: number;
  color: 'w' | 'b';
  san: string;
  uci: string;
  isPlayer: boolean;
  classification?: MoveClass;
}

export interface CoachGameController {
  fen: string;
  moves: CoachMoveEntry[];
  playerColor: 'w' | 'b';
  orientationForPlayer: Orientation;
  difficulty: CoachBotDifficulty;
  phase: CoachGamePhase;
  feedback: BotCoachFeedback | null;
  lastMove: { from: string; to: string } | null;
  status: ReturnType<typeof gameStatusFromFen>;
  evalWhite: WhiteEval | null;
  error: string | null;
  engineDownload: DownloadProgress | null;
  gameId: number;
  canMove: boolean;
  resultText: string | null;
  playMove: (move: { from: string; to: string; promotion?: string }) => void;
  newGame: (options?: { color?: 'w' | 'b'; difficulty?: CoachBotDifficulty }) => void;
  setDifficulty: (difficulty: CoachBotDifficulty) => void;
}

function fenColor(fen: string): 'w' | 'b' {
  return fen.trim().split(/\s+/)[1] === 'b' ? 'b' : 'w';
}

function fenFullMove(fen: string, fallback: number): number {
  const value = Number(fen.trim().split(/\s+/)[5]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

export function useCoachGame(): CoachGameController {
  const { engine: engineConfig, preferences } = useSettings();
  const [playerColor, setPlayerColor] = React.useState<'w' | 'b'>('w');
  const [difficulty, setDifficultyState] = React.useState<CoachBotDifficulty>('club');
  const [fen, setFenState] = React.useState(START_FEN);
  const fenRef = React.useRef(START_FEN);
  const movesRef = React.useRef<CoachMoveEntry[]>([]);
  const [moves, setMovesState] = React.useState<CoachMoveEntry[]>([]);
  const [phase, setPhase] = React.useState<CoachGamePhase>('player');
  const [feedback, setFeedback] = React.useState<BotCoachFeedback | null>(null);
  const [lastMove, setLastMove] = React.useState<{ from: string; to: string } | null>(null);
  const [evalWhite, setEvalWhite] = React.useState<WhiteEval | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [engineDownload, setEngineDownload] = React.useState<DownloadProgress | null>(null);
  const [gameId, setGameId] = React.useState(0);

  const actionTokenRef = React.useRef(0);
  const actionAbortRef = React.useRef<AbortController | null>(null);
  const preEvalRef = React.useRef<{ fen: string; evaluation: EngineEvaluation } | null>(null);
  const soundEnabled = preferences.soundEnabled;

  const setFen = React.useCallback((next: string) => {
    fenRef.current = next;
    setFenState(next);
  }, []);

  const appendMove = React.useCallback((entry: CoachMoveEntry) => {
    const next = [...movesRef.current, entry];
    movesRef.current = next;
    setMovesState(next);
  }, []);

  React.useEffect(() => {
    const engine = getCoachEngine();
    engine.setCallbacks({ onDownload: (download) => setEngineDownload(download) });
    void engine
      .init()
      .then(() => setEngineDownload(null))
      .catch(() => undefined);
    return () => {
      actionTokenRef.current += 1;
      actionAbortRef.current?.abort();
      void engine.cancel().catch(() => undefined);
    };
  }, []);

  // Pre-evaluate the player's position while they think so feedback arrives quickly.
  React.useEffect(() => {
    if (phase !== 'player') return;
    if (gameStatusFromFen(fen).isGameOver) return;
    if (preEvalRef.current?.fen === fen) {
      const best = preEvalRef.current.evaluation.lines[0];
      if (best) setEvalWhite(whiteEvalFromUci(best.scoreCp, best.mate, preEvalRef.current.evaluation.turn));
      return;
    }
    const controller = new AbortController();
    let active = true;
    const depth = Math.max(8, Math.min(12, engineConfig.depth));
    const movetimeMs = Math.max(300, Math.min(650, engineConfig.movetimeMs));
    void getCoachEngine()
      .evaluate(fen, { depth, movetimeMs, multipv: 3, skill: 20, signal: controller.signal })
      .then((evaluation) => {
        if (!active) return;
        preEvalRef.current = { fen, evaluation };
        const best = evaluation.lines[0];
        if (best) setEvalWhite(whiteEvalFromUci(best.scoreCp, best.mate, evaluation.turn));
      })
      .catch(() => undefined);
    return () => {
      active = false;
      controller.abort();
    };
  }, [fen, phase, engineConfig.depth, engineConfig.movetimeMs]);

  const playBotTurn = React.useCallback(
    async (chess: Chess, token: number, botDifficulty: CoachBotDifficulty, controller: AbortController) => {
      if (token !== actionTokenRef.current || controller.signal.aborted) return;
      setPhase('bot');
      const profile = getCoachBotProfile(botDifficulty);
      const fenBefore = chess.fen();
      const moveNumber = fenFullMove(fenBefore, Math.floor(movesRef.current.length / 2) + 1);
      const color = fenColor(fenBefore);
      try {
        const evaluation = await getCoachEngine().evaluate(fenBefore, {
          depth: profile.depth,
          movetimeMs: profile.movetimeMs,
          skill: profile.skill,
          multipv: 1,
          signal: controller.signal,
        });
        if (token !== actionTokenRef.current || controller.signal.aborted) return;
        const rawMove = evaluation.bestMove ?? evaluation.lines[0]?.pv[0] ?? null;
        const parsed = rawMove ? parseUciMove(rawMove) : null;
        if (!parsed) throw new Error('Stockfish did not return a move for the bot.');
        let applied: ReturnType<Chess['move']> | null = null;
        try {
          applied = chess.move(parsed);
        } catch {
          applied = null;
        }
        if (!applied) throw new Error('The bot returned an illegal move.');
        const fenAfter = chess.fen();
        if (soundEnabled) {
          playMoveSound(
            fenBefore,
            { from: parsed.from, to: parsed.to, ...(parsed.promotion ? { promotion: parsed.promotion } : {}) },
            true,
          );
        }
        appendMove({
          ply: movesRef.current.length + 1,
          moveNumber,
          color,
          san: applied.san,
          uci: moveToUci(applied),
          isPlayer: false,
        });
        setFen(fenAfter);
        setLastMove({ from: applied.from, to: applied.to });
        setEvalWhite(null);
        if (chess.isGameOver()) setPhase('over');
        else setPhase('player');
      } catch (err) {
        if (controller.signal.aborted || token !== actionTokenRef.current || err instanceof EngineAbortError) return;
        setError(err instanceof Error ? err.message : 'The bot could not make a move.');
        setPhase('player');
      }
    },
    [appendMove, setFen, soundEnabled],
  );

  const playMove = React.useCallback(
    (move: { from: string; to: string; promotion?: string }) => {
      if (phase !== 'player') return;
      const currentFen = fenRef.current;
      let chessBefore: Chess;
      try {
        chessBefore = new Chess(currentFen);
      } catch {
        return;
      }
      const turn = chessBefore.turn();
      if (turn !== playerColor) return;
      const fenBefore = chessBefore.fen();
      const moveNumber = fenFullMove(fenBefore, Math.floor(movesRef.current.length / 2) + 1);
      let applied: ReturnType<Chess['move']> | null = null;
      try {
        applied = chessBefore.move({ from: move.from, to: move.to, ...(move.promotion ? { promotion: move.promotion } : {}) });
      } catch {
        applied = null;
      }
      if (!applied) return;
      const fenAfter = chessBefore.fen();
      const uci = moveToUci(applied);

      actionAbortRef.current?.abort();
      const controller = new AbortController();
      actionAbortRef.current = controller;
      const token = ++actionTokenRef.current;

      setError(null);
      setFeedback(null);
      setPhase('evaluating');
      if (soundEnabled) playMoveSound(fenBefore, move, true);
      setFen(fenAfter);
      setLastMove({ from: applied.from, to: applied.to });
      setEvalWhite(null);
      appendMove({
        ply: movesRef.current.length + 1,
        moveNumber,
        color: applied.color,
        san: applied.san,
        uci,
        isPlayer: true,
      });

      void (async () => {
        const depth = Math.max(8, Math.min(12, engineConfig.depth));
        const movetimeMs = Math.max(300, Math.min(650, engineConfig.movetimeMs));
        try {
          let beforeEval = preEvalRef.current?.fen === fenBefore ? preEvalRef.current.evaluation : null;
          if (!beforeEval) {
            beforeEval = await getCoachEngine().evaluate(fenBefore, {
              depth,
              movetimeMs,
              multipv: 3,
              skill: 20,
              signal: controller.signal,
            });
            if (token !== actionTokenRef.current || controller.signal.aborted) return;
            preEvalRef.current = { fen: fenBefore, evaluation: beforeEval };
          }
          const chessAfter = new Chess(fenAfter);
          let evalAfter: WhiteEval;
          if (chessAfter.isCheckmate()) {
            evalAfter = { cp: null, mate: 0, winner: applied.color };
          } else if (chessAfter.isStalemate() || chessAfter.isDraw()) {
            evalAfter = { cp: 0, mate: null, winner: 'draw' };
          } else {
            const afterEval = await getCoachEngine().evaluate(fenAfter, {
              depth,
              movetimeMs,
              multipv: 1,
              skill: 20,
              signal: controller.signal,
            });
            if (token !== actionTokenRef.current || controller.signal.aborted) return;
            const afterBest = afterEval.lines[0];
            const turnAfter = fenColor(fenAfter);
            evalAfter = whiteEvalFromUci(afterBest?.scoreCp ?? null, afterBest?.mate ?? null, turnAfter);
          }

          const turnBefore = fenColor(fenBefore);
          const linesBefore = buildLineViews(beforeEval.lines, turnBefore, convertPvForFen(fenBefore));
          const bestLine = linesBefore[0];
          const bestUciLine = beforeEval.lines.find((line) => line.multipv === 1) ?? beforeEval.lines[0];
          const evalBefore =
            bestLine?.scoreWhite ?? whiteEvalFromUci(bestUciLine?.scoreCp ?? null, bestUciLine?.mate ?? null, turnBefore);
          const bestMoveUci =
            beforeEval.bestMove && beforeEval.bestMove !== '0000'
              ? beforeEval.bestMove.toLowerCase()
              : (bestLine?.moveUci ?? null);
          const outcome = classifyMove({
            ply: movesRef.current.length,
            color: applied.color,
            san: applied.san,
            uci,
            fenBefore,
            fenAfter,
            evalBefore,
            evalAfter,
            linesBefore,
            bestMoveUci,
          });
          const nextFeedback = buildBotCoachFeedback({
            color: applied.color,
            moveNumber,
            san: applied.san,
            outcome,
            linesBefore,
            evalBefore,
            evalAfter,
          });
          if (token !== actionTokenRef.current || controller.signal.aborted) return;

          const updatedMoves = [...movesRef.current];
          const lastIndex = updatedMoves.length - 1;
          if (lastIndex >= 0) {
            updatedMoves[lastIndex] = { ...updatedMoves[lastIndex]!, classification: outcome.classification };
            movesRef.current = updatedMoves;
            setMovesState(updatedMoves);
          }
          setFeedback(nextFeedback);
          setEvalWhite(evalAfter);

          if (chessAfter.isGameOver()) {
            setPhase('over');
            return;
          }
          await playBotTurn(chessAfter, token, difficulty, controller);
        } catch (err) {
          if (controller.signal.aborted || token !== actionTokenRef.current || err instanceof EngineAbortError) return;
          setError(err instanceof Error ? err.message : 'The coach could not evaluate that move.');
          setPhase('player');
        }
      })();
    },
    [phase, playerColor, engineConfig.depth, engineConfig.movetimeMs, soundEnabled, setFen, appendMove, playBotTurn, difficulty],
  );

  const newGame = React.useCallback(
    (options: { color?: 'w' | 'b'; difficulty?: CoachBotDifficulty } = {}) => {
      const nextColor = options.color ?? playerColor;
      const nextDifficulty = options.difficulty ?? difficulty;
      actionTokenRef.current += 1;
      actionAbortRef.current?.abort();
      const controller = new AbortController();
      actionAbortRef.current = controller;
      const token = actionTokenRef.current;
      preEvalRef.current = null;
      if (options.color) setPlayerColor(nextColor);
      if (options.difficulty) setDifficultyState(nextDifficulty);
      fenRef.current = START_FEN;
      movesRef.current = [];
      setFenState(START_FEN);
      setMovesState([]);
      setFeedback(null);
      setLastMove(null);
      setEvalWhite(null);
      setError(null);
      setPhase('player');
      setGameId((value) => value + 1);
      if (nextColor === 'b') {
        void playBotTurn(new Chess(START_FEN), token, nextDifficulty, controller);
      }
    },
    [playerColor, difficulty, playBotTurn],
  );

  const setDifficulty = React.useCallback((next: CoachBotDifficulty) => {
    setDifficultyState(next);
  }, []);

  const status = React.useMemo(() => gameStatusFromFen(fen), [fen]);
  const resultText = React.useMemo(() => {
    if (!status.isGameOver) return null;
    if (status.isCheckmate) {
      return status.turn === playerColor ? `Checkmate — ${getCoachBotProfile(difficulty).name} wins.` : 'Checkmate — you win!';
    }
    if (status.isStalemate) return 'Draw by stalemate.';
    if (status.isDraw) return 'Draw.';
    return 'Game over.';
  }, [status, playerColor, difficulty]);

  return {
    fen,
    moves,
    playerColor,
    orientationForPlayer: playerColor === 'w' ? 'white' : 'black',
    difficulty,
    phase,
    feedback,
    lastMove,
    status,
    evalWhite,
    error,
    engineDownload,
    gameId,
    canMove: phase === 'player' && !status.isGameOver,
    resultText,
    playMove,
    newGame,
    setDifficulty,
  };
}
