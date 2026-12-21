import { expect, test } from '@playwright/test';

test('shows the branded first-paint loader while the app bundle is still downloading', async ({ page }) => {
  test.setTimeout(60_000);
  let releaseBundle: () => void = () => undefined;
  const bundleGate = new Promise<void>((resolve) => {
    releaseBundle = resolve;
  });
  let delayedEntry = false;

  await page.route(/\/assets\/index-[^/]+\.js$/, async (route) => {
    delayedEntry = true;
    await bundleGate;
    await route.continue();
  });

  // "commit" resolves as soon as the HTML response arrives, before the deferred module executes.
  await page.goto('/', { waitUntil: 'commit' });

  const loader = page.locator('#initial-loader');
  await expect(loader).toBeVisible();
  await expect(loader).toContainText('KnightScope');
  await expect(loader).toContainText('Setting up the board…');
  await expect(loader).toHaveAttribute('role', 'status');
  await expect(loader).toHaveAttribute('aria-label', 'Loading KnightScope');
  expect(delayedEntry).toBe(true);
  // Let the entry bundle through; the loader is replaced by the real landing page.
  releaseBundle();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Understand every move.', { timeout: 20_000 });
  await expect(page.locator('#initial-loader')).toHaveCount(0);
  await expect(page.getByRole('grid', { name: /Interactive preview of the Opera Game/i })).toBeVisible();
});
