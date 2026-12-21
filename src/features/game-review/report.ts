import { MOVE_CLASS_META, MOVE_CLASS_ORDER } from '@/features/game-analysis/classify';
import { formatEvalShort } from '@/features/game-analysis/evaluation';
import type { AnalysisRecord } from '@/features/game-analysis/types';
import { gameDisplayInfo } from '@/lib/chess/game';
import type { GameRecord } from '@/lib/chess/types';

function escapeHtml(value: unknown): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeFilename(value: string): string {
  return value.replace(/[^a-z0-9_-]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'game';
}

/** Build a self-contained, printable HTML report. No external assets or scripts are referenced. */
export function buildReviewReportHtml(game: GameRecord, analysis: AnalysisRecord): string {
  const info = gameDisplayInfo(game);
  const engine = analysis.engine;
  const created = new Date(analysis.completedAt ?? analysis.createdAt).toLocaleString('en-US');
  const white = analysis.stats.white;
  const black = analysis.stats.black;

  const statRow = (label: string, w: number | string, b: number | string) =>
    `<tr><td>${escapeHtml(label)}</td><td class="num">${escapeHtml(w)}</td><td class="num">${escapeHtml(b)}</td></tr>`;

  const classRows = MOVE_CLASS_ORDER.map((id) => statRow(MOVE_CLASS_META[id].label, white.counts[id], black.counts[id])).join('');
  const moveRows = analysis.moves
    .map((move) => {
      const meta = MOVE_CLASS_META[move.classification];
      return `<tr>
        <td class="mono">${move.moveNumber}${move.color === 'w' ? '.' : '…'}</td>
        <td class="mono"><strong>${escapeHtml(move.san)}</strong></td>
        <td><span class="pill" style="border-color:${meta.color}55;background:${meta.color}18;color:${meta.color}">${escapeHtml(meta.label)}</span></td>
        <td class="mono">${escapeHtml(formatEvalShort(move.evalBefore))} → ${escapeHtml(formatEvalShort(move.evalAfter))}</td>
        <td class="mono">${move.cpLoss >= 1000 ? '1000+' : `−${Math.round(move.cpLoss)}`}</td>
        <td>${escapeHtml(move.bestMoveSan ?? '—')}</td>
        <td class="explain">${escapeHtml(move.explanation)}</td>
      </tr>`;
    })
    .join('');

  const momentRows = analysis.criticalMoments
    .map(
      (moment) => `<div class="moment">
        <div class="mono small">${escapeHtml(moment.title)}</div>
        <div class="mono eval">${escapeHtml(formatEvalShort(moment.evalBeforeWhite))} → ${escapeHtml(formatEvalShort(moment.evalAfterWhite))}</div>
        <p>${escapeHtml(moment.description)}</p>
      </div>`,
    )
    .join('');

  const opening = analysis.opening;
  const openingMoves = opening.moves.length > 0 ? opening.moves.join(' ') : '—';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>KnightScope review — ${escapeHtml(info.white)} vs ${escapeHtml(info.black)}</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; background: #f4efe5; color: #17251f; line-height: 1.55; }
  .wrap { max-width: 1040px; margin: 0 auto; padding: 32px 20px 56px; }
  header { background: #123d2e; color: #f4f0e6; border-radius: 22px; padding: 30px 32px; }
  .eyebrow { font-size: 11px; letter-spacing: .18em; text-transform: uppercase; color: #d4ab62; font-weight: 800; margin: 0 0 10px; }
  h1 { margin: 0; font-family: Georgia, "Times New Roman", serif; font-size: 34px; line-height: 1.1; letter-spacing: -.02em; }
  h2 { font-family: Georgia, "Times New Roman", serif; font-size: 24px; margin: 0 0 14px; letter-spacing: -.01em; }
  .sub { color: #b7cdbf; margin: 10px 0 0; font-size: 14px; }
  .chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 18px; }
  .chip { display: inline-block; border: 1px solid rgba(255,255,255,.16); background: rgba(255,255,255,.06); border-radius: 999px; padding: 5px 11px; font-size: 12px; font-weight: 600; }
  .grid2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin-top: 18px; }
  .card { background: #fbf8f2; border: 1px solid #ddd5c7; border-radius: 18px; padding: 20px; margin-top: 18px; }
  .hero-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; margin-top: 20px; }
  .stat { background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.12); border-radius: 16px; padding: 16px 18px; }
  .stat .label { font-size: 11px; text-transform: uppercase; letter-spacing: .12em; color: #a9c0b2; font-weight: 700; }
  .stat .big { font-family: Georgia, "Times New Roman", serif; font-size: 34px; font-weight: 700; margin-top: 4px; line-height: 1; }
  .stat .small { font-size: 12px; color: #b7cdbf; margin-top: 6px; }
  table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
  th, td { padding: 9px 10px; border-bottom: 1px solid #e4ded2; text-align: left; vertical-align: top; }
  th { font-size: 11px; text-transform: uppercase; letter-spacing: .1em; color: #667069; }
  td.num { text-align: right; font-variant-numeric: tabular-nums; font-weight: 700; }
  td.mono, .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
  td.explain { color: #57625c; font-size: 12.5px; min-width: 240px; }
  .pill { display: inline-block; border: 1px solid; border-radius: 999px; padding: 2px 8px; font-size: 11px; font-weight: 800; white-space: nowrap; }
  .moments { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .moment { border: 1px solid #ddd5c7; background: #f8f4ec; border-radius: 14px; padding: 14px; }
  .moment p { margin: 6px 0 0; font-size: 13px; color: #57625c; }
  .moment .eval { float: right; font-weight: 700; font-size: 12px; }
  .small { font-size: 12px; }
  .note { font-size: 12px; color: #667069; margin-top: 10px; }
  .method { font-size: 12.5px; color: #57625c; }
  .table-scroll { overflow-x: auto; }
  footer { margin-top: 28px; font-size: 12px; color: #667069; text-align: center; }
  @media (max-width: 760px) { .grid2, .hero-grid, .moments { grid-template-columns: 1fr; } header { padding: 24px 20px; } h1 { font-size: 27px; } .wrap { padding: 18px 12px 40px; } }
  @media print { body { background: #fff; } .card, header { break-inside: avoid; } }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <p class="eyebrow">KnightScope · Full game review</p>
    <h1>${escapeHtml(info.white)} vs ${escapeHtml(info.black)}</h1>
    <p class="sub">${escapeHtml(info.result === '*' ? 'Unfinished' : info.resultLabel)} · ${escapeHtml(info.dateLabel)} · ${escapeHtml(game.event ?? 'Chess game')} · ${escapeHtml(info.timeControlLabel)}</p>
    <div class="chips">
      <span class="chip">${escapeHtml(game.result === '*' ? 'Unfinished' : game.result)}</span>
      <span class="chip">${escapeHtml(opening.eco !== '—' ? `${opening.eco} · ${opening.name}` : opening.name)}</span>
      <span class="chip">${game.moves.length} plies · ${info.moveCount} moves</span>
      ${engine ? `<span class="chip">${escapeHtml(engine.name)} · ${engine.backend === 'multi' ? `${engine.threads} threads` : 'single-threaded'}</span>` : ''}
      <span class="chip">Analyzed locally · ${escapeHtml(created)}</span>
    </div>
    <div class="hero-grid">
      <div class="stat">
        <div class="label">White · ${escapeHtml(info.white)}${info.whiteElo ? ` (${info.whiteElo})` : ''}</div>
        <div class="big">${white.moves > 0 ? `${white.accuracy.toFixed(1)}%` : '—'}</div>
        <div class="small">Accuracy · ${white.averageCentipawnLoss.toFixed(0)} avg centipawn loss · ${white.moves} moves</div>
      </div>
      <div class="stat">
        <div class="label">Black · ${escapeHtml(info.black)}${info.blackElo ? ` (${info.blackElo})` : ''}</div>
        <div class="big">${black.moves > 0 ? `${black.accuracy.toFixed(1)}%` : '—'}</div>
        <div class="small">Accuracy · ${black.averageCentipawnLoss.toFixed(0)} avg centipawn loss · ${black.moves} moves</div>
      </div>
    </div>
  </header>

  <section class="card">
    <h2>Player statistics</h2>
    <table>
      <thead><tr><th>Metric</th><th style="text-align:right">White</th><th style="text-align:right">Black</th></tr></thead>
      <tbody>
        ${statRow('Accuracy', white.moves > 0 ? `${white.accuracy.toFixed(1)}%` : '—', black.moves > 0 ? `${black.accuracy.toFixed(1)}%` : '—')}
        ${statRow('Average centipawn loss', Math.round(white.averageCentipawnLoss), Math.round(black.averageCentipawnLoss))}
        ${statRow('Moves evaluated', white.moves, black.moves)}
        ${classRows}
        ${statRow('Missed wins (total)', white.missedWins, black.missedWins)}
        ${statRow('Missed opportunities (total)', white.missedOpportunities, black.missedOpportunities)}
        ${statRow('Missed draws', white.missedDraws, black.missedDraws)}
      </tbody>
    </table>
    <p class="note">Counts by classification are exclusive. Missed wins and missed opportunities may also have been tagged as mistakes or blunders; the total rows count every move carrying that tag.</p>
  </section>

  <section class="card">
    <h2>Opening</h2>
    <p><strong>${escapeHtml(opening.eco)} · ${escapeHtml(opening.name)}</strong>${opening.variation ? ` — ${escapeHtml(opening.variation)}` : ''}</p>
    <p class="mono small" style="margin-top:10px">${escapeHtml(openingMoves)}</p>
    <p class="note">Identified from the played moves using KnightScope’s bundled ECO opening book${opening.source === 'headers' ? ' (PGN header fallback)' : ''}.</p>
  </section>

  ${analysis.criticalMoments.length > 0 ? `<section class="card"><h2>Critical moments</h2><div class="moments">${momentRows}</div></section>` : ''}

  <section class="card">
    <h2>Move-by-move review</h2>
    <div class="table-scroll">
      <table>
        <thead><tr><th>Move</th><th>San</th><th>Class</th><th>Eval (White POV)</th><th>Loss</th><th>Best</th><th>Engine explanation</th></tr></thead>
        <tbody>${moveRows}</tbody>
      </table>
    </div>
  </section>

  <section class="card">
    <h2>Methodology &amp; privacy</h2>
    <p class="method"><strong>Accuracy.</strong> ${escapeHtml(analysis.analysisMethod.accuracy)}</p>
    <p class="method" style="margin-top:8px"><strong>Classifications.</strong> ${escapeHtml(analysis.analysisMethod.classification)}</p>
    <p class="method" style="margin-top:8px"><strong>Engine.</strong> Every evaluation in this report came from ${escapeHtml(engine?.name ?? 'Stockfish')} running as WebAssembly inside the browser that produced this review. Depth ${analysis.positions[0]?.pass === 'quick' ? analysis.config.quickDepth : 0} quick pass, depth ${analysis.config.deepDepth} deep pass on ${analysis.config.deepMoves} key move(s), MultiPV ${analysis.config.multipv}. No position was evaluated by a server.</p>
    <p class="note">KnightScope is an independent project and is not affiliated with Chess.com. Accuracy and classifications are transparent heuristics, not Chess.com’s proprietary metrics.</p>
  </section>

  <footer>Generated locally by KnightScope · Understand every move. Improve every game.</footer>
</div>
</body>
</html>`;
}

export function downloadReviewReport(game: GameRecord, analysis: AnalysisRecord): void {
  const html = buildReviewReportHtml(game, analysis);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `knightscope-review-${safeFilename(game.white)}-vs-${safeFilename(game.black)}.html`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
