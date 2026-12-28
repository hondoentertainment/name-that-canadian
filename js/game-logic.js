/* Pure game rules, shared by the host page, the display, solo play and the Node tests. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GameLogic = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const ROUND_SIZE = 5;
  const FINAL_ROUND = 3;
  const PACK_SIZE = ROUND_SIZE * 2 + 1;
  const HINT_COUNT = 4;
  const HINT_POINTS = [10, 7, 4, 2];

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, c => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  function shuffle(items, random = Math.random) {
    const a = [...items];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /** Shuffles inside each round so the final question always stays last. */
  function buildQuestionOrder(questions, random = Math.random) {
    const inRound = test => questions.map((q, i) => (test(q.roundNum) ? i : -1)).filter(i => i >= 0);
    return [
      ...shuffle(inRound(r => r === 1), random),
      ...shuffle(inRound(r => r === 2), random),
      ...inRound(r => r !== 1 && r !== 2)
    ];
  }

  /** Label by position, not by the question's own number, so shuffled rounds still count 1 to 5. */
  function positionLabel(index) {
    return index >= ROUND_SIZE * 2
      ? 'Final Showstopper'
      : `Question ${(index % ROUND_SIZE) + 1} of ${ROUND_SIZE}`;
  }

  /** Name of the title card shown when the game arrives at a question, if any. */
  function overlayBefore(index) {
    if (index === ROUND_SIZE) return 'round2_start';
    if (index === ROUND_SIZE * 2) return 'final_intro';
    return null;
  }

  /** Name of the title card shown when the game leaves a finished question, if any. */
  function overlayAfter(index) {
    if (index === ROUND_SIZE - 1) return 'round1_end';
    if (index === ROUND_SIZE * 2 - 1) return 'round2_end';
    return null;
  }

  /** Hints that should be showing once the clock reaches timeLeft. */
  function autoRevealCount(timeLeft, timerMax) {
    if (timeLeft <= Math.floor(timerMax * 0.25)) return 4;
    if (timeLeft <= Math.floor(timerMax * 0.5)) return 3;
    if (timeLeft <= Math.floor(timerMax * 0.75)) return 2;
    return 1;
  }

  /** Point buttons the host sees: the final question is worth double. */
  function awardOptions(index) {
    return index >= ROUND_SIZE * 2 ? [10, 20] : [5, 10];
  }

  function normalize(text) {
    return String(text ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/&/g, ' and ')
      .replace(/['’.]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
      .replace(/^(the|a|an) (?=.)/, '');
  }

  function editDistance(a, b) {
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const row = [i];
      for (let j = 1; j <= b.length; j++) {
        row[j] = Math.min(
          prev[j] + 1,
          row[j - 1] + 1,
          prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
        );
      }
      prev = row;
    }
    return prev[b.length];
  }

  /** Forgives accents, case, punctuation and small typos. Names with digits must match exactly. */
  function isCorrectGuess(guess, question) {
    const g = normalize(guess);
    if (!g) return false;
    return [question.canadian, ...(question.accept || [])].some(answer => {
      const a = normalize(answer);
      if (g === a) return true;
      if (/\d/.test(a) || /\d/.test(g)) return false;
      const allowed = a.length >= 10 ? 2 : a.length >= 6 ? 1 : 0;
      return allowed > 0 && editDistance(g, a) <= allowed;
    });
  }

  function pointsFor(hintsShown, isFinal) {
    return (HINT_POINTS[hintsShown - 1] || 0) * (isFinal ? 2 : 1);
  }

  const MAX_PACK_SCORE = HINT_POINTS[0] * ROUND_SIZE * 2 + HINT_POINTS[0] * 2;

  function dateKey(date) {
    const pad = n => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  function dayNumber(key) {
    const [y, m, d] = key.split('-').map(Number);
    return Math.round(Date.UTC(y, m - 1, d) / 86400000);
  }

  /** Seeded generator (mulberry32) so everyone gets the same daily order. */
  function seededRandom(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** Same question for everyone on a date; no repeats until the whole list has been used. */
  function dailyQuestion(questions, key) {
    const day = dayNumber(key);
    const cycle = Math.floor(day / questions.length);
    const order = shuffle(questions, seededRandom(cycle));
    return order[day - cycle * questions.length];
  }

  /** results: { 'YYYY-MM-DD': pointsEarned }. Today still being unplayed does not break a streak. */
  function currentStreak(results, todayKey) {
    const won = new Set(Object.keys(results).filter(k => results[k] > 0).map(dayNumber));
    let day = dayNumber(todayKey);
    if (!(todayKey in results)) day -= 1;
    let streak = 0;
    while (won.has(day)) { streak += 1; day -= 1; }
    return streak;
  }

  /** Returns a list of problems; empty means the packs are playable. */
  function validatePacks(data) {
    const problems = [];
    const seen = new Map();
    Object.keys(data.categoryMeta || {}).forEach(key => {
      const pack = data[key];
      if (!Array.isArray(pack)) { problems.push(`${key}: no questions`); return; }
      if (pack.length !== PACK_SIZE) problems.push(`${key}: has ${pack.length} questions, needs ${PACK_SIZE}`);
      pack.forEach((q, i) => {
        const where = `${key} #${i + 1} (${q.canadian})`;
        const round = i < ROUND_SIZE ? 1 : i < ROUND_SIZE * 2 ? 2 : FINAL_ROUND;
        if (q.id !== i + 1) problems.push(`${where}: id should be ${i + 1}`);
        if (q.roundNum !== round) problems.push(`${where}: roundNum should be ${round}`);
        if (!q.canadian || !q.notes || !q.roundName) problems.push(`${where}: missing text`);
        if (q.facts?.length !== HINT_COUNT || q.facts.some(f => !f)) problems.push(`${where}: needs ${HINT_COUNT} hints`);
        const name = normalize(q.canadian);
        if (seen.has(name)) problems.push(`${where}: also in ${seen.get(name)}`);
        seen.set(name, key);
        [q.canadian, ...(q.accept || [])].forEach(answer => {
          const a = ` ${normalize(answer)} `;
          (q.facts || []).forEach((fact, n) => {
            if (` ${normalize(fact)} `.includes(a)) problems.push(`${where}: hint ${n + 1} gives away "${answer}"`);
          });
        });
      });
    });
    return problems;
  }

  return {
    ROUND_SIZE, FINAL_ROUND, PACK_SIZE, HINT_COUNT, HINT_POINTS, MAX_PACK_SCORE,
    escapeHtml, shuffle, buildQuestionOrder, positionLabel, overlayBefore, overlayAfter,
    autoRevealCount, awardOptions, normalize, isCorrectGuess, pointsFor,
    dateKey, dailyQuestion, currentStreak, validatePacks
  };
});
