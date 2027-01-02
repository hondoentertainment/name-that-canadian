const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../js/room-logic.js');
const data = require('../data/categories.json');

const question = data.celebrities[0];
const final = data.celebrities[10];
const playing = extra => ({
  roundStarted: true,
  answerRevealed: false,
  screenOverlay: null,
  revealedFacts: 1,
  teams: [
    { id: 'a', name: 'Ann', score: 0, phone: true, online: true },
    { id: 'b', name: 'Bo', score: 7, phone: true, online: true },
    { id: 'c', name: 'Table 3', score: 0 }
  ],
  guesses: {},
  ...extra
});

test('codes survive being typed by hand', () => {
  const code = R.makeCode();
  assert.equal(R.cleanCode(code), code);
  assert.equal(R.cleanCode(` ${code.slice(0, 2).toLowerCase()} ${code.slice(2).toLowerCase()} `), code);
  assert.equal(R.cleanCode('ABCDE'), '');
  assert.equal(R.cleanCode('BCDF'), '');
  assert.equal(R.cleanCode(null), '');
});

test('names are trimmed and never repeat', () => {
  assert.equal(R.cleanName('  Sam   Smith '), 'Sam Smith');
  assert.equal(R.cleanName('x'.repeat(50)).length, R.MAX_NAME);
  assert.equal(R.uniqueName('sam', [{ name: 'Sam' }, { name: 'Sam 2' }]), 'sam 3');
});

test('a right answer scores by the hints showing, double on the final', () => {
  assert.equal(R.judgeGuess(playing(), question, 'a', question.canadian).points, 10);
  assert.equal(R.judgeGuess(playing({ revealedFacts: 3 }), question, 'a', question.canadian).points, 4);
  assert.equal(R.judgeGuess(playing(), final, 'a', final.canadian).points, 20);
});

test('one guess per hint, and none outside a live question', () => {
  const missed = playing({ guesses: { a: { hint: 1, correct: false, points: 0, last: 'x' } } });
  assert.equal(R.judgeGuess(missed, question, 'a', question.canadian), null);
  assert.equal(R.judgeGuess({ ...missed, revealedFacts: 2 }, question, 'a', question.canadian).points, 7);
  const solved = playing({ revealedFacts: 2, guesses: { a: { hint: 1, correct: true, points: 10 } } });
  assert.equal(R.judgeGuess(solved, question, 'a', question.canadian), null);
  assert.equal(R.judgeGuess(playing({ answerRevealed: true }), question, 'a', question.canadian), null);
  assert.equal(R.judgeGuess(playing({ roundStarted: false }), question, 'a', question.canadian), null);
  assert.equal(R.judgeGuess(playing(), question, 'a', '   '), null);
});

test('a question ends early only when every connected phone has it', () => {
  const right = { correct: true };
  assert.ok(!R.everyoneHasIt(playing({ guesses: { a: right } })));
  assert.ok(R.everyoneHasIt(playing({ guesses: { a: right, b: right } })));
  const away = playing({ guesses: { a: right } });
  away.teams[1].online = false;
  assert.ok(R.everyoneHasIt(away));
  assert.ok(!R.everyoneHasIt(playing({ teams: [] })));
});

test('phones never receive the answer or unopened hints early', () => {
  for (const state of [playing(), playing({ roundStarted: false }), playing({ guesses: { a: { hint: 1, correct: false, last: 'x' } } })]) {
    const sent = JSON.stringify(R.playerView(state, question, 'a', 'Round 1'));
    assert.ok(!sent.includes(question.canadian));
    assert.ok(!sent.includes(question.facts[1]));
    assert.ok(!sent.includes(question.notes));
  }
});

test('each phone sees the right screen', () => {
  const phase = (extra, id = 'a') => R.playerView(playing(extra), question, id, 'L').phase;
  assert.equal(phase({}), 'guess');
  assert.equal(phase({ guesses: { a: { hint: 1, correct: false } } }), 'wrong');
  assert.equal(phase({ revealedFacts: 2, guesses: { a: { hint: 1, correct: false } } }), 'guess');
  assert.equal(phase({ guesses: { a: { hint: 1, correct: true } } }), 'correct');
  assert.equal(phase({ answerRevealed: true }), 'reveal');
  assert.equal(phase({ roundStarted: false }), 'waiting');
  assert.equal(phase({ screenOverlay: { type: 'round1_end', title: 'T' } }), 'break');
  assert.equal(phase({ screenOverlay: { type: 'podium' } }), 'final');
  assert.equal(phase({}, 'gone'), 'removed');
  assert.equal(R.playerView(playing(), question, 'a', 'L').rank, 2);
});
