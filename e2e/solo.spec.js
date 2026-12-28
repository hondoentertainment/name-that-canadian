const { test, expect } = require('./helpers');
const data = require('../data/categories.json');

const all = Object.keys(data.categoryMeta).flatMap(k => data[k]);

async function currentAnswer(page) {
  const hint = await page.locator('.solo-hints li').first().locator('span').last().textContent();
  return all.find(q => q.facts[0] === hint);
}

test('a full pack can be played, scored and remembered', async ({ page }) => {
  await page.goto('/index.html');
  await page.getByRole('link', { name: 'Play on your own' }).click();
  await page.getByRole('button', { name: /Sports Heroes/ }).click();
  for (let i = 0; i < 11; i++) {
    await expect(page.getByText(`Question ${i + 1} of 11`)).toBeVisible();
    const q = await currentAnswer(page);
    await page.getByLabel('Your guess').fill(q.canadian.toLowerCase());
    await page.getByRole('button', { name: 'Guess', exact: true }).click();
    await expect(page.getByRole('heading', { name: q.canadian })).toBeVisible();
    await page.getByRole('button', { name: i === 10 ? 'See your result' : 'Next question' }).click();
  }
  await expect(page.getByRole('heading', { name: '120 of 120 points' })).toBeVisible();
  await page.getByRole('button', { name: 'Choose a pack' }).click();
  await expect(page.getByText('Best 120 of 120')).toBeVisible();
});

test('wrong guesses open hints, then show the answer', async ({ page }) => {
  await page.goto('/solo.html');
  await page.getByRole('button', { name: /Celebrity Stars/ }).click();
  const q = await currentAnswer(page);
  for (let shown = 1; shown <= 4; shown++) {
    await expect(page.locator('.solo-hints li:not(.waiting)')).toHaveCount(shown);
    await page.getByLabel('Your guess').fill('<b>nobody</b>');
    await page.getByLabel('Your guess').press('Enter');
  }
  await expect(page.getByRole('heading', { name: q.canadian })).toBeVisible();
  await expect(page.getByText('Score 0')).toBeVisible();
});

test('the daily puzzle is played once and starts a streak', async ({ page }) => {
  await page.goto('/solo.html?daily');
  const q = await currentAnswer(page);
  await page.getByRole('button', { name: 'Show next hint' }).click();
  await expect(page.getByText('Worth 7 points')).toBeVisible();
  await page.getByLabel('Your guess').fill(q.canadian);
  await page.getByLabel('Your guess').press('Enter');
  await page.getByRole('button', { name: 'See your result' }).click();
  await expect(page.getByText('Your streak is 1 day.')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: `You got ${q.canadian}` })).toBeVisible();
});

test('nothing scrolls sideways', async ({ page }) => {
  for (const url of ['/index.html', '/solo.html', '/solo.html?daily', '/host.html']) {
    await page.goto(url);
    const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(extra, url).toBeLessThanOrEqual(0);
  }
});
