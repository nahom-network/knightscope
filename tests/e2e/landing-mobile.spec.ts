import { expect, test, type BrowserContext, type Page } from '@playwright/test';

test.describe('Landing page', () => {
  test('presents the full story and interactive study without loading Stockfish eagerly', async ({ page }) => {
    test.setTimeout(90_000);
    const engineRequests: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/engines/stockfish')) engineRequests.push(request.url());
    });

    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Understand every move.');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Improve every game.');
    await expect(page.locator('body')).toContainText('Analyze your Chess.com games with a powerful chess engine running directly in your browser.');

    // The engine is lazy: opening the landing page must not download WASM.
    expect(engineRequests).toEqual([]);

    // Hero study: step through the Opera Game to checkmate.
    await page.getByRole('button', { name: 'Next move' }).first().click();
    await expect(page.locator('body')).toContainText('16. Qb8+');
    await page.getByRole('button', { name: 'Next move' }).first().click();
    await expect(page.locator('body')).toContainText('16... Nxb8');
    await page.getByRole('button', { name: 'Last move' }).first().click();
    await expect(page.locator('body')).toContainText('17. Rd8#');
    await expect(page.getByRole('grid', { name: /Interactive preview of the Opera Game/i }).getByText('Checkmate')).toBeVisible();

    // All key sections exist.
    for (const heading of [
      'From username to understanding in three moves.',
      'Everything a serious post-game review needs.',
      'See where the game actually turned.',
      'Eleven ways to understand a move.',
      'Your games are yours. That’s a design decision.',
      'Four ways in. One clear review.',
      'Good to know before your first review.',
    ]) {
      await expect(page.getByRole('heading', { name: heading })).toBeAttached();
    }
    await expect(page.locator('body')).toContainText('Sample data is genuine Stockfish 19 Lite WASM output');
    // The sample evaluation graph is interactive: clicking an early point changes the pinned story.
    const sampleCaption = page.getByTestId('sample-graph-caption');
    await sampleCaption.scrollIntoViewIfNeeded();
    const captionBefore = await sampleCaption.innerText();
    const sampleChart = page.locator('#evaluation .recharts-wrapper');
    const sampleBox = await sampleChart.boundingBox();
    expect(sampleBox).toBeTruthy();
    await page.mouse.move(sampleBox!.x + sampleBox!.width * 0.2, sampleBox!.y + sampleBox!.height * 0.5);
    await page.mouse.click(sampleBox!.x + sampleBox!.width * 0.2, sampleBox!.y + sampleBox!.height * 0.5);
    await expect.poll(async () => sampleCaption.innerText()).not.toBe(captionBefore);
    for (const label of ['Brilliant', 'Great', 'Best', 'Excellent', 'Good', 'Inaccuracy', 'Mistake', 'Blunder', 'Missed win', 'Missed opportunity', 'Forced']) {
      await expect(page.locator('section#classifications')).toContainText(label);
    }
    await expect(page.locator('body')).toContainText('No game uploads, ever');
    await expect(page.locator('footer')).toContainText('GPLv3');

    // FAQ accordion opens with the privacy explanation.
    await page.getByRole('button', { name: 'Is my chess analysis really private?' }).click();
    await expect(page.locator('body')).toContainText('Stockfish is compiled to WebAssembly and runs inside a Web Worker on your device.');
    await expect(page.locator('body')).toContainText('never sent to KnightScope');

    // Landing quick analysis: inline validation instead of silent failure.
    await page.getByRole('tab', { name: 'Paste PGN' }).click();
    await page.getByRole('button', { name: /Import and review/ }).click();
    await expect(page.getByRole('alert').first()).toContainText('Paste a PGN game');

    expect(engineRequests).toEqual([]);
  });
});

