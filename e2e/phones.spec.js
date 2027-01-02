const { devices } = require('@playwright/test');
const { test, expect } = require('./helpers');

// Real WebRTC between separate browser contexts, introduced by the local server in playwright.config.js.
const LOCAL = { host: 'localhost', port: 4311, path: '/', secure: false, config: { iceServers: [] } };
const useLocal = context => context.addInitScript(peer => { window.NTC_PEER = peer; }, LOCAL);
const live = (page, phase) => expect(page.locator('#join-root')).toContainText(phase);

test.beforeEach(async ({ context }) => useLocal(context));

async function openRoom(page) {
  await page.goto('/host.html');
  await page.getByRole('button', { name: /Let phones join/ }).click();
  await expect(page.locator('#room-status')).toHaveText('0 phones connected');
  return page.locator('#room-code').innerText();
}

async function phone(browser, baseURL, code, name) {
  const context = await browser.newContext({ ...devices['Pixel 7'], baseURL, serviceWorkers: 'block' });
  await useLocal(context);
  const page = await context.newPage();
  await page.goto(`/join.html?room=${code}`);
  await page.getByLabel('Your name or team').fill(name);
  await page.getByRole('button', { name: 'Join' }).click();
  await live(page, `You're in, ${name}`);
  return page;
}

async function guess(page, text) {
  await page.getByLabel('Your guess').fill(text);
  await page.getByRole('button', { name: 'Send' }).click();
}

test('two phones play a question and score themselves', async ({ page, browser, baseURL }) => {
  const code = await openRoom(page);
  await expect(page.locator('#room-qr svg')).toBeVisible();
  const ann = await phone(browser, baseURL, code, 'Ann');
  const bo = await phone(browser, baseURL, code, 'Bo');
  await expect(page.locator('#room-status')).toHaveText('2 phones connected');

  await page.locator('#solo-admin-play-btn').click();
  await guess(ann, 'ryan reynolds');
  await live(ann, 'Correct! +10');
  await guess(bo, 'Drake');
  await live(bo, 'Not Drake');

  await page.locator('#solo-admin-next-fact-btn').click();
  await guess(bo, 'Reynolds');
  // Both have it, so the answer shows without the host doing anything.
  await live(ann, 'Ryan Reynolds');
  await live(bo, 'You got it for 7 points');
  await live(bo, '2nd of 2');
  await expect(ann.locator('#join-score')).toHaveText('Ann: 10');
  await expect(page.locator('#solo-admin-award-panel')).toBeHidden();
});

test('a phone keeps its score after a refresh, and so does the room', async ({ page, browser, baseURL }) => {
  const code = await openRoom(page);
  const ann = await phone(browser, baseURL, code, 'Ann');
  await page.locator('#solo-admin-play-btn').click();
  await guess(ann, 'Ryan Reynolds');
  await live(ann, 'You got it for 10 points');

  await ann.reload();
  await ann.getByRole('button', { name: 'Join' }).click();
  await expect(ann.locator('#join-score')).toHaveText('Ann: 10');
  await expect(page.locator('.team-name')).toHaveCount(1);

  await page.reload();
  await expect(page.locator('#room-code')).toHaveText(code);
  await expect(page.locator('#room-status')).toHaveText('1 phone connected', { timeout: 20000 });
  await expect(ann.locator('#join-connection')).toHaveText('');
  await expect(ann.locator('#join-score')).toHaveText('Ann: 10');
});

test('a connected phone plays on when the introduction server goes away', async ({ page, browser, baseURL }) => {
  const code = await openRoom(page);
  const context = await browser.newContext({ ...devices['Pixel 7'], baseURL, serviceWorkers: 'block' });
  await useLocal(context);
  await context.addInitScript(() => {
    const Native = window.WebSocket;
    window.sockets = [];
    window.WebSocket = class extends Native {
      constructor(...args) { super(...args); window.sockets.push(this); }
    };
  });
  const ann = await context.newPage();
  await ann.goto(`/join.html?room=${code}`);
  await ann.getByLabel('Your name or team').fill('Ann');
  await ann.getByRole('button', { name: 'Join' }).click();
  await live(ann, "You're in, Ann");
  await ann.evaluate(() => window.sockets.forEach(s => s.close()));
  await ann.waitForTimeout(1000);
  await expect(ann.locator('#join-connection')).toHaveText('');
  await page.locator('#solo-admin-play-btn').click();
  await guess(ann, 'Ryan Reynolds');
  await live(ann, 'You got it for 10 points');
  expect(await ann.evaluate(() => window.sockets.length)).toBe(1);

  // Cleared points must not be taken away a second time when the question restarts.
  page.on('dialog', d => d.accept());
  await page.getByRole('button', { name: /Clear Scores|Reset Scores/i }).first().click();
  await expect(ann.locator('#join-score')).toHaveText('Ann: 0');
  await page.locator('#solo-admin-reset-q-btn').click();
  await expect(ann.locator('#join-score')).toHaveText('Ann: 0');
});

