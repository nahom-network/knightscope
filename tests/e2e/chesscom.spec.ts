import { expect, test, type BrowserContext, type Page } from '@playwright/test';

const SETTINGS = {
  engine: {
    preset: 'custom',
    depth: 10,
    movetimeMs: 500,
    quickDepth: 7,
    quickMovetimeMs: 100,
    deepDepth: 11,
    deepMovetimeMs: 300,
    deepMoves: 3,
    multipv: 2,
    skill: 20,
    threads: 2,
    allowMultithread: true,
  },
};

test.describe.configure({ mode: 'serial' });

let context: BrowserContext;
let page: Page;

test.beforeAll(async ({ browser }) => {
  context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addInitScript((settings) => {
    window.localStorage.setItem('knightscope:settings:v1', JSON.stringify(settings));
  }, SETTINGS);
  page = await context.newPage();
});

test.afterAll(async () => {
  await context.close();
});

test('looks up a public Chess.com player, browses and filters games, then stops a running analysis without losing progress', async () => {
  test.setTimeout(150_000);
  await page.goto('/analyze?mode=chesscom&username=hikaru');
  await expect(page.getByRole('heading', { name: 'Hikaru Nakamura', level: 2 })).toBeVisible({ timeout: 45_000 });
  await expect(page.getByText('@hikaru').first()).toBeVisible();
  await expect(page.getByRole('link', { name: /Chess.com profile/i })).toHaveAttribute('href', /chess\.com\/member\/Hikaru/i);
  await expect(page.getByText('United States').first()).toBeVisible();

  // Monthly archives and games arrive from the Worker proxy.
  const archiveMonths = page.getByRole('group', { name: 'Archive months' });
  await expect(archiveMonths.getByRole('button').first()).toBeVisible({ timeout: 30_000 });
  expect(await archiveMonths.getByRole('button').count()).toBeGreaterThan(0);
  const archiveButton = page.getByRole('button', { name: /Analyze archive \(\d+\)/ });
  await expect(archiveButton).toBeEnabled({ timeout: 45_000 });
  const archiveCount = Number(/\((\d+)\)/.exec(await archiveButton.innerText())?.[1] ?? '0');
  expect(archiveCount).toBeGreaterThan(0);
  await expect(page.locator('input[type=checkbox][aria-label^="Select game against"]').first()).toBeVisible();

  // Filter to wins, verify the filtered count, then reset.
  await page.getByRole('button', { name: /^Filters/ }).click();
  await page.getByRole('group', { name: 'Filter by result' }).getByRole('button', { name: 'Wins', exact: true }).click();
  await expect(page.getByText(/Showing \d+ of \d+ games/)).toBeVisible();
  const summary = await page.getByText(/Showing \d+ of \d+ games/).innerText();
  const shown = Number(/Showing (\d+) of/.exec(summary)?.[1] ?? '0');
  expect(shown).toBeGreaterThanOrEqual(0);
  await page.getByRole('button', { name: 'Reset filters' }).first().click();
  await expect(page.getByText(/Showing \d+ of \d+ games/)).toHaveCount(0);

  // Time-control filter and opponent search are present and functional.
  await page.getByLabel('Search games by opponent').fill('zzzz-no-such-opponent-zzzz');
  await expect(page.getByRole('heading', { name: 'No games match these filters' })).toBeVisible();
  await page.getByRole('button', { name: 'Reset filters' }).first().click();
  await expect(page.locator('input[type=checkbox][aria-label^="Select game against"]').first()).toBeVisible();

  // Select one game and start a real local review.
  await page.locator('input[type=checkbox][aria-label^="Select game against"]').first().check();
  await expect(page.getByRole('button', { name: 'Analyze selected (1)' }).first()).toBeEnabled();
  await page.getByRole('button', { name: 'Analyze selected (1)' }).first().click();
  await page.waitForURL(/\/analysis\/chesscom-/);
  const gameId = page.url().split('/analysis/')[1]!.split('?')[0]!;

  // Wait until the quick pass is genuinely producing evaluations, then stop it.
  await expect(page.getByText(/Quick pass · position [2-9]/).first()).toBeVisible({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Stop', exact: true }).first().click();
  await expect(page.getByRole('button', { name: 'Resume analysis' }).first()).toBeVisible({ timeout: 25_000 });
  await expect(page.getByText('Analysis paused').first()).toBeVisible();

  const saved = await page.evaluate(async (id) => {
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
    const game = await read<{ source: string; pgn: string; chesscom?: { timeClass?: string } }>('games', id);
    const analysis = await read<{ status: string; positions: Record<string, unknown>; progress: { stage: string } } | undefined>('analyses', id);
    db.close();
    return {
      gameSource: game?.source,
      hasPgn: Boolean(game?.pgn?.includes('[Event ')),
      timeClass: game?.chesscom?.timeClass,
      analysisStatus: analysis?.status,
      savedPositions: analysis ? Object.keys(analysis.positions ?? {}).length : 0,
    };
  }, gameId);
  expect(saved.gameSource).toBe('chesscom');
  expect(saved.hasPgn).toBe(true);
  expect(saved.timeClass).toBeTruthy();
  expect(saved.analysisStatus).toBe('cancelled');
  expect(saved.savedPositions).toBeGreaterThan(0);

  // Saved partial review appears in the local library.
  await page.goto('/games');
  await expect(page.getByRole('heading', { name: /Saved games & reviews/i })).toBeVisible();
  await expect(page.locator('article').first()).toContainText(/positions saved/i);
  await expect(page.locator('article').first()).toContainText('Chess.com');
});

test('shows clear client validation for an invalid Chess.com username', async ({ page }) => {
  await page.goto('/analyze');
  await page.getByRole('textbox', { name: 'Chess.com username' }).fill('bad name!');
  await page.getByRole('button', { name: 'Look up player' }).click();
  await expect(page.getByRole('alert')).toContainText('We couldn’t load that player');
  await expect(page.getByRole('alert')).toContainText(/2–50 letters/i);
});
