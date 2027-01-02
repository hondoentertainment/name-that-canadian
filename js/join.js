/* global GameLogic, RoomLogic, Room */
(function () {
  const esc = GameLogic.escapeHtml;
  const root = document.getElementById('join-root');
  const connection = document.getElementById('join-connection');
  const scoreEl = document.getElementById('join-score');
  const KEY = 'name_that_canadian_player';

  function readSaved() {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
  }

  const player = { token: '', name: '', ...readSaved() };
  // The token lets a refreshed or reconnected phone get its score back.
  player.token ||= Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(player)); } catch { /* not remembered */ }
  }

  let guest = null;
  let view = null;
  let wakeLock = null;

  async function keepAwake() {
    try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { wakeLock = null; }
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && guest && (!wakeLock || wakeLock.released)) keepAwake();
  });

  function showForm(message = '') {
    guest?.close();
    guest = null;
    view = null;
    scoreEl.textContent = '';
    connection.textContent = '';
    const code = RoomLogic.cleanCode(new URLSearchParams(location.search).get('room'));
    root.innerHTML = `
      <h1>Join a game</h1>
      <p class="solo-lede">Enter the code on the big screen.</p>
      <form class="join-form">
        <label>Game code
          <input class="form-input join-code" name="code" value="${esc(code)}" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" required>
        </label>
        <label>Your name or team
          <input class="form-input" name="name" value="${esc(player.name)}" maxlength="${RoomLogic.MAX_NAME}" autocomplete="nickname" required>
        </label>
        <p class="solo-feedback" role="alert">${esc(message)}</p>
        <button class="btn btn-primary btn-glow">Join</button>
      </form>`;
    const form = root.querySelector('form');
    form.querySelector(code ? '[name=name]' : '[name=code]').focus();
    form.addEventListener('submit', e => {
      e.preventDefault();
      const typed = RoomLogic.cleanCode(form.code.value);
      const name = RoomLogic.cleanName(form.elements.name.value);
      if (!typed) { showError('Codes have five letters. Check the big screen.'); return; }
      if (!name) { showError('Type a name so the host knows it is you.'); return; }
      player.name = name;
      save();
      join(typed);
    });
  }

  function showError(text) {
    root.querySelector('.solo-feedback').textContent = text;
  }

  function join(code) {
    history.replaceState(null, '', `?room=${code}`);
    root.innerHTML = '<h1>Joining…</h1>';
    keepAwake();
    let fresh = true;
    guest = new Room.RoomGuest(code, {
      // `fresh` is true only when the player pressed Join, not on a later reconnect.
      hello: () => ({ type: 'join', token: player.token, name: player.name, fresh }),
      onMessage: message => {
        if (message?.type === 'full') {
          showForm('This game is full.');
        } else if (message?.type === 'view') {
          fresh = false;
          draw(message.view);
        }
      },
      onStatus: status => {
        if (status === 'missing') {
          showForm(`No game found with the code ${code}. Check the code, and that the host has phones turned on.`);
          return;
        }
        connection.textContent = status === 'lost' ? 'Connection lost. Reconnecting…' : '';
        document.body.classList.toggle('is-lost', status === 'lost');
      }
    });
  }

  const place = v => (v.players > 1 ? `, ${ordinal(v.rank)} of ${v.players}` : '');
  function ordinal(n) {
    const tail = n % 100 >= 11 && n % 100 <= 13 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th';
    return n + tail;
  }
  const points = n => `${n} point${n === 1 ? '' : 's'}`;

  const hintList = hints => `<ol class="solo-hints">${hints.map((h, i) => (
    `<li><span class="fact-badge" aria-hidden="true">${i + 1}</span><span>${esc(h)}</span></li>`
  )).reverse().join('')}</ol>`;

  function draw(next) {
    if (next.phase === 'removed') { showForm('The host removed you from this game.'); return; }
    const samePrompt = view?.phase === 'guess' && next.phase === 'guess';
    const typed = samePrompt ? root.querySelector('input')?.value : '';
    view = next;
    scoreEl.textContent = `${next.name}: ${next.score}`;
    const screens = {
      waiting: () => `<h1>You're in, ${esc(next.name)}</h1><p class="solo-lede">${esc(next.label)}. Watch the big screen; the host starts each question.</p>`,
      break: () => `<h1>${esc(next.title)}</h1><p class="solo-lede">You have ${points(next.score)}${place(next)}.</p>`,
      guess: () => `
        <h1>Who or what is it?</h1>
        <form class="guess-row">
          <input class="form-input" name="guess" aria-label="Your guess" placeholder="Worth ${next.worth} points" autocomplete="off" autocapitalize="words" spellcheck="false" maxlength="${RoomLogic.MAX_GUESS}">
          <button class="btn btn-success">Send</button>
        </form>
        <p class="solo-feedback" role="status">${next.last ? `Not ${esc(next.last)}. Try again with the new hint.` : 'One guess per hint.'}</p>
        ${hintList(next.hints)}`,
      wrong: () => `<h1>Not ${esc(next.last)}</h1><p class="solo-lede">${next.lastChance ? 'That was the last hint. Watch for the answer.' : 'You can guess again when the next hint appears.'}</p>${hintList(next.hints)}`,
      correct: () => `<div class="solo-answer won"><h1>Correct! +${next.points}</h1><p>Keep it quiet until the reveal.</p></div>`,
      reveal: () => `<div class="solo-answer ${next.correct ? 'won' : ''}"><h1>${esc(next.answer)}</h1><p>${next.correct ? `You got it for ${points(next.points)}.` : 'No points this time.'} You have ${next.score}${place(next)}.</p></div>`,
      final: () => `<h1>${next.rank === 1 ? 'You won!' : `You finished ${ordinal(next.rank)}`}</h1><p class="solo-lede">${points(next.score)}. Thanks for playing.</p>`
    };
    root.innerHTML = screens[next.phase]();
    if (next.phase !== 'guess') return;
    const input = root.querySelector('input');
    input.value = typed || '';
    input.focus({ preventScroll: true });
    root.querySelector('form').addEventListener('submit', e => {
      e.preventDefault();
      if (input.value.trim()) guest.send({ type: 'guess', text: input.value });
    });
  }

  showForm();
})();
