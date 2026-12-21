import { readFile } from 'node:fs/promises';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { Chess } from 'chess.js';

test.describe.configure({ mode: 'serial' });

let context: BrowserContext;
let page: Page;
let gameId = '';

const QUICK_SETTINGS = {
  engine: {
    preset: 'custom',
    depth: 12,
    movetimeMs: 700,
    quickDepth: 8,
    quickMovetimeMs: 90,
    deepDepth: 12,
    deepMovetimeMs: 350,
    deepMoves: 4,
    multipv: 3,
    skill: 20,
    threads: 2,
    allowMultithread: true,
  },
};

test.beforeAll(async ({ browser }) => {
  context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  await context.addInitScript((settings) => {
    window.localStorage.setItem('knightscope:settings:v1', JSON.stringify(settings));
  }, QUICK_SETTINGS);
  page = await context.newPage();
});

test.afterAll(async () => {
  await context.close();
});

async function readDownload(download: import('@playwright/test').Download): Promise<string> {
  const filePath = await download.path();
  if (!filePath) throw new Error('Download did not produce a local file');
  return readFile(filePath, 'utf8');
}

async function visibleMoves() {
  return page.locator('section[aria-label="Moves"]:visible');
}

async function clickSquare(square: string) {
  const board = page.locator('[role="grid"][aria-label^="Practice position"]');
  await board.locator(`[data-square="${square}"]`).click();
}

test('imports a pasted PGN, saves it locally and completes a real Stockfish game review', async () => {
  test.setTimeout(120_000);
  await page.goto('/analyze?mode=paste');
  await page.getByRole('button', { name: 'Load a sample game' }).click();
  await page.getByRole('button', { name: /Validate & preview PGN/ }).click();
  await expect(page.getByText('valid game')).toBeVisible();
  await expect(page.getByText('Preview: valid PGN')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'PGN import preview' })).toContainText('Paul Morphy');
  await expect(page.getByRole('region', { name: 'PGN import preview' })).toContainText('17 moves');
  await page.getByRole('button', { name: /Analyze selected \(1\)/ }).click();
  await page.waitForURL(/\/analysis\/paste-/);
  gameId = page.url().split('/analysis/')[1]!.split('?')[0]!;

  await expect(page.getByText('Your full game report is ready.')).toBeVisible({ timeout: 90_000 });
  await expect(page.locator('h1')).toContainText('Paul Morphy');
  await expect(page.locator('h1')).toContainText('Duke of Brunswick');
  await expect(page.getByText('C41 · Philidor Defense').first()).toBeVisible();

  const movesSection = page.locator('section[aria-label="Moves"]:visible');
  await expect(movesSection).toBeVisible();
  await expect(page.locator('section[aria-label="Engine analysis panel"]:visible')).toContainText('Review ·');
  const labels = await movesSection.locator('button[aria-label]').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label') ?? ''));
  const classified = labels.filter((label) => label.includes(', ') && !label.includes('not yet classified'));
  expect(classified.length).toBe(33);
  expect(classified.some((label) => /Best|Excellent|Good|Brilliant|Great/.test(label))).toBe(true);

  const stored = await page.evaluate(async (id) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('knightscope', 1);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const read = <T,>(store: string, key: string) =>
      new Promise<T>((resolve, reject) => {
        const req = db.transaction(store).objectStore(store).get(key);
        req.onsuccess = () => resolve(req.result as T);
        req.onerror = () => reject(req.error);
      });
    const game = await read<{ source: string; moves: string[] }>('games', id);
    const analysis = await read<{ status: string; moves: unknown[]; engine: { backend: string } | null }>('analyses', id);
    db.close();
    return { game, analysis };
  }, gameId);
  expect(stored.game.source).toBe('paste');
  expect(stored.game.moves).toHaveLength(33);
  expect(stored.analysis.status).toBe('complete');
  expect(stored.analysis.moves).toHaveLength(33);
  expect(['single', 'multi']).toContain(stored.analysis.engine?.backend);
});

