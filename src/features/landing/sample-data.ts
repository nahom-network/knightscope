import { evalToCp } from '@/features/game-analysis/evaluation';
import type { WhiteEval } from '@/features/game-analysis/types';

export const OPERA_GAME_MOVES = [
  'e4',
  'e5',
  'Nf3',
  'd6',
  'd4',
  'Bg4',
  'dxe5',
  'Bxf3',
  'Qxf3',
  'dxe5',
  'Bc4',
  'Nf6',
  'Qb3',
  'Qe7',
  'Nc3',
  'c6',
  'Bg5',
  'b5',
  'Nxb5',
  'cxb5',
  'Bxb5+',
  'Nbd7',
  'O-O-O',
  'Rd8',
  'Rxd7',
  'Rxd7',
  'Rd1',
  'Qe6',
  'Bxd7+',
  'Nxd7',
  'Qb8+',
  'Nxb8',
  'Rd8#',
] as const;

/**
 * Real Stockfish 19 Lite WASM output for the Opera Game (depth 12, 220 ms per
 * position), generated with the same engine shipped in public/engines/stockfish.
 * It powers the landing-page sample graph — no values here are invented.
 */
const SAMPLE_RAW: Array<{ whiteCp: number | null; whiteMate: number | null }> = [
  { whiteCp: 31, whiteMate: null },
  { whiteCp: 34, whiteMate: null },
  { whiteCp: 28, whiteMate: null },
  { whiteCp: 27, whiteMate: null },
  { whiteCp: 53, whiteMate: null },
  { whiteCp: 64, whiteMate: null },
  { whiteCp: 98, whiteMate: null },
  { whiteCp: 105, whiteMate: null },
  { whiteCp: 180, whiteMate: null },
  { whiteCp: 151, whiteMate: null },
  { whiteCp: 170, whiteMate: null },
  { whiteCp: 171, whiteMate: null },
  { whiteCp: 200, whiteMate: null },
  { whiteCp: 246, whiteMate: null },
  { whiteCp: 304, whiteMate: null },
  { whiteCp: 209, whiteMate: null },
  { whiteCp: 201, whiteMate: null },
  { whiteCp: 230, whiteMate: null },
  { whiteCp: 365, whiteMate: null },
  { whiteCp: 293, whiteMate: null },
  { whiteCp: 309, whiteMate: null },
  { whiteCp: 626, whiteMate: null },
  { whiteCp: 656, whiteMate: null },
  { whiteCp: 564, whiteMate: null },
  { whiteCp: 601, whiteMate: null },
  { whiteCp: 688, whiteMate: null },
  { whiteCp: 631, whiteMate: null },
  { whiteCp: 667, whiteMate: null },
  { whiteCp: 801, whiteMate: null },
  { whiteCp: 291, whiteMate: null },
  { whiteCp: null, whiteMate: 2 },
  { whiteCp: null, whiteMate: 1 },
  { whiteCp: null, whiteMate: 1 },
  { whiteCp: null, whiteMate: 0 },
];

export const SAMPLE_NOTES: Record<number, string> = {
  0: 'Paris, 1858. Paul Morphy faces the Duke of Brunswick and Count Isouard in the Opera Box at the Italian Opera House.',
  8: 'Black trades on f3, handing White the bishop pair and open lines toward the centre.',
  18: 'Black grabs space on the queenside, but the position opens quickly.',
  21: 'Bxb5+ gains a tempo and clears the d-file for White’s rook.',
  23: 'Morphy castles queenside — the rook on d1 is already aiming at Black’s queen.',
  25: 'Rxd7! removes a key defender. Black’s recapture walks into the coming combination.',
  28: 'Black’s queen steps to e6; every White piece is now pointed at the black king.',
  29: 'The bishop takes on d7, pulling the knight away and setting up the final combination.',
  30: 'Black recaptures, but the back rank and the d-file are fatally weak.',
  31: 'Qb8+!! The queen sacrifice. Black’s knight is forced to b8, away from the defence of d8.',
  32: 'Forced. 17.Rd8# is coming.',
  33: 'Rd8# — checkmate. A perfect illustration of development, open lines and finishing with every piece.',
};

const CRITICAL_PLIES = new Set([8, 21, 23, 25, 29, 31, 32, 33]);

export interface SamplePoint {
  ply: number;
  moveNumber: number;
  san: string | null;
  label: string;
  turnLabel: string;
  evalWhite: WhiteEval;
  /** White-POV centipawns, with mate mapped to ±10000. */
  cpWhite: number;
  /** Graph value in pawns, clamped for a readable axis while mates sit on the edge. */
  graphValue: number;
  kind: 'move' | 'mate' | 'checkmate';
  note: string | null;
  critical: boolean;
}

export const SAMPLE_EVAL_POINTS: SamplePoint[] = SAMPLE_RAW.map((raw, ply) => {
  const san = ply === 0 ? null : (OPERA_GAME_MOVES[ply - 1] ?? null);
  const evalWhite: WhiteEval =
    raw.whiteMate !== null
      ? {
          cp: null,
          mate: raw.whiteMate,
          winner: raw.whiteMate === 0 ? 'w' : raw.whiteMate > 0 ? 'w' : 'b',
        }
      : { cp: raw.whiteCp ?? 0, mate: null };
  const cpWhite = evalToCp(evalWhite);
  const pawns = cpWhite / 100;
  const graphValue = raw.whiteMate !== null ? Math.sign(cpWhite) * 8.3 : Math.max(-8.3, Math.min(8.3, pawns));
  const isMate = raw.whiteMate !== null;
  return {
    ply,
    moveNumber: ply === 0 ? 0 : Math.ceil(ply / 2),
    san,
    label: ply === 0 ? 'Start' : `${ply % 2 === 1 ? `${Math.ceil(ply / 2)}.` : `${Math.ceil(ply / 2)}...`} ${san}`,
    turnLabel: ply === 0 ? 'Starting position' : `After ${Math.ceil(ply / 2)}${ply % 2 === 1 ? '.' : '...'} ${san}`,
    evalWhite,
    cpWhite,
    graphValue,
    kind: isMate ? (raw.whiteMate === 0 ? 'checkmate' : 'mate') : 'move',
    note: SAMPLE_NOTES[ply] ?? null,
    critical: CRITICAL_PLIES.has(ply) || isMate,
  };
});