test('a display on another device shows the code, then the game', async ({ page, browser, baseURL }) => {
  const code = await openRoom(page);
  const context = await browser.newContext({ baseURL, serviceWorkers: 'block' });
  await useLocal(context);
  const display = await context.newPage();
  await display.goto(`/index.html?room=${code}`);
  await expect(display.locator('#display-lobby-code')).toHaveText(code);
  await expect(page.getByText('Display connected').first()).toBeVisible();
  await phone(browser, baseURL, code, '<b>Ann</b>');
  await expect(display.locator('#display-lobby-players li')).toHaveText('<b>Ann</b>');
  await page.locator('#solo-admin-play-btn').click();
  await expect(display.locator('#display-lobby')).toBeHidden();
  await expect(display.locator('.fact-card.revealed')).toHaveCount(1);
  await expect(display.locator('#display-room-chip')).toHaveText(`Join with code ${code}`);
});

test('a wrong code and a removed player both get a clear message', async ({ page, browser, baseURL }) => {
  await page.goto('/join.html');
  await page.getByLabel('Game code').fill('BCDFG');
  await page.getByLabel('Your name or team').fill('Ann');
  await page.getByRole('button', { name: 'Join' }).click();
  await expect(page.getByRole('alert')).toContainText('No game found with the code BCDFG', { timeout: 15000 });

  const code = await openRoom(page);
  const ann = await phone(browser, baseURL, code, 'Ann');
  await page.getByRole('button', { name: 'Remove Ann' }).click();
  await expect(ann.getByRole('alert')).toContainText('removed you');
  // Joining again on purpose is allowed.
  await ann.getByRole('button', { name: 'Join' }).click();
  await live(ann, "You're in, Ann");
});

test('replaying a question never pays twice, and a phone that leaves is not waited for', async ({ page, browser, baseURL }) => {
  const code = await openRoom(page);
  const ann = await phone(browser, baseURL, code, 'Ann');
  const bo = await phone(browser, baseURL, code, 'Bo');
  const start = page.locator('#solo-admin-play-btn');
  await start.click();
  await guess(ann, 'Ryan Reynolds');
  await live(ann, 'Correct! +10');
  await bo.close();
  // A phone that just goes silent is noticed within about 16 seconds.
  await expect(ann.locator('#join-root')).toContainText('You got it for 10 points', { timeout: 20000 });

  await page.locator('#solo-admin-next-q-btn').click();
  await page.locator('#solo-admin-prev-q-btn').click();
  await live(ann, "You're in, Ann");
  await expect(ann.locator('#join-score')).toHaveText('Ann: 10');
  await start.click();
  await expect(ann.locator('#join-score')).toHaveText('Ann: 0');
  await guess(ann, 'Ryan Reynolds');
  await live(ann, 'You got it for 10 points');
  await expect(ann.locator('#join-score')).toHaveText('Ann: 10');
});

test('a refresh does not end the question, and a new run keeps the old points', async ({ page, browser, baseURL }) => {
  const code = await openRoom(page);
  const ann = await phone(browser, baseURL, code, 'Ann');
  const bo = await phone(browser, baseURL, code, 'Bo');
  const start = page.locator('#solo-admin-play-btn');
  await start.click();
  await guess(ann, 'Ryan Reynolds');
  await live(ann, 'Correct! +10');
  await bo.reload();
  await bo.waitForTimeout(1500);
  await live(ann, 'Correct! +10');
  await bo.getByRole('button', { name: 'Join' }).click();
  await guess(bo, 'Ryan Reynolds');
  await live(bo, 'You got it for 10 points');

  await page.evaluate(() => playAgain());
  await start.click();
  await expect(ann.getByLabel('Your guess')).toBeVisible();
  await expect(ann.locator('#join-score')).toHaveText('Ann: 10');
});
