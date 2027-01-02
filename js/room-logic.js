/* Rules for playing from phones. Pure functions, shared by the pages and the Node tests. */
(function (root, factory) {
  const rules = typeof module === 'object' && module.exports ? require('./game-logic.js') : root.GameLogic;
  const api = factory(rules);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RoomLogic = api;
})(typeof self !== 'undefined' ? self : this, function (L) {
  // No vowels, so codes never spell words, and none of the characters people mix up.
  const CODE_LETTERS = 'BCDFGHJKLMNPQRSTVWXZ';
  const CODE_LENGTH = 5;
  const MAX_PLAYERS = 30;
  const MAX_NAME = 20;
  const MAX_GUESS = 60;

  function makeCode(random = Math.random) {
    return Array.from({ length: CODE_LENGTH }, () => (
      CODE_LETTERS[Math.floor(random() * CODE_LETTERS.length)]
    )).join('');
  }

  /** Returns a tidy code, or '' when the text cannot be one. */
  function cleanCode(text) {
    const code = String(text ?? '').toUpperCase().replace(/[^A-Z]/g, '');
    return code.length === CODE_LENGTH && [...code].every(c => CODE_LETTERS.includes(c)) ? code : '';
  }

  function cleanName(text) {
    return String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
  }

  /** Two players called Sam become "Sam" and "Sam 2". */
  function uniqueName(name, teams) {
    const taken = new Set(teams.map(t => t.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    let n = 2;
    while (taken.has(`${name} ${n}`.toLowerCase())) n += 1;
    return `${name} ${n}`;
  }

  function isOpen(state) {
    return !!state.roundStarted && !state.answerRevealed && !state.screenOverlay;
  }

  /**
   * One guess per hint. A right answer scores by how few hints were showing.
   * Returns the player's new record, or null when the guess does not count.
   */
  function judgeGuess(state, question, teamId, text) {
    const guess = String(text ?? '').trim().slice(0, MAX_GUESS);
    const before = state.guesses?.[teamId];
    if (!guess || !isOpen(state) || before?.correct || before?.hint >= state.revealedFacts) return null;
    const correct = L.isCorrectGuess(guess, question);
    const isFinal = question.roundNum === L.FINAL_ROUND;
    return {
      hint: state.revealedFacts,
      correct,
      points: correct ? L.pointsFor(state.revealedFacts, isFinal) : 0,
      last: guess
    };
  }

  /** True when every phone player has the answer, so there is nothing left to wait for. */
  function everyoneHasIt(state) {
    const phones = (state.teams || []).filter(t => t.phone && t.online);
    return phones.length > 0 && phones.every(t => state.guesses?.[t.id]?.correct);
  }

  function rankOf(teams, id) {
    const me = teams.find(t => t.id === id);
    return me ? teams.filter(t => t.score > me.score).length + 1 : 0;
  }

  /** Everything one phone needs, and nothing that would give the answer away early. */
  function playerView(state, question, teamId, label) {
    const teams = state.teams || [];
    const me = teams.find(t => t.id === teamId);
    if (!me) return { phase: 'removed' };
    const mine = state.guesses?.[teamId];
    const base = {
      name: me.name,
      score: me.score,
      rank: rankOf(teams, teamId),
      players: teams.length,
      label
    };
    if (state.screenOverlay?.type === 'podium') return { ...base, phase: 'final' };
    if (state.screenOverlay) return { ...base, phase: 'break', title: state.screenOverlay.title };
    if (!state.roundStarted) return { ...base, phase: 'waiting' };
    if (state.answerRevealed) {
      return {
        ...base,
        phase: 'reveal',
        answer: question.canadian,
        correct: !!mine?.correct,
        points: mine?.points || 0
      };
    }
    const isFinal = question.roundNum === L.FINAL_ROUND;
    return {
      ...base,
      phase: mine?.correct ? 'correct' : mine?.hint >= state.revealedFacts ? 'wrong' : 'guess',
      hints: question.facts.slice(0, state.revealedFacts),
      worth: L.pointsFor(state.revealedFacts, isFinal),
      points: mine?.points || 0,
      last: mine?.last || '',
      lastChance: state.revealedFacts >= L.HINT_COUNT
    };
  }

  return {
    CODE_LENGTH, MAX_PLAYERS, MAX_NAME, MAX_GUESS,
    makeCode, cleanCode, cleanName, uniqueName, isOpen, judgeGuess, everyoneHasIt, rankOf, playerView
  };
});
