import { expect, test } from '@playwright/test';

test('coach mode plays a practice game against Stockfish and gives feedback on moves', async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addInitScript(() => {
    window.localStorage.setItem(
      'knightscope:settings:v1',
      JSON.stringify({
        engine: {
          preset: 'custom',
          depth: 10,
          movetimeMs: 400,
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
    await page.goto('/coach');
    await expect(page.getByRole('heading', { name: /Play the bot/i })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Coach' })).toBeVisible();
    await expect(page.locator('section[aria-label="Coach feedback"]')).toContainText('Coach mode is watching');

    // Choose the easier bot for a quick game.
    await page.getByRole('group', { name: 'Bot difficulty' }).getByRole('button', { name: /Beginner bot/i }).click();

    // Play 1. e4 and wait for the coach verdict plus the bot's reply.
    await page.locator('[data-square="e2"]').first().click();
    await page.locator('[data-square="e4"]').first().click();
    const feedback = page.locator('section[aria-label="Coach feedback"]');
    await expect(feedback).toContainText('Coach verdict', { timeout: 60_000 });
    await expect(feedback).toContainText(/Best move|Great move|Excellent|Good move|Brilliant/i);
    await expect(feedback).toContainText('Coach’s line');

    const history = page.locator('ol[aria-label="Played moves"]');
    await expect(history.getByLabel(/^You: /)).toHaveCount(1, { timeout: 60_000 });
    await expect(history.getByLabel(/^Bot: /)).toHaveCount(1, { timeout: 60_000 });

    // Starting a new game clears the board and feedback.
    await page.getByRole('button', { name: 'New game', exact: true }).click();
    await expect(feedback).toContainText('Coach mode is watching');
    await expect(history).toHaveCount(0);

    // Playing as Black lets the bot make the opening move automatically.
    await page.getByRole('button', { name: 'Play as Black' }).click();
    await expect(history.getByLabel(/^Bot: /)).toHaveCount(1, { timeout: 60_000 });
  } finally {
    await context.close();
  }
});
