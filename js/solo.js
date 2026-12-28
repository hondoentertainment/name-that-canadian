/* global GameLogic */
(function () {
  const L = GameLogic;
  const esc = L.escapeHtml;
  const root = document.getElementById('solo-root');
  const BEST_KEY = 'name_that_canadian_solo_best';
  const DAILY_KEY = 'name_that_canadian_daily';

  let data = null;
  let game = null;

  function read(key) {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return value && typeof value === 'object' ? value : {};
    } catch {
      return {};
    }
  }

  function write(key, value) {
    // Private windows can refuse storage; the game still works, it just forgets.
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* not saved */ }
  }

  const today = () => L.dateKey(new Date());
  const allQuestions = () => Object.keys(data.categoryMeta).flatMap(key => data[key]);

  function dailyPoints() {
    const saved = read(DAILY_KEY);
    return Object.fromEntries(Object.entries(saved).map(([key, r]) => [key, r.points]));
  }

  function showMenu() {
    game = null;
    const best = read(BEST_KEY);
    const daily = read(DAILY_KEY)[today()];
    const streak = L.currentStreak(dailyPoints(), today());
    const dailyNote = daily
      ? (daily.points ? `Solved, ${daily.points} points` : 'Played')
      : streak ? `${streak}-day streak` : 'One a day';
    root.innerHTML = `
      <h1 tabindex="-1">Play on your own</h1>
      <p class="solo-lede">You start with one hint. A wrong guess opens the next one, and fewer hints means more points: ${L.HINT_POINTS.join(', ')}.</p>
      <button type="button" class="pack-btn daily" data-daily>
        <span>🍁 Today's Canadian</span><small>${dailyNote}</small>
      </button>
      <div class="pack-list">
        ${Object.entries(data.categoryMeta).map(([key, meta]) => `
          <button type="button" class="pack-btn" data-pack="${esc(key)}">
            <span>${esc(meta.label)}</span>
            <small>${key in best ? `Best ${best[key]} of ${L.MAX_PACK_SCORE}` : `${data[key].length} questions`}</small>
          </button>`).join('')}
      </div>`;
    root.querySelector('[data-daily]').addEventListener('click', startDaily);
    root.querySelectorAll('[data-pack]').forEach(btn => {
      btn.addEventListener('click', () => startPack(btn.dataset.pack));
    });
  }

  function startPack(key) {
    const questions = L.buildQuestionOrder(data[key]).map(i => data[key][i]);
    game = { mode: 'pack', key, questions, index: 0, results: [] };
    beginQuestion();
  }

  function startDaily() {
    const key = today();
    const question = L.dailyQuestion(allQuestions(), key);
    game = { mode: 'daily', key, questions: [question], index: 0, results: [] };
    const saved = read(DAILY_KEY)[key];
    if (saved) {
      game.results = [{ question, ...saved }];
      showResults();
      return;
    }
    beginQuestion();
  }

  function beginQuestion() {
    game.hints = 1;
    game.done = false;
    game.feedback = '';
    renderQuestion();
  }

  const score = () => game.results.reduce((sum, r) => sum + r.points, 0);
  const isFinal = () => game.mode === 'pack' && game.index === game.questions.length - 1;

  function renderQuestion() {
    const q = game.questions[game.index];
    const last = game.results[game.results.length - 1];
    const worth = L.pointsFor(game.hints, isFinal());
    const hints = `<ol class="solo-hints">
      ${q.facts.map((fact, i) => (game.done || i < game.hints
        ? `<li><span class="fact-badge" aria-hidden="true">${i + 1}</span><span>${esc(fact)}</span></li>`
        : `<li class="waiting">Hint ${i + 1}, worth ${L.pointsFor(i + 1, isFinal())} points</li>`)).join('')}
    </ol>`;
    root.innerHTML = `
      <h1 tabindex="-1">${game.mode === 'daily' ? "Today's Canadian" : esc(data.categoryMeta[game.key].label)}</h1>
      <div class="solo-status">
        <span>${game.mode === 'daily' ? 'Who or what is it?' : `Question ${game.index + 1} of ${game.questions.length}${isFinal() ? ', double points' : ''}`}</span>
        <span>${game.done ? `Score ${score()}` : `Worth ${worth} points`}</span>
      </div>
      ${game.done ? '' : hints}
      <p class="solo-feedback" role="status">${esc(game.feedback)}</p>
      ${game.done ? `
        <section class="solo-answer ${last.points ? 'won' : ''}">
          <h2>${esc(q.canadian)}</h2>
          <p>${esc(q.notes)}</p>
        </section>
        <button type="button" class="btn btn-primary btn-glow" data-next>${game.index === game.questions.length - 1 ? 'See your result' : 'Next question'}</button>
        ${hints}
      ` : `
        <form class="guess-row">
          <input class="form-input" name="guess" aria-label="Your guess" placeholder="Type your guess" autocomplete="off" autocapitalize="words" spellcheck="false" maxlength="60">
          <button class="btn btn-success">Guess</button>
        </form>
        <div class="solo-secondary">
          ${game.hints < L.HINT_COUNT ? '<button type="button" class="btn btn-outline btn-sm" data-hint>Show next hint</button>' : ''}
          <button type="button" class="btn btn-outline btn-sm" data-give-up>Give up</button>
        </div>`}`;

    if (game.done) {
      const next = root.querySelector('[data-next]');
      next.addEventListener('click', nextQuestion);
      next.focus({ preventScroll: true });
      window.scrollTo(0, 0);
      return;
    }
    const input = root.querySelector('input');
    root.querySelector('form').addEventListener('submit', e => {
      e.preventDefault();
      submitGuess(input.value);
    });
    root.querySelector('[data-hint]')?.addEventListener('click', () => {
      game.hints += 1;
      game.feedback = '';
      renderQuestion();
    });
    root.querySelector('[data-give-up]').addEventListener('click', () => finish(false));
    input.focus({ preventScroll: true });
  }

  function submitGuess(guess) {
    if (!guess.trim()) return;
    if (L.isCorrectGuess(guess, game.questions[game.index])) {
      finish(true);
    } else if (game.hints < L.HINT_COUNT) {
      game.hints += 1;
      game.feedback = `Not ${guess.trim()}. Here is another hint.`;
      renderQuestion();
    } else {
      finish(false);
    }
  }

  function finish(correct) {
    const points = correct ? L.pointsFor(game.hints, isFinal()) : 0;
    game.results.push({ question: game.questions[game.index], points, hints: game.hints });
    game.done = true;
    game.feedback = correct
      ? `Correct! ${points} points with ${game.hints} hint${game.hints === 1 ? '' : 's'}.`
      : 'Not this time. The answer was:';
    if (game.mode === 'daily') {
      const saved = read(DAILY_KEY);
      saved[game.key] = { points, hints: game.hints };
      write(DAILY_KEY, saved);
    }
    renderQuestion();
  }

  function nextQuestion() {
    if (game.index === game.questions.length - 1) {
      showResults();
      return;
    }
    game.index += 1;
    beginQuestion();
    window.scrollTo(0, 0);
  }

  const mark = r => (r.points === 0 ? '⬛' : ['🟩', '🟨', '🟧', '🟥'][r.hints - 1]);

  function shareText() {
    const link = new URL(game.mode === 'daily' ? 'solo.html?daily' : 'solo.html', location.href).href;
    if (game.mode === 'daily') {
      const r = game.results[0];
      const outcome = r.points ? `solved with ${r.hints} hint${r.hints === 1 ? '' : 's'}` : 'stumped me';
      return `Name That Canadian ${game.key}\n${mark(r)} ${outcome}\n${link}`;
    }
    return `Name That Canadian: ${data.categoryMeta[game.key].label}\n${game.results.map(mark).join('')} ${score()}/${L.MAX_PACK_SCORE}\n${link}`;
  }

  async function share(button) {
    const text = shareText();
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        button.textContent = 'Copied';
      }
    } catch (err) {
      if (err.name !== 'AbortError') button.textContent = 'Could not copy';
    }
  }

  function showResults() {
    const isDaily = game.mode === 'daily';
    let headline;
    let detail;
    if (isDaily) {
      const r = game.results[0];
      const streak = L.currentStreak(dailyPoints(), game.key);
      headline = r.points ? `You got ${r.question.canadian}` : `It was ${r.question.canadian}`;
      detail = `${streak ? `Your streak is ${streak} day${streak === 1 ? '' : 's'}. ` : ''}A new puzzle arrives at midnight.`;
    } else {
      const best = read(BEST_KEY);
      const previous = best[game.key];
      const isBest = previous === undefined || score() > previous;
      if (isBest) write(BEST_KEY, { ...best, [game.key]: score() });
      const solved = game.results.filter(r => r.points).length;
      headline = `${score()} of ${L.MAX_PACK_SCORE} points`;
      detail = `You named ${solved} of ${game.results.length}. ${isBest ? 'That is your best score for this pack.' : `Your best is ${previous}.`}`;
    }
    root.innerHTML = `
      <h1 tabindex="-1">${esc(headline)}</h1>
      <p class="solo-lede">${esc(detail)}</p>
      <ul class="solo-review">
        ${game.results.map(r => `<li><span><span aria-hidden="true">${mark(r)}</span> ${esc(r.question.canadian)}</span><span>${r.points ? `${r.points} points` : 'Missed'}</span></li>`).join('')}
      </ul>
      <div class="solo-secondary">
        <button type="button" class="btn btn-primary btn-glow" data-share>Share result</button>
        ${isDaily ? '' : '<button type="button" class="btn btn-outline" data-again>Play again</button>'}
        <button type="button" class="btn btn-outline" data-menu>Choose a pack</button>
      </div>`;
    root.querySelector('[data-share]').addEventListener('click', e => share(e.currentTarget));
    root.querySelector('[data-again]')?.addEventListener('click', () => startPack(game.key));
    root.querySelector('[data-menu]').addEventListener('click', showMenu);
    root.querySelector('h1').focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  async function init() {
    try {
      const res = await fetch('data/categories.json');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      data = await res.json();
    } catch (err) {
      console.error('Failed to load questions', err);
      root.innerHTML = '<h1>Questions did not load</h1><p class="solo-lede">Check your connection, then refresh the page.</p>';
      return;
    }
    if (new URLSearchParams(location.search).has('daily')) startDaily();
    else showMenu();
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  init();
})();
