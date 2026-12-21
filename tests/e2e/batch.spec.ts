import { expect, test } from '@playwright/test';

const TWO_GAME_PGN = `[Event "Batch Test One"]
[Site "Local"]
[Date "2026.01.02"]
[Round "1"]
[White "Alpha Player"]
[Black "Beta Player"]
[Result "1-0"]
[TimeControl "180"]
[ECO "C20"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 1-0

[Event "Batch Test Two"]
[Site "Local"]
[Date "2026.01.03"]
[Round "2"]
[White "Gamma Player"]
[Black "Delta Player"]
[Result "1/2-1/2"]
[TimeControl "300+3"]
[ECO "D06"]

1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 1/2-1/2`;

test('uploads a multi-game PGN, analyzes the selected games in a batch queue and reveals one malformed game without blocking the valid ones', async ({ browser }) => {
  test.setTimeout(150_000);
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addInitScript(() => {
    window.localStorage.setItem(
      'knightscope:settings:v1',
      JSON.stringify({
        engine: {
          preset: 'custom',
          depth: 10,
          movetimeMs: 500,
          quickDepth: 7,
          quickMovetimeMs: 65,
          deepDepth: 10,
          deepMovetimeMs: 220,
          deepMoves: 2,
          multipv: 2,
          skill: 20,
          threads: 2,
          allowMultithread: true,
        },
      }),
    );
  });
  const page = await context.newPage();

  try {
    await page.goto('/analyze?mode=upload');
    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles({
      name: 'mixed-collection.pgn',
      mimeType: 'application/x-chess-pgn',
      buffer: Buffer.from(`${TWO_GAME_PGN}\n\n[Event "Broken Game"]\n[White "No Moves"]\n[Black "Here"]\n[Result "*"]\n\n*`, 'utf8'),
    });

    const preview = page.locator('section[aria-label="PGN import preview"]');
    await expect(preview).toBeVisible();
    await expect(preview).toContainText('mixed-collection.pgn');
    await expect(preview).toContainText('2 valid games');
    await expect(preview).toContainText('1 could not be read');
    await expect(preview).toContainText('Alpha Player');
    await expect(preview).toContainText('Gamma Player');
    await expect(preview).toContainText(/Game 3: This PGN contains no moves/i);

    // Both valid games are selected by default (the broken game is excluded).
    await expect(preview.getByRole('button', { name: 'Analyze selected (2)' })).toBeEnabled();
    await page.screenshot({ path: '/data/tmp/opencode/batch-preview.png' });
    await preview.getByRole('button', { name: 'Analyze selected (2)' }).click();

    await page.waitForURL(/\/analysis\/pgn-.*\?autostart=1&batch=1/);
    const firstUrl = page.url();
    const firstId = firstUrl.split('/analysis/')[1]!.split('?')[0]!;

    // First game completes, then the queue advances automatically to the second game.
    await expect(page.getByRole('link', { name: 'Full review', exact: true })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText(/Batch queue: 1 more game waiting/i)).toBeVisible();
    await page.waitForURL(/\/analysis\/pgn-.*\?autostart=1&batch=1/, { timeout: 15_000 });
    await expect.poll(() => page.url().split('/analysis/')[1]!.split('?')[0]!).not.toBe(firstId);
    const secondId = page.url().split('/analysis/')[1]!.split('?')[0]!;
    await expect(page.locator('h1')).toContainText('Gamma Player');
    await expect(page.getByRole('link', { name: 'Full review', exact: true })).toBeVisible({ timeout: 60_000 });

    // Both analyses are complete and stored locally; the queue is empty.
    const stored = await page.evaluate(async (ids) => {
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
      const results = [];
      for (const id of ids) {
        const game = await read<{ white: string; pgn: string }>('games', id);
        const analysis = await read<{ status: string; moves: unknown[] }>('analyses', id);
        results.push({ white: game?.white, hasPgn: Boolean(game?.pgn.includes('[Event ')), status: analysis?.status, moves: analysis?.moves?.length ?? 0 });
      }
      db.close();
      return { results, queue: window.sessionStorage.getItem('knightscope:analysis-queue') };
    }, [firstId, secondId]);
    expect(stored.results.map((item) => item.white)).toEqual(['Alpha Player', 'Gamma Player']);
    expect(stored.results.every((item) => item.status === 'complete' && item.moves === 10 && item.hasPgn)).toBe(true);
    expect(stored.queue === null || stored.queue === '[]').toBe(true);
    await expect(page.getByText(/Batch queue:/)).toHaveCount(0);

    // Library contains both completed games.
    await page.goto('/games');
    await expect(page.locator('article')).toHaveCount(2);
    await expect(page.locator('body')).toContainText('Alpha Player');
    await expect(page.locator('body')).toContainText('Gamma Player');
    await expect(page.locator('body')).toContainText('Review complete');
  } finally {
    await context.close();
  }
});

test('continues a batch review in the background while the user browses other pages', async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addInitScript(() => {
    window.localStorage.setItem(
      'knightscope:settings:v1',
      JSON.stringify({
        engine: {
          preset: 'custom',
          depth: 10,
          movetimeMs: 500,
          quickDepth: 7,
          quickMovetimeMs: 55,
          deepDepth: 10,
          deepMovetimeMs: 180,
          deepMoves: 2,
          multipv: 2,
          skill: 20,
          threads: 2,
          allowMultithread: true,
        },
      }),
    );
  });
  const page = await context.newPage();
  try {
    await page.goto('/analyze?mode=upload');
    await page.locator('input[type="file"]').setInputFiles({
      name: 'background-batch.pgn',
      mimeType: 'application/x-chess-pgn',
      buffer: Buffer.from(TWO_GAME_PGN, 'utf8'),
    });
    const preview = page.locator('section[aria-label="PGN import preview"]');
    await expect(preview).toBeVisible();
    await preview.getByRole('button', { name: 'Analyze selected (2)' }).click();
    await page.waitForURL(/\/analysis\/pgn-.*\?autostart=1&batch=1/);

    // Leave the workspace immediately via client-side navigation.
    await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'My games' }).click();
    await page.waitForURL(/\/games$/);
    await expect(page.locator('aside[aria-label="Background analysis"]')).toBeVisible({ timeout: 10_000 });

    // Both queued analyses finish in the background and land in IndexedDB.
    await expect
      .poll(
        async () =>
          page.evaluate(async () => {
            const db = await new Promise<IDBDatabase>((resolve, reject) => {
              const req = indexedDB.open('knightscope', 1);
              req.onsuccess = () => resolve(req.result);
              req.onerror = () => reject(req.error);
            });
            const analyses = await new Promise<Array<{ status?: string }>>((resolve, reject) => {
              const req = db.transaction('analyses').objectStore('analyses').getAll();
              req.onsuccess = () => resolve(req.result as Array<{ status?: string }>);
              req.onerror = () => reject(req.error);
            });
            db.close();
            return analyses.filter((analysis) => analysis.status === 'complete').length;
          }),
        { timeout: 60_000 },
      )
      .toBe(2);

    // The library reveals both reviewed games without requiring a reload.
    const reviewedShelf = page.locator('section[aria-label="Reviewed games"]');
    await expect(reviewedShelf).toBeVisible({ timeout: 15_000 });
    await expect(reviewedShelf).toContainText('Alpha Player');
    await expect(reviewedShelf).toContainText('Gamma Player');
    await expect(page.locator('aside[aria-label="Background analysis"]')).toHaveCount(0);
  } finally {
    await context.close();
  }
});
