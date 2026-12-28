const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../js/game-logic.js');
const data = require('../data/categories.json');

const packs = Object.keys(data.categoryMeta).map(k => data[k]);
const all = packs.flat();
const find = name => all.find(q => q.canadian === name);

test('every pack is complete, unique across packs and free of giveaways', () => {
  assert.deepEqual(L.validatePacks(data), []);
});

test('validatePacks reports short packs, repeats and giveaway hints', () => {
  const q = { id: 1, roundNum: 1, roundName: 'R', canadian: 'Terry Fox', facts: ['Terry Fox ran', 'b', 'c', 'd'], notes: 'n' };
  const problems = L.validatePacks({ categoryMeta: { a: {}, b: {} }, a: [q], b: [q] }).join('\n');
  assert.match(problems, /has 1 questions/);
  assert.match(problems, /also in a/);
  assert.match(problems, /hint 1 gives away/);
});

test('escapeHtml neutralises markup', () => {
  assert.equal(L.escapeHtml(`<img onerror="x">'&`), '&lt;img onerror=&quot;x&quot;&gt;&#39;&amp;');
  assert.equal(L.escapeHtml(null), '');
});

test('shuffled order keeps rounds together and the final last', () => {
  const order = L.buildQuestionOrder(packs[0]);
  assert.deepEqual([...order.slice(0, 5)].sort((a, b) => a - b), [0, 1, 2, 3, 4]);
  assert.deepEqual([...order.slice(5, 10)].sort((a, b) => a - b), [5, 6, 7, 8, 9]);
  assert.equal(order[10], 10);
});

test('labels and title cards depend on position', () => {
  assert.equal(L.positionLabel(0), 'Question 1 of 5');
  assert.equal(L.positionLabel(7), 'Question 3 of 5');
  assert.equal(L.positionLabel(10), 'Final Showstopper');
  assert.equal(L.overlayBefore(5), 'round2_start');
  assert.equal(L.overlayBefore(10), 'final_intro');
  assert.equal(L.overlayBefore(3), null);
  assert.equal(L.overlayAfter(4), 'round1_end');
  assert.equal(L.overlayAfter(9), 'round2_end');
  assert.equal(L.overlayAfter(10), null);
});

test('hints appear at each quarter of the clock', () => {
  assert.deepEqual([40, 31, 30, 20, 10, 0].map(t => L.autoRevealCount(t, 40)), [1, 1, 2, 3, 4, 4]);
  assert.deepEqual([23, 22, 15, 7].map(t => L.autoRevealCount(t, 30)), [1, 2, 3, 4]);
});

test('the final is worth double', () => {
  assert.deepEqual(L.awardOptions(9), [5, 10]);
  assert.deepEqual(L.awardOptions(10), [10, 20]);
  assert.deepEqual([1, 2, 3, 4].map(h => L.pointsFor(h, false)), [10, 7, 4, 2]);
  assert.equal(L.pointsFor(1, true), 20);
  assert.equal(L.MAX_PACK_SCORE, 120);
});

test('guesses forgive accents, case, surnames and small typos', () => {
  assert.ok(L.isCorrectGuess('celine dion', find('Céline Dion')));
  assert.ok(L.isCorrectGuess('  GRETZKY ', find('Wayne Gretzky')));
  assert.ok(L.isCorrectGuess('Gretsky', find('Wayne Gretzky')));
  assert.ok(L.isCorrectGuess('weeknd', find('The Weeknd')));
  assert.ok(L.isCorrectGuess('hudsons bay blanket', find("Hudson's Bay Point Blanket")));
});

test('guesses reject blanks, first names and near misses that are other answers', () => {
  assert.ok(!L.isCorrectGuess('   ', find('Terry Fox')));
  assert.ok(!L.isCorrectGuess('Ryan', find('Ryan Gosling')));
  assert.ok(!L.isCorrectGuess('Canadarm', find('Canadarm2')));
  assert.ok(!L.isCorrectGuess('Canadarm2', find('Canadarm')));
  assert.ok(!L.isCorrectGuess('cat', find('Emily Carr')));
});

test('no question accepts another question\'s answer', () => {
  for (const q of all) {
    for (const other of all) {
      if (q !== other) assert.ok(!L.isCorrectGuess(other.canadian, q), `${other.canadian} accepted for ${q.canadian}`);
    }
  }
});

test('the daily question is stable and does not repeat within a cycle', () => {
  assert.equal(L.dailyQuestion(all, '2026-12-28'), L.dailyQuestion(all, '2026-12-28'));
  const cycleStart = Math.ceil(Date.UTC(2027, 0, 1) / 86400000 / all.length) * all.length;
  const names = all.map((_, i) => {
    const key = new Date((cycleStart + i) * 86400000).toISOString().slice(0, 10);
    return L.dailyQuestion(all, key).canadian;
  });
  assert.equal(new Set(names).size, all.length);
});

test('streaks count consecutive wins and survive an unplayed today', () => {
  const r = { '2026-12-26': 7, '2026-12-27': 10 };
  assert.equal(L.currentStreak(r, '2026-12-28'), 2);
  assert.equal(L.currentStreak({ ...r, '2026-12-28': 2 }, '2026-12-28'), 3);
  assert.equal(L.currentStreak({ ...r, '2026-12-28': 0 }, '2026-12-28'), 0);
  assert.equal(L.currentStreak({ '2026-12-20': 5 }, '2026-12-28'), 0);
  assert.equal(L.currentStreak({ '2026-12-31': 5, '2027-01-01': 5 }, '2027-01-01'), 2);
});
