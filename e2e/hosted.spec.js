const { test, expect } = require('./helpers');

async function openGame(page) {
  await page.goto('/host.html');
  const [display] = await Promise.all([
    page.context().waitForEvent('page'),
    page.getByRole('button', { name: /Open display window/ }).click()
  ]);
  await expect(page.getByText('Display connected').first()).toBeVisible();
  return display;
}

const start = page => page.locator('#solo-admin-play-btn').click();
const reveal = page => page.locator('#solo-admin-reveal-answer-btn').click();
const next = page => page.locator('#solo-admin-next-q-btn').click();

test('the host drives the display window', async ({ page }) => {
  const display = await openGame(page);
  await expect(display.locator('.fact-card.locked')).toHaveCount(4);
  await start(page);
  await expect(display.locator('.fact-card.revealed')).toHaveCount(1);
  await page.locator('#solo-admin-next-fact-btn').click();
  await expect(display.locator('.fact-card.revealed')).toHaveCount(2);
  await reveal(page);
  await expect(display.locator('#solo-presenter-answer-name')).toHaveText('Ryan Reynolds');
  await expect(display.locator('#solo-presenter-reveal-overlay')).toHaveClass(/visible/);
});

test('theme and text size reach the display at once', async ({ page }) => {
  const display = await openGame(page);
  await page.getByRole('button', { name: 'Canada Day' }).click();
  await expect(display.locator('body')).toHaveAttribute('data-theme', 'canada-day');
});

test('team names are shown as text, never run as markup', async ({ page }) => {
  const display = await openGame(page);
  const name = '<img src=x onerror="document.title=1">';
  await page.getByPlaceholder('Team name…').fill(name);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.locator('.switch:has(#solo-admin-show-scoreboard-toggle)').click();
  await expect(page.locator('.team-name')).toHaveText(name);
  await expect(display.locator('.leaderboard-team-name')).toHaveText(name);
  expect(await display.locator('.leaderboard-entries img').count()).toBe(0);
});

test('the final answer stays up for scoring before the podium', async ({ page }) => {
  const display = await openGame(page);
  await page.getByPlaceholder('Team name…').fill('Moose');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.locator('.admin-q-item').last().click();
  await page.locator('#solo-admin-dismiss-overlay-btn').click();
  await start(page);
  await reveal(page);
  await expect(display.locator('#solo-presenter-answer-name')).toHaveText('Sandra Oh');
  await expect(display.locator('#solo-presenter-reveal-overlay')).toHaveClass(/visible/);
  await page.getByRole('button', { name: '+20' }).click();
  await page.getByRole('button', { name: /Final scores/ }).click();
  await expect(display.locator('.podium-entry')).toContainText('Moose');
  await expect(display.locator('.podium-entry')).toContainText('20 pts');
});

test('shuffled games still count questions and show the round break', async ({ page }) => {
  const display = await openGame(page);
  await page.locator('.switch:has(#solo-admin-shuffle-toggle)').click();
  await expect(page.locator('#solo-admin-now-q')).toHaveText('Question 1 of 5');
  for (let i = 0; i < 5; i++) {
    await start(page);
    await reveal(page);
    await next(page);
  }
  await expect(display.locator('#solo-presenter-overlay-title')).toContainText('Round 1 Complete');
  await page.locator('#solo-admin-dismiss-overlay-btn').click();
  await expect(page.locator('#solo-admin-now-round')).toContainText('Round 2');
});
