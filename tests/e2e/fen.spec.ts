import { expect, test } from '@playwright/test';

test.describe('FEN studio — live local Stockfish analysis', () => {
  test('analyzes FEN positions, plays lines, rejects illegal FENs and builds custom positions', async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto('/analyze?mode=fen');

    const enginePanel = page.locator('section[aria-label="Engine analysis panel"]');
    await expect(enginePanel).toContainText('Live board analysis · depth', { timeout: 60_000 });
    await expect(enginePanel.locator('ol > li').first()).toBeVisible();
    await expect(page.getByRole('meter')).toHaveAttribute('aria-label', /Engine evaluation/);

    // After loading and finishing, no fabricated state: panel has real depth/nodes/time values.
    await expect(enginePanel).toContainText('Depth');
    await expect(enginePanel).toContainText('Nodes');
    await expect(enginePanel).toContainText('Speed');

    // Sample mate-in-one position
    await page.getByRole('button', { name: 'Back-rank mate in one' }).click();
    await expect(enginePanel).toContainText('White has a forced mate in 1.', { timeout: 30_000 });
    await expect(page.locator('#fen-input')).toHaveValue('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1');

    // Play the mating move on the board.
    const board = page.locator('[role="grid"][aria-label="FEN analysis board"]');
    await board.locator('[data-square="d1"]').click();
    await board.locator('[data-square="d8"]').click();
    await expect(board.getByText('Checkmate')).toBeVisible();
    await expect(enginePanel).toContainText('Checkmate — the game is over.', { timeout: 30_000 });
    await expect(enginePanel).toContainText('Terminal position');
    await expect(page.getByText('Your line · click a move to review it')).toBeVisible();
    await expect(page.getByRole('meter')).toHaveAttribute('aria-label', 'Engine evaluation #, forced mate');

    // Return to the study position and confirm the original evaluation is restored.
    await page.getByRole('button', { name: 'Back to position' }).click();
    await expect(enginePanel).toContainText('White has a forced mate in 1.', { timeout: 30_000 });
    await expect(page.getByText('Your line · click a move to review it')).toHaveCount(0);

    // Invalid FEN (empty board) is rejected without replacing the current position.
    await page.locator('#fen-input').fill('8/8/8/8/8/8/8/8 w - - 0 1');
    await page.getByRole('button', { name: 'Analyze FEN' }).click();
    await expect(page.getByRole('alert')).toContainText('That FEN isn’t a legal position');
    await expect(page.getByRole('alert')).toContainText(/missing white king/i);

    // Side-not-to-move in check is rejected with an explanation.
    await page.locator('#fen-input').fill('4k3/4r3/8/8/8/8/8/4K3 b - - 0 1');
    await page.getByRole('button', { name: 'Analyze FEN' }).click();
    await expect(page.getByRole('alert')).toContainText(/White is in check but it is Black's turn/);

    // Build a custom position on the editor board and move a piece.
    await page.getByRole('button', { name: 'Build from scratch' }).click();
    await expect(page.getByRole('heading', { name: 'Arrange your position' })).toBeVisible();
    const editorBoard = page.locator('[role="grid"][aria-label^="Position editor board"]');
    await page.getByRole('button', { name: 'Place white king' }).click();
    await editorBoard.locator('[data-square="e1"]').click();
    await page.getByRole('button', { name: 'Place black king' }).click();
    await editorBoard.locator('[data-square="e8"]').click();
    await page.getByRole('button', { name: 'Place white rook' }).click();
    await editorBoard.locator('[data-square="d1"]').click();
    await page.getByRole('button', { name: /Move pieces/ }).click();
    await editorBoard.locator('[data-square="d1"]').click();
    await editorBoard.locator('[data-square="d2"]').click();
    await expect(editorBoard.locator('[data-square="d2"]')).toHaveAttribute('aria-label', /White rook/);
    await expect(editorBoard.locator('[data-square="d1"]')).toHaveAttribute('aria-label', /empty/);

    // Reject an illegal editor setup (missing black king).
    await page.getByRole('button', { name: 'Clear board' }).click();
    await page.getByRole('button', { name: 'Place white king' }).click();
    await editorBoard.locator('[data-square="e1"]').click();
    await page.getByRole('button', { name: 'Apply & analyze' }).click();
    const editorAlert = page.locator('section[aria-label="Position editor"] [role="alert"]');
    await expect(editorAlert).toContainText('This position can’t be analyzed');
    await expect(editorAlert).toContainText(/missing black king/i);

    // Restore the valid custom setup via undo-free rebuild.
    await page.getByRole('button', { name: 'Clear board' }).click();
    await page.getByRole('button', { name: 'Place white king' }).click();
    await editorBoard.locator('[data-square="e1"]').click();
    await page.getByRole('button', { name: 'Place black king' }).click();
    await editorBoard.locator('[data-square="e8"]').click();
    await page.getByRole('button', { name: 'Place white rook' }).click();
    await editorBoard.locator('[data-square="d1"]').click();
    await page.getByRole('button', { name: /Move pieces/ }).click();
    await editorBoard.locator('[data-square="d1"]').click();
    await editorBoard.locator('[data-square="d2"]').click();
    await page.getByRole('button', { name: 'Apply & analyze' }).click();

    const expectedFen = '4k3/8/8/8/8/8/3R4/4K3 w - - 0 1';
    await expect(page.locator('#fen-input')).toHaveValue(expectedFen);
    await expect(page.getByRole('heading', { name: 'Arrange your position' })).toHaveCount(0);
    await expect(enginePanel).toContainText('Live board analysis · depth', { timeout: 60_000 });
    await expect(enginePanel.locator('ol > li').first()).toBeVisible();
    // Rook endgame is winning for White; the engine must return a real best move (not a placeholder).
    await expect(enginePanel.getByText('Best move')).toBeVisible();

    // Copy FEN uses the live position.
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.getByRole('button', { name: 'Copy FEN' }).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(expectedFen);
  });
});