test.describe('Mobile experience (390 × 844)', () => {
  test.describe.configure({ mode: 'serial' });
  let context: BrowserContext;
  let page: Page;

  test.beforeAll(async ({ browser }) => {
    context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await context.addInitScript(() => {
      const settings = {
        engine: {
          preset: 'custom',
          depth: 10,
          movetimeMs: 500,
          quickDepth: 7,
          quickMovetimeMs: 80,
          deepDepth: 11,
          deepMovetimeMs: 260,
          deepMoves: 3,
          multipv: 2,
          skill: 20,
          threads: 2,
          allowMultithread: true,
        },
      };
      window.localStorage.setItem('knightscope:settings:v1', JSON.stringify(settings));
    });
    page = await context.newPage();
  });

  test.afterAll(async () => {
    await context.close();
  });

  async function expectNoHorizontalOverflow() {
    const metrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth + 1);
  }

  test('landing page is genuinely mobile-first: stacked layout, working menu, no overflow', async () => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Understand every move.');
    await expect(page.getByRole('grid', { name: /Interactive preview of the Opera Game/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Chess.com' })).toBeVisible();
    await expectNoHorizontalOverflow();

    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Navigate KnightScope' })).toBeVisible();
    await dialog.getByRole('link', { name: 'Privacy' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page).toHaveURL(/\/#privacy$/);
    await expectNoHorizontalOverflow();
  });

  test('mobile workspace uses board-first layout, tabs and sticky section navigation', async () => {
    test.setTimeout(150_000);
    await page.goto('/analyze?mode=paste');
    await page.getByRole('button', { name: 'Load a sample game' }).click();
    await page.getByRole('button', { name: /Validate & preview PGN/ }).click();
    await expect(page.getByText('valid game')).toBeVisible();
    await page.getByRole('button', { name: /Analyze selected \(1\)/ }).click();
    await page.waitForURL(/\/analysis\/paste-/);
    // On mobile the engine panel lives in a tab, so the header's Full review link signals completion.
    await expect(page.getByRole('link', { name: 'Full review' })).toBeVisible({ timeout: 90_000 });

    // Board + evaluation bar are visible first; no horizontal scroll.
    const board = page.locator('[role="grid"][aria-label^="Chessboard for"]');
    await board.scrollIntoViewIfNeeded();
    await expect(board).toBeVisible();
    await expect(page.getByRole('meter')).toBeVisible();
    await expectNoHorizontalOverflow();

    const stepBack = await page.getByRole('button', { name: 'Previous move (←)' }).boundingBox();
    const next = await page.getByRole('button', { name: 'Next move (→)' }).boundingBox();
    expect(stepBack && next).toBeTruthy();
    expect(stepBack!.width).toBeGreaterThanOrEqual(32);

    // Bottom navigation switches major analysis sections.
    const bottomNav = page.locator('nav[aria-label="Workspace sections"]');
    await expect(bottomNav).toBeVisible();
    await expect(bottomNav.getByRole('button')).toHaveCount(3);

    await bottomNav.getByRole('button', { name: 'Engine' }).click();
    await expect(page.locator('section[aria-label="Engine analysis panel"]:visible')).toContainText('Engine analysis');
    await expect(page.locator('section[aria-label="Engine analysis panel"]:visible')).toContainText('Review ·');

    await bottomNav.getByRole('button', { name: 'Review' }).click();
    await expect(page.locator('section[aria-label="Game review ready"]:visible')).toContainText('Your full game report is ready.');
    await expect(page.locator('section[aria-label="Accuracy summary"]:visible')).toBeVisible();
    await expect(page.locator('section[aria-label="Evaluation graph"]:visible')).toBeVisible();
    await expectNoHorizontalOverflow();

    await bottomNav.getByRole('button', { name: 'Moves' }).click();
    const visibleMoves = page.locator('section[aria-label="Moves"]:visible');
    await expect(visibleMoves).toBeVisible();
    await visibleMoves.locator('button[aria-label^="Rd8#"]').click();
    await expect(page.getByRole('meter')).toHaveAttribute('aria-label', /^Engine evaluation #/);
    await expect(page.locator('section[aria-label="Move insight"]:visible')).toContainText('Rd8#');
    await expectNoHorizontalOverflow();

    // Touch interaction: go back to the start and tap a piece to its destination.
    await page.getByRole('button', { name: 'First move (Home)' }).click();
    const touchBoard = page.locator('[role="grid"][aria-label^="Chessboard for"]');
    await touchBoard.locator('[data-square="e2"]').tap();
    await touchBoard.locator('[data-square="e4"]').tap();
    await expect.poll(async () => page.locator('section[aria-label="Moves"]:visible button[aria-current="true"]').first().innerText()).toContain('e4');
    await expect(page.locator('section[aria-label="Move insight"]:visible')).toContainText('e4');

    // FEN studio stacks cleanly on a phone as well.
    await page.goto('/analyze?mode=fen');
    await expect(page.locator('section[aria-label="Engine analysis panel"]')).toContainText('Live board analysis · depth', { timeout: 60_000 });
    await expectNoHorizontalOverflow();
    await expect(page.getByRole('grid', { name: 'FEN analysis board' })).toBeVisible();
  });
});