test('navigates to checkmate, shows move insight and explores an alternative variation safely', async () => {
  const movesSection = await visibleMoves();
  await movesSection.locator('button[aria-label^="Rd8#"]').click();
  const board = page.locator('[role="grid"][aria-label^="Chessboard for"]');
  await expect(board.getByText('Checkmate')).toBeVisible();
  await expect(page.getByRole('meter')).toHaveAttribute('aria-label', /^Engine evaluation #/);
  const insight = page.locator('section[aria-label="Move insight"]:visible');
  await expect(insight).toContainText('Rd8#');
  await expect(insight).toContainText(/top choice|top move/i);
  await expect(insight).toContainText(/Eval loss/i);

  // Go to after 1...e5 and try 2.Nc3 instead of the mainline 2.Nf3.
  await movesSection.locator('button[aria-label^="e5,"]').click();
  await expect(page.getByRole('meter')).toHaveAttribute('aria-label', /Engine evaluation/, { timeout: 30_000 });
  await page.locator('[data-square="b1"]').first().click();
  await page.locator('[data-square="c3"]').first().click();
  await expect(page.getByText(/Exploring a variation/i).first()).toBeVisible();
  await expect(page.locator('body')).toContainText('Original game continuation');
  await expect(page.locator('body')).toContainText('Your alternative line');
  await expect(page.locator('body')).toContainText('2. Nc3');
  await expect(page.locator('body')).toContainText('2. Nf3');
  await expect(page.locator('section[aria-label="Engine analysis panel"]:visible')).toContainText('Live board analysis', { timeout: 30_000 });

  // Undo / redo inside the explored line without touching the main game.
  await page.getByRole('button', { name: 'Undo explored move' }).first().click();
  await expect(page.getByText('Starting point', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Redo explored move' }).first().click();
  await expect(page.getByRole('button', { name: 'Undo explored move' }).first()).toBeEnabled();

  // Original mainline classification is still stored when returning to the game.
  await page.getByRole('button', { name: 'Back to game' }).click();
  await expect(page.getByText(/Exploring a variation/i)).toHaveCount(0);
  const movesAfter = await visibleMoves();
  await expect(movesAfter.locator('button[aria-label^="Rd8#"]')).toBeVisible();
  await expect(movesAfter.locator('button[aria-label^="Qb8+"]')).toBeVisible();

  // Drag-and-drop a piece: 2.Nf3 is the mainline continuation from after 1...e5.
  const boardNow = page.locator('[role="grid"][aria-label^="Chessboard for"]');
  const g1 = await boardNow.locator('[data-square="g1"]').boundingBox();
  const f3 = await boardNow.locator('[data-square="f3"]').boundingBox();
  expect(g1 && f3).toBeTruthy();
  await page.mouse.move(g1!.x + g1!.width / 2, g1!.y + g1!.height / 2);
  await page.mouse.down();
  await page.mouse.move(g1!.x + g1!.width / 2 + 12, g1!.y + g1!.height / 2 - 12, { steps: 4 });
  await page.mouse.move(f3!.x + f3!.width / 2, f3!.y + f3!.height / 2, { steps: 10 });
  await page.mouse.up();
  await expect.poll(async () => (await visibleMoves()).locator('button[aria-current="true"]').first().innerText()).toContain('Nf3');
  await expect(insight).toContainText('Nf3');
});

test('supports annotation gestures, keyboard navigation and engine settings dialog', async () => {
  const board = page.locator('[role="grid"][aria-label^="Chessboard for"]');
  // Hide the engine's best-move arrow so only user annotations are drawn.
  await page.getByRole('button', { name: 'Hide best-move arrow' }).click();
  await expect.poll(() => board.locator('svg polygon').count()).toBe(0);
  const d2 = await board.locator('[data-square="d2"]').boundingBox();
  const d4 = await board.locator('[data-square="d4"]').boundingBox();
  expect(d2 && d4).toBeTruthy();
  await page.mouse.move(d2!.x + d2!.width / 2, d2!.y + d2!.height / 2);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(d4!.x + d4!.width / 2, d4!.y + d4!.height / 2, { steps: 8 });
  await page.mouse.up({ button: 'right' });
  expect(await board.locator('svg polygon').count()).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Clear arrows and highlights' }).click();
  await expect.poll(() => board.locator('svg polygon').count()).toBe(0);
  await page.getByRole('button', { name: 'Show best-move arrow' }).click();

  await page.getByRole('button', { name: 'Draw arrows and highlight squares' }).click();
  await expect(board.getByText('Draw arrows')).toBeVisible();
  await page.getByRole('button', { name: 'Turn off arrow drawing' }).click();
  await expect(board.getByText('Draw arrows')).toHaveCount(0);

  // Auto-play advances through the game; speed controls and sounds are available; Pause stops it.
  await expect(page.getByRole('group', { name: 'Playback speed' })).toBeVisible();
  await page.getByRole('button', { name: 'Playback speed 0.5× (Slow)' }).click();
  await expect(page.getByRole('button', { name: 'Playback speed 0.5× (Slow)' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Mute move sounds' })).toBeVisible();
  await page.keyboard.press('Home');
  await page.getByRole('button', { name: 'Play through the game' }).click();
  await expect((await visibleMoves()).locator('button[aria-current="true"]').first()).toContainText('e4', { timeout: 5_000 });
  await page.getByRole('button', { name: 'Pause autoplay' }).click();
  await page.keyboard.press('Home');

  // Coach mode adds a teaching lesson for the selected move.
  const coachToggle = page.getByRole('button', { name: 'Coach mode' }).first();
  await coachToggle.click();
  await expect(page.locator('section[aria-label="Coach lesson"]:visible')).toBeVisible();
  await coachToggle.click();
  await expect(page.locator('section[aria-label="Coach lesson"]:visible')).toHaveCount(0);

  // Keyboard: End → checkmate, Home → start, ArrowRight → 1.e4.
  await page.keyboard.press('End');
  const insight = page.locator('section[aria-label="Move insight"]:visible');
  await expect(insight).toContainText('Rd8#');
  await page.keyboard.press('Home');
  await expect(insight).toContainText('Starting position');
  await page.keyboard.press('ArrowRight');
  await expect(insight).toContainText('e4');
  const moves = await visibleMoves();
  await expect(moves.locator('button[aria-current="true"]').first()).toContainText('e4');

  // Engine settings dialog opens and closes without altering the saved review.
  await page.locator('button[aria-label="Engine settings"]:visible').first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Engine settings' })).toBeVisible();
  await expect(dialog).toContainText('Analysis preset');
  await expect(dialog.getByRole('button', { name: 'Normal' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Your full game report is ready.')).toBeVisible();
});

test('keeps the completed review in IndexedDB after a page reload', async () => {
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('h1')).toContainText('Paul Morphy');
  await expect(page.getByText('Your full game report is ready.')).toBeVisible({ timeout: 20_000 });
  const moves = await visibleMoves();
  await expect(moves.locator('button[aria-label^="Rd8#"]')).toBeVisible();
  const status = await page.evaluate(async (id) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('knightscope', 1);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return new Promise<string>((resolve, reject) => {
      const req = db.transaction('analyses').objectStore('analyses').get(id);
      req.onsuccess = () => resolve((req.result as { status?: string } | undefined)?.status ?? 'missing');
      req.onerror = () => reject(req.error);
    });
  }, gameId);
  expect(status).toBe('complete');
});

test('full review page synchronises graph, board and move list and exports report and PGN', async () => {
  test.setTimeout(120_000);
  await page.getByRole('link', { name: 'Open full review' }).first().click();
  await page.waitForURL(new RegExp(`/review/${gameId}$`));
  await expect(page.getByRole('heading', { name: 'Player statistics' })).toBeVisible();
  await expect(page.locator('section[aria-label="Game overview"]')).toContainText('Philidor Defense');
  await expect(page.locator('section[aria-label="Game overview"]')).toContainText('C41');
  await expect(page.locator('section[aria-label="Player statistics"]')).toContainText('Avg cp loss');
  await expect(page.getByRole('heading', { name: 'Where the game turned' })).toBeVisible();

  // Move list → board.
  const boardHeader = page.locator('#review-board h3');
  const reviewMoveList = page.locator('section[aria-label="Move list"]:visible');
  await reviewMoveList.locator('button', { hasText: 'O-O-O' }).first().click();
  await expect(boardHeader).toContainText('O-O-O');
  await expect(page.locator('#review-board')).toContainText('12. O-O-O');

  // Graph click → board sync (click early in the game, far from move 12).
  const chart = page.locator('.recharts-wrapper:visible').first();
  await chart.scrollIntoViewIfNeeded();
  const box = await chart.boundingBox();
  expect(box).toBeTruthy();
  const beforeGraphClick = await boardHeader.innerText();
  await page.mouse.move(box!.x + box!.width * 0.2, box!.y + box!.height * 0.5);
  await page.mouse.click(box!.x + box!.width * 0.2, box!.y + box!.height * 0.5);
  await expect.poll(async () => boardHeader.innerText()).not.toBe(beforeGraphClick);

  // Critical moment card → board.
  const criticalCards = page.locator('section[aria-label="Critical moments"] button');
  await expect(criticalCards.first()).toBeVisible();
  const beforeCritical = await boardHeader.innerText();
  await criticalCards.first().click();
  await expect.poll(async () => boardHeader.innerText()).not.toBe(beforeCritical);

  // Export report (standalone HTML) and analyzed PGN.
  const reportDownloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export report' }).click();
  const reportDownload = await reportDownloadPromise;
  expect(reportDownload.suggestedFilename()).toMatch(/^knightscope-review-.*\.html$/);
  const reportHtml = await readDownload(reportDownload);
  expect(reportHtml).toContain('KnightScope');
  expect(reportHtml).toContain('Paul Morphy');
  expect(reportHtml).toContain('Player statistics');
  expect(reportHtml).toContain('Accuracy');

  const pgnDownloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export PGN' }).click();
  const pgnDownload = await pgnDownloadPromise;
  expect(pgnDownload.suggestedFilename()).toMatch(/\.pgn$/);
  const pgn = await readDownload(pgnDownload);
  expect(pgn).toContain('[Event "Paris Opera House"]');
  expect(pgn).toContain('16. Qb8+');

  // Methodology is documented on the page.
  await page.getByText('How this report was calculated').click();
  await expect(page.getByText(/win-probability estimate adapted from the open-source Lichess accuracy formula/i)).toBeVisible();
  await expect(page.getByText(/All calculations ran in a Web Worker on this device/i)).toBeVisible();
});

test('practice mode evaluates attempts with Stockfish, allows retries and persists the score', async () => {
  test.setTimeout(120_000);
  await page.goto(`/practice/${gameId}`);
  await expect(page.getByRole('heading', { name: 'Find the move you missed.' })).toBeVisible();

  const problem = await page.evaluate(async (id) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('knightscope', 1);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const analysis = await new Promise<{ moves: Array<Record<string, unknown>> }>((resolve, reject) => {
      const req = db.transaction('analyses').objectStore('analyses').get(id);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    type M = {
      ply: number;
      san: string;
      classification: string;
      cpLoss: number;
      winProbDrop: number;
      fenBefore: string;
      color: 'w' | 'b';
      bestMoveUci: string | null;
      bestMoveSan: string | null;
    };
    const moves = analysis.moves as unknown as M[];
    const priority = (m: M) => m.cpLoss * 0.55 + m.winProbDrop * 22 + (m.classification === 'blunder' ? 120 : 0);
    const severe = moves.filter((m) => m.bestMoveUci && ['blunder', 'mistake', 'missed_win', 'missed_opportunity'].includes(m.classification));
    let chosen = [...severe].sort((a, b) => priority(b) - priority(a)).slice(0, 12);
    if (!chosen.length) chosen = moves.filter((m) => m.bestMoveUci && m.classification === 'inaccuracy' && m.cpLoss >= 50).sort((a, b) => priority(b) - priority(a)).slice(0, 4);
    const seen = new Set<string>();
    const unique: M[] = [];
    for (const m of chosen) {
      if (seen.has(m.fenBefore)) continue;
      seen.add(m.fenBefore);
      unique.push(m);
    }
    unique.sort((a, b) => a.ply - b.ply);
    return { total: unique.length, first: unique[0] ?? null };
  }, gameId);

  expect(problem.first).not.toBeNull();
  expect(problem.total).toBeGreaterThan(0);
  await expect(page.getByText(`Position 1 of ${problem.total}`)).toBeVisible();
  await expect(page.getByText('Your turn: find the stronger move.')).toBeVisible();
  // The best move is not revealed in the solving prompt.
  await expect(page.locator('body')).not.toContainText('Engine’s move');
  const fenInputValue = await page.locator('#fen-input').count();
  expect(fenInputValue).toBe(0);

  const chess = new Chess(problem.first!.fenBefore);
  const legal = chess.moves({ verbose: true });
  const uciOf = (m: { from: string; to: string; promotion?: string }) => `${m.from}${m.to}${m.promotion ?? ''}`;
  const best = legal.find((m) => uciOf(m) === problem.first!.bestMoveUci) ?? legal[0]!;
  const pieceValue: Record<string, number> = { q: 9, r: 5, b: 3, n: 3, p: 1, k: 0 };
  const bad = [...legal]
    .filter((m) => uciOf(m) !== uciOf(best) && !m.promotion)
    .sort((a, b) => (pieceValue[b.piece] ?? 0) - (pieceValue[a.piece] ?? 0))[0] ?? legal.find((m) => uciOf(m) !== uciOf(best))!;
  expect(bad).toBeTruthy();

  await clickSquare(bad.from);
  await clickSquare(bad.to);
  await page.waitForFunction(() => {
    const text = document.body.innerText;
    return text.includes('Not quite') || text.includes('Solved') || text.includes('could not be evaluated');
  }, undefined, { timeout: 40_000 });
  const afterBad = await page.locator('body').innerText();
  if (afterBad.includes('Not quite')) {
    await expect(page.locator('body')).toContainText('Try again');
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByText('Your turn: find the stronger move.')).toBeVisible();
    await clickSquare(best.from);
    await clickSquare(best.to);
    await page.waitForFunction(() => document.body.innerText.includes('Solved —'), undefined, { timeout: 40_000 });
    await expect(page.locator('body')).toContainText('Solved on attempt');
  } else {
    expect(afterBad).toContain('Solved —');
  }

  await expect(page.locator('section[aria-label="Practice score"]')).toContainText(`1 / ${problem.total}`);
  await expect(page.locator('body')).toContainText('Why it’s better');
  await expect(page.locator('body')).toContainText('In the game:');
  await expect(page.locator('body')).toContainText('Engine’s move');
  const history = await page.evaluate((id) => JSON.parse(window.localStorage.getItem(`knightscope:practice:v1:${id}`) ?? '{}'), gameId);
  expect(history.solved).toContain(0);

  // Progress survives a reload.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('section[aria-label="Practice score"]')).toContainText(`1 / ${problem.total}`);

  // Move on to the next position if there is one.
  if (problem.total > 1) {
    await page.getByRole('button', { name: 'I’m stuck — show the best move' }).click();
    await expect(page.locator('body')).toContainText('The engine’s choice');
    await page.getByRole('button', { name: 'Next position' }).click();
    await expect(page.getByText(`Position 2 of ${problem.total}`)).toBeVisible();
  }
});

test('games library lists the saved review, details exports PGN and deletion removes local data', async () => {
  await page.goto('/games');
  await expect(page.getByRole('heading', { name: /Saved games & reviews/i })).toBeVisible();
  await expect(page.getByText('Paul Morphy vs Duke of Brunswick and Count Isouard')).toBeVisible();
  await expect(page.getByText('Review complete').first()).toBeVisible();
  await page.locator('a[title="Game details"]').first().click();
  await page.waitForURL(new RegExp(`/games/${gameId}$`));
  await expect(page.getByRole('heading', { name: 'Game details' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Accuracy & mistakes at a glance' })).toBeVisible();
  await expect(page.locator('section[aria-label="Saved analysis summary"]')).toContainText('Completed local review');
  await expect(page.getByRole('heading', { name: 'Stored PGN' })).toBeVisible();
  await expect(page.locator('pre')).toContainText('16. Qb8+');
  await expect(page.locator('section[aria-label="Position preview"]')).toContainText(/Stockfish: #/);

  const detailPgnPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export PGN' }).first().click();
  const detailPgn = await detailPgnPromise;
  expect(await readDownload(detailPgn)).toContain('[White "Paul Morphy"]');

  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Delete this saved game?');
  await page.getByRole('button', { name: 'Delete permanently' }).click();
  await page.waitForURL(/\/games$/);
  await expect(page.getByRole('heading', { name: /Your library is ready for its first game/i })).toBeVisible();
});
