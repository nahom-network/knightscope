import rawEntries from './openings.generated.json';
import type { OpeningInfo } from '@/features/game-analysis/types';

/** [eco, name, uciMoves (space separated), sanMoves (space separated)] */
type RawOpeningEntry = [string, string, string, string];

interface OpeningEntry {
  eco: string;
  name: string;
  baseName: string;
  variation?: string;
  uci: string[];
  san: string[];
  uciKey: string;
}

let openingMap: Map<string, OpeningEntry> | null = null;

function getOpeningMap(): Map<string, OpeningEntry> {
  if (openingMap) return openingMap;
  const map = new Map<string, OpeningEntry>();
  for (const [eco, name, uciJoined, sanJoined] of rawEntries as RawOpeningEntry[]) {
    const colon = name.indexOf(':');
    const baseName = colon >= 0 ? name.slice(0, colon).trim() : name;
    const variation = colon >= 0 ? name.slice(colon + 1).trim() : undefined;
    map.set(uciJoined, {
      eco,
      name,
      baseName,
      ...(variation ? { variation } : {}),
      uci: uciJoined.split(' '),
      san: sanJoined.split(' '),
      uciKey: uciJoined,
    });
  }
  openingMap = map;
  return map;
}

export function getOpeningDatabaseSize(): number {
  return getOpeningMap().size;
}

export interface OpeningMatch extends OpeningEntry {}

/** Match the longest opening book line that is a prefix of the game's UCI moves. */
export function matchOpeningByUci(uciMoves: string[]): OpeningMatch | null {
  if (uciMoves.length === 0) return null;
  const map = getOpeningMap();
  const maxDepth = Math.min(32, uciMoves.length);
  for (let depth = maxDepth; depth >= 1; depth -= 1) {
    const key = uciMoves.slice(0, depth).join(' ');
    const hit = map.get(key);
    if (hit) return hit;
  }
  return null;
}

const ECO_CODE = /^[A-E]\d{2}$/;

/**
 * Identify the opening from the moves using the bundled local ECO database.
 * PGN header metadata is only used as a fallback when no move prefix matches.
 */
export function detectOpening(input: {
  uciMoves: string[];
  sanMoves?: string[];
  headerEco?: string;
  headerOpening?: string;
}): OpeningInfo {
  const match = matchOpeningByUci(input.uciMoves);
  if (match) {
    return {
      eco: match.eco,
      name: match.name,
      ...(match.variation ? { variation: match.variation } : {}),
      moves: input.sanMoves ? input.sanMoves.slice(0, match.san.length) : match.san,
      source: 'local-db',
    };
  }

  const eco = input.headerEco && ECO_CODE.test(input.headerEco.trim()) ? input.headerEco.trim() : '';
  const name = input.headerOpening?.trim();
  if (name && name !== '?') {
    const colon = name.indexOf(':');
    const variation = colon >= 0 ? name.slice(colon + 1).trim() : undefined;
    return {
      eco: eco || '—',
      name,
      ...(variation ? { variation } : {}),
      moves: input.sanMoves ? input.sanMoves.slice(0, 12) : [],
      source: 'headers',
    };
  }
  return { eco: eco || '—', name: 'Unknown opening', moves: input.sanMoves?.slice(0, 8) ?? [], source: 'none' };
}

/** Compact label for lists, e.g. "Sicilian Defense: Najdorf Variation". */
export function openingLabel(opening: Pick<OpeningInfo, 'eco' | 'name'>): string {
  if (!opening.name || opening.name === 'Unknown opening') return 'Opening not identified';
  return opening.eco && opening.eco !== '—' ? `${opening.eco} · ${opening.name}` : opening.name;
}
