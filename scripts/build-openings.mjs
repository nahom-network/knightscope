import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = join(root, 'src', 'features', 'openings', 'data');
const files = ['a.tsv', 'b.tsv', 'c.tsv', 'd.tsv', 'e.tsv'];
const byUci = new Map();

function uciOf(sans) {
  const chess = new Chess();
  const uci = [];
  const cleanSan = [];
  for (const raw of sans) {
    const san = raw.replace(/[!?]+$/g, '');
    const move = chess.move(san);
    if (!move) throw new Error(`Illegal opening move ${raw}`);
    uci.push(`${move.from}${move.to}${move.promotion ?? ''}`);
    cleanSan.push(move.san);
  }
  return { uci: uci.join(' '), san: cleanSan.join(' ') };
}

let parsed = 0;
for (const file of files) {
  const text = readFileSync(join(dataDir, file), 'utf8');
  const lines = text.split('\n').slice(1);
  for (const line of lines) {
    if (!line.trim()) continue;
    const [eco, name, pgn] = line.split('\t');
    if (!eco || !name || !pgn) continue;
    const sans = pgn.trim().split(/\s+/).filter((token) => !/^\d+\.+$/.test(token));
    try {
      const { uci, san } = uciOf(sans);
      const existing = byUci.get(uci);
      if (!existing || name.length > existing[1].length) {
        byUci.set(uci, [eco, name, uci, san]);
      }
      parsed += 1;
    } catch (error) {
      console.warn(`Skipping ${eco} ${name}: ${error.message}`);
    }
  }
}

const entries = [...byUci.values()].sort((a, b) => a[0].localeCompare(b[0]) || a[3].split(' ').length - b[3].split(' ').length);
const out = join(root, 'src', 'features', 'openings', 'openings.generated.json');
writeFileSync(out, JSON.stringify(entries));
console.log(`Parsed ${parsed} opening lines into ${entries.length} unique move sequences → ${out}`);
