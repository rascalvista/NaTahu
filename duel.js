'use strict';
// Two phones. Only the fox deals and scores. The owl sends idempotent moves.
(() => {
  const root = document.getElementById('duel'),
    screen = document.getElementById('screen');
  const net = document.getElementById('net'),
    back = document.getElementById('back'),
    audio = document.getElementById('audio');
  const dialog = document.getElementById('exit');
  const KEY = 'nt.duel.v1',
    BROKER = 'wss://broker.emqx.io:8084/mqtt';
  const topics = ['Všechna témata', 'Rodinný mix', ...new Set(questions.map((q) => q[0]))];
  const counts = [3, 5, 10, 15],
    letters = 'ABCD',
    validPin = /^[1-9]\d{5}$/;
  const hex = (a) => Array.from(a, (x) => x.toString(16).padStart(2, '0')).join('');
  const randomId = () => hex(crypto.getRandomValues(new Uint8Array(12)));
  const newPin = () => String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
  const idx = (v, max) => Number.isInteger(v) && v >= 0 && v < max;
  const identity = (v) => typeof v === 'string' && /^[a-f0-9]{24}$/.test(v);
  const html = (v) =>
    String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  function read(key, d, session = false) {
    try {
      return JSON.parse((session ? sessionStorage : localStorage).getItem(key)) ?? d;
    } catch {
      return d;
    }
  }
  function save(key, d, session = false) {
    try {
      (session ? sessionStorage : localStorage).setItem(key, JSON.stringify(d));
    } catch {}
  }
  let R = null,
    page = 'home',
    count = 10,
    topic = 0,
    renderKey = '',
    lastHeard = 0,
    lastSent = 0,
    joinedAt = 0;
  let link = null,
    connected = false,
    retry = 0,
    failures = 0,
    watchdog = 0,
    closing = false;
  let activity = Date.now();
  let sound = read('nt.sound', 'yes') === 'yes',
    playing = null;
  function soundBtn() {
    audio.innerHTML = icon(sound ? 'sound' : 'silent');
    audio.setAttribute('aria-label', sound ? 'Vypnout zvuk' : 'Zapnout zvuk');
  }
  function play(name) {
    if (playing) playing.pause();
    if (!name || !sound || document.hidden) return;
    try {
      playing = new Audio('audio/' + name + '.mp3');
      playing.volume = 0.62;
      playing.play().catch(() => {});
    } catch {}
  }
  soundBtn();
  audio.onclick = () => {
    sound = !sound;
    save('nt.sound', sound ? 'yes' : 'no');
    soundBtn();
    play(sound ? 'right' : null);
  };
  const button = (act, label, other = false, disabled = false) =>
    '<button type="button" class="bigBtn' +
    (other ? ' outline' : '') +
    '" data-go="' +
    act +
    '"' +
    (disabled ? ' disabled' : '') +
    '>' +
    label +
    '</button>';
  const simple = (act, label) =>
    '<button type="button" class="simple" data-go="' + act + '">' + label + '</button>';
  const foxOwl = (left = '', right = '') =>
    '<div class="duet">' + face(0, left) + '<span class="vs">VS</span>' + face(1, right) + '</div>';
  const topicLabel = (t, n) => html(topics[t]) + ' · ' + n + (n === 3 ? ' otázky' : ' otázek');
  function show(id, body, live = false) {
    page = id;
    screen.className = live ? 'playing' : '';
    screen.innerHTML = body;
    root.style.setProperty('--accent', colors[R?.me || 0]);
    back.innerHTML = icon('back') + (R ? 'Odejít' : id === 'home' ? 'Menu' : 'Zpět');
    window.scrollTo(0, 0);
  }
  function status(msg = '', kind = '') {
    if (net.textContent !== msg) net.textContent = msg;
    net.className = kind;
  }
  function home() {
    status();
    show(
      'home',
      foxOwl() +
        '<h1>Dva telefony</h1><p class="intro">Každý odpovídá na svém telefonu. Výsledek uvidíte, až odpovíte oba.</p>' +
        button('create', 'Založit hru') +
        '<label class="divider" for="pin">Mám PIN</label><form id="join"><input id="pin" inputmode="numeric" pattern="[1-9][0-9]{5}" maxlength="7" placeholder="000000" autocomplete="off" enterkeyhint="go" aria-label="Šestimístný PIN" required><button class="bigBtn outline" id="joinBtn" disabled>Připojit se</button></form>' +
        '<p class="light">Oba telefony potřebují internet.</p>'
    );
    const pin = document.getElementById('pin'),
      join = document.getElementById('join');
    pin.oninput = () => {
      pin.value = pin.value.replace(/\D/g, '').slice(0, 6);
      document.getElementById('joinBtn').disabled = !validPin.test(pin.value);
    };
    join.onsubmit = (e) => {
      e.preventDefault();
      if (validPin.test(pin.value)) enter(1, pin.value);
    };
  }
  function setup() {
    show(
      'setup',
      '<div class="who">' +
        face(0) +
        '</div><h1>Hraješ za Lišku</h1>' +
        '<fieldset class="opts"><legend>Počet otázek</legend><div class="steps">' +
        counts
          .map(
            (n) =>
              '<button type="button" data-go="n' +
              n +
              '" aria-pressed="' +
              (count === n) +
              '">' +
              n +
              '</button>'
          )
          .join('') +
        '</div></fieldset>' +
        '<div class="opts"><label for="topic">Téma</label><select id="topic">' +
        topics
          .map(
            (s, i) =>
              '<option value="' + i + '"' + (topic === i ? ' selected' : '') + '>' + html(s) + '</option>'
          )
          .join('') +
        '</select></div>' +
        '<p class="intro">Za správnou odpověď je bod. Na rychlosti nezáleží.</p>' +
        button('make', 'Ukázat QR kód a PIN')
    );
    document.getElementById('topic').onchange = (e) => (topic = Number(e.target.value));
  }
  function notice(title, body) {
    status();
    show(
      'notice',
      foxOwl() +
        '<h1 class="headline">' +
        title +
        '</h1><p class="intro">' +
        body +
        '</p>' +
        button('home', 'Zpět na výběr')
    );
  }
  function inviteURL(pin) {
    return location.href.split(/[?#]/)[0] + '#' + pin;
  }
  function qr(pin) {
    try {
      const code = qrcode(0, 'M');
      code.addData(inviteURL(pin));
      code.make();
      const n = code.getModuleCount();
      let path = '';
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) if (code.isDark(y, x)) path += 'M' + x + ' ' + y + 'h1v1h-1Z';
      return (
        '<svg class="qr" role="img" aria-label="QR kód pro druhý telefon" viewBox="-4 -4 ' +
        (n + 8) +
        ' ' +
        (n + 8) +
        '" shape-rendering="crispEdges"><path fill="#27033f" d="' +
        path +
        '"/></svg>'
      );
    } catch {
      return '';
    }
  }
  function lobby() {
    show(
      'lobby',
      '<h1 class="headline">Připoj druhý telefon</h1><p class="intro">Načti QR kód foťákem nebo zadej PIN v nabídce <b>Dva telefony</b>.</p>' +
        qr(R.pin) +
        '<div class="code"><span>PIN</span>' +
        R.pin.slice(0, 3) +
        ' ' +
        R.pin.slice(3) +
        '</div>' +
        button('share', navigator.share ? 'Sdílet odkaz' : 'Kopírovat odkaz', true) +
        '<p id="shared" class="light">' +
        topicLabel(R.data.t, R.data.n) +
        '</p>'
    );
  }
  async function share() {
    const url = inviteURL(R.pin);
    const el = document.getElementById('shared');
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Na tahu! · Dva telefony', url });
        return;
      }
      await navigator.clipboard.writeText(url);
      el.textContent = 'Odkaz je zkopírovaný.';
    } catch (e) {
      if (e.name !== 'AbortError')
        el.innerHTML =
          '<a href="' +
          html(url) +
          '" style="color:white;user-select:all;overflow-wrap:anywhere">' +
          html(url) +
          '</a>';
    }
  }
  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  function deal(t, n) {
    const seen = read('natahu1', []),
      hist = new Map((Array.isArray(seen) ? seen : []).map((s, i) => [s, i]));
    const pool = shuffle(
      questions
        .map((q, i) => i)
        .filter((i) => t === 0 || (t === 1 ? questions[i][6] === '1' : questions[i][0] === topics[t]))
    );
    const age = (i) => hist.get(questions[i][1]) ?? -1;
    pool.sort((a, b) => age(a) - age(b));
    const result = [],
      used = new Set();
    while (result.length < n) {
      let i = pool.findIndex((v) => age(v) === age(pool[0]) && !used.has(questions[v][0]));
      if (i < 0) {
        used.clear();
        i = 0;
      }
      const q = pool.splice(i, 1)[0];
      used.add(questions[q][0]);
      result.push([q, shuffle([0, 1, 2, 3])]);
    }
    return result;
  }
  function remember(q) {
    if (!q || R.seen === q[1]) return;
    R.seen = q[1];
    const history = read('natahu1', []);
    if (Array.isArray(history)) save('natahu1', history.filter((s) => s !== q[1]).concat(q[1]));
  }
  function newMatch() {
    const d = R.data;
    R.deck = deal(d.t, d.n);
    d.scores = [0, 0];
    d.match++;
    d.round = 0;
    askNext();
  }
  function askNext() {
    const d = R.data;
    d.phase = 'ask';
    d.item = R.deck[d.round];
    d.picks = [-1, -1];
    d.ready = [false, false];
  }
  // A move is scoped to one match, phase and question. Duplicate delivery cannot earn another point.
  function move(who, m) {
    const d = R.data;
    if (!R.other || d.match !== m.match || d.round !== m.round || d.phase !== m.phase) return false;
    if (m.kind === 'start' && who === 0 && d.phase === 'paired') newMatch();
    else if (m.kind === 'pick' && d.phase === 'ask' && idx(m.value, 4) && d.picks[who] === -1) {
      d.picks[who] = m.value;
      if (d.picks.every((p) => p !== -1)) {
        d.phase = 'reveal';
        d.picks.forEach((v, i) => {
          if (d.item[1][v] === 0) d.scores[i]++;
        });
      }
    } else if (m.kind === 'next' && (d.phase === 'reveal' || d.phase === 'end') && !d.ready[who]) {
      d.ready[who] = true;
      if (d.ready.every(Boolean)) {
        if (d.phase === 'end') newMatch();
        else if (d.round === d.n - 1) {
          d.phase = 'end';
          d.ready = [false, false];
        } else {
          d.round++;
          askNext();
        }
      }
    } else return false;
    d.rev++;
    return true;
  }
  function act(kind, value) {
    if (!R || !R.data || !available() || R.pending || closing) return;
    activity = Date.now();
    const { match, round, phase } = R.data;
    const action = { kind, value, match, round, phase };
    if (R.me === 0) {
      if (!move(0, action)) return;
    } else R.pending = action;
    update();
    sendState();
  }
  function snapshot() {
    const d = R.data;
    // Only the fact that the fox has answered is visible until both players have locked in.
    if (d.phase === 'ask' && d.picks[0] !== -1) return { ...d, picks: [-2, d.picks[1]] };
    return d;
  }
  function valid(d) {
    if (
      !d ||
      !idx(d.t, topics.length) ||
      !counts.includes(d.n) ||
      !idx(d.round, d.n) ||
      !Number.isSafeInteger(d.match) ||
      !Number.isSafeInteger(d.rev)
    )
      return false;
    if (!['paired', 'ask', 'reveal', 'end'].includes(d.phase)) return false;
    if (d.phase === 'paired') return true;
    const pair = (a, check) => Array.isArray(a) && a.length === 2 && a.every(check);
    const seq = d.item?.[1];
    return (
      idx(d.item?.[0], questions.length) &&
      Array.isArray(seq) &&
      seq.length === 4 &&
      seq.every((v) => idx(v, 4)) &&
      new Set(seq).size === 4 &&
      pair(d.scores, (n) => idx(n, d.n + 1)) &&
      pair(d.picks, (n) => idx(n, 4) || (d.phase === 'ask' && [-2, -1].includes(n))) &&
      pair(d.ready, (b) => typeof b === 'boolean')
    );
  }
  function transitionSound(d) {
    if (!d || !d.phase || !R.other) return;
    const key = d.match + '-' + d.round + '-' + d.phase;
    if (R.noise === key) return;
    R.noise = key;
    if (d.phase === 'ask' && d.round === 0) play('go');
    else if (d.phase === 'reveal') play(d.item[1][d.picks[R.me]] === 0 ? 'right' : 'wrong');
    else if (d.phase === 'end') play('final');
  }
  function showQuestion(d, active) {
    const me = R.me,
      them = 1 - me,
      shown = d.phase === 'reveal',
      q = questions[d.item[0]],
      order = d.item[1];
    remember(q);
    const mine = R.pending?.kind === 'pick' ? R.pending.value : d.picks[me],
      correct = order.indexOf(0);
    const picked = mine >= 0,
      win = mine === correct;
    const badge = (i) =>
      '<div class="score ' +
      (me === i ? 'own' : 'other') +
      '" style="--animal:' +
      colors[i] +
      '">' +
      face(i, shown ? (d.picks[i] === correct ? 'yay' : 'oops') : '') +
      '<span class="points">' +
      d.scores[i] +
      '</span></div>';
    const grid = order
      .map((answer, j) => {
        const mood = shown
          ? j === correct
            ? 'yes'
            : j === mine
              ? 'no'
              : 'faded'
          : mine === j
            ? 'selected'
            : '';
        const mark = mood === 'yes' ? icon('tick') : mood === 'no' ? icon('cross') : '';
        return (
          '<button class="answer ' +
          mood +
          '" data-go="pick' +
          j +
          '" ' +
          (picked || !active || shown ? 'disabled' : '') +
          '><b>' +
          letters[j] +
          '</b><span>' +
          html(q[2 + answer]) +
          '</span>' +
          mark +
          '</button>'
        );
      })
      .join('');
    let foot;
    if (shown) {
      const ready = d.ready[me] || R.pending;
      const result =
        '<div class="result"><strong>' +
        (win ? 'Správně! +1' : 'Vedle!') +
        '</strong> &nbsp; Ty ' +
        letters[mine] +
        ' · ' +
        guides[them] +
        ' ' +
        letters[d.picks[them]] +
        '</div>';
      foot =
        result +
        (ready
          ? '<p class="wait">' + (R.pending ? 'Potvrzuji…' : 'Čekám na druhého hráče…') + '</p>'
          : button('next', d.round + 1 === d.n ? 'Výsledky' : 'Další otázka', false, !active));
    } else {
      const note = R.pending
        ? 'Odesílám odpověď…'
        : picked
          ? 'Odpověď uložena. Čekám na soupeře…'
          : d.picks[them] !== -1
            ? 'Soupeř už odpověděl. Teď ty!'
            : 'Vyber jednu odpověď.';
      foot =
        '<p class="' + (picked ? 'wait' : 'light') + '">' + (active ? note : 'Čekám na spojení…') + '</p>';
    }
    show(
      'play',
      '<div class="board">' +
        badge(0) +
        '<span class="counter">' +
        (d.round + 1) +
        ' / ' +
        d.n +
        '</span>' +
        badge(1) +
        '</div>' +
        '<div class="playPrompt"><div class="eyebrow">' +
        guides[me] +
        ' · ' +
        html(q[0]) +
        '</div><h2 class="' +
        (q[1].length > 68 ? 'long' : '') +
        '">' +
        html(q[1]) +
        '</h2></div>' +
        '<div class="grid">' +
        grid +
        '</div><div class="feedback" aria-live="polite">' +
        foot +
        '</div>',
      true
    );
  }
  function end(d, active) {
    const me = R.me,
      delta = d.scores[me] - d.scores[1 - me];
    show(
      'end',
      foxOwl(d.scores[0] >= d.scores[1] ? 'yay' : '', d.scores[0] <= d.scores[1] ? 'yay' : '') +
        '<h1>' +
        (delta === 0 ? 'Remíza!' : delta > 0 ? 'Vyhráváš!' : 'Vyhrává ' + guides[1 - me] + '!') +
        '</h1>' +
        '<div class="total"><b>' +
        d.scores[0] +
        '</b> : <b>' +
        d.scores[1] +
        '</b></div>' +
        '<p>Hraješ za ' +
        (me ? 'Sovu' : 'Lišku') +
        '. Správně máš ' +
        d.scores[me] +
        ' z ' +
        d.n +
        '.</p>' +
        (R.pending || d.ready[me]
          ? '<p class="wait">Čekám na odvetu…</p>'
          : button('next', d.ready[1 - me] ? 'Přijmout odvetu' : 'Hrát znovu', false, !active)) +
        simple('leave', 'Ukončit souboj')
    );
  }
  function available() {
    return connected && !!R?.other && Date.now() - lastHeard < 19000;
  }
  function update() {
    if (!R || closing) return;
    const d = R.data,
      active = available();
    const expired = connected && !R.other && R.me === 1 && Date.now() - joinedAt > 18000;
    const key = [connected, !!R.other, active, expired, d?.rev, !!R.pending, !!failures].join('.');
    if (renderKey !== key) {
      renderKey = key;
      if (!R.other) {
        if (connected && !R.me) lobby();
        else if (expired)
          show(
            'missing',
            '<div class="who">' +
              face(1) +
              '</div><h1 class="headline">Hra se nehlásí</h1><p class="intro">Zkontroluj PIN a nech první telefon na obrazovce s QR kódem.</p>' +
              button('change', 'Zadat PIN znovu') +
              simple('retry', 'Zkusit znovu')
          );
        else
          show(
            'connecting',
            '<div class="who">' +
              face(R.me) +
              '</div><h1 class="headline">' +
              (failures ? 'Obnovuji spojení…' : R.me ? 'Připojuji se…' : 'Zakládám hru…') +
              '</h1>' +
              (R.me ? '<div class="code"><span>PIN</span>' + R.pin + '</div>' : '') +
              (failures
                ? '<p class="intro">Zkontroluj internet nebo přepni mezi Wi-Fi a mobilními daty.</p>' +
                  button('retry', 'Zkusit znovu')
                : '') +
              simple('change', 'Zpět na výběr')
          );
      } else if (d.phase === 'paired') {
        show(
          'paired',
          foxOwl('yay', 'yay') +
            '<h1 class="headline">Jste ve hře!</h1>' +
            '<div class="eyebrow">' +
            guides[R.me] +
            ' · To jsi ty</div><p>' +
            topicLabel(d.t, d.n) +
            '</p>' +
            '<p class="intro">Vyber správnou odpověď. Za každou získáš jeden bod.</p>' +
            (R.me
              ? '<p class="wait">Čekám, až Liška spustí hru…</p>'
              : button('start', 'Spustit hru', false, !active))
        );
      } else if (d.phase === 'end') end(d, active);
      else showQuestion(d, active);
      transitionSound(d);
    }
    if (!connected)
      status(failures ? 'Spojení vypadlo. Zkouším to znovu…' : 'Připojuji k internetu…', 'warn');
    else if (!R.other) status(R.me ? 'Hledám první telefon…' : 'Čekám na druhý telefon…', 'on');
    else if (!active) status('Čekám na druhý telefon. Otevři na něm hru.', 'warn');
    else status('Připojeno · Hraješ za ' + (R.me ? 'Sovu' : 'Lišku'), 'on');
  }
  function persist() {
    if (R) {
      R.savedAt = Date.now();
      save(KEY, R, true);
    }
  }
  // The relay is public. Do not send PINs, names, private questions or plaintext moves.
  // Separate the room address and the message key. AES-GCM uses a fresh IV per message.
  async function keys(pin) {
    const enc = new TextEncoder();
    const raw = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
    const bytes = new Uint8Array(
      await crypto.subtle.deriveBits(
        { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('NaTahu / two phones / v1'), iterations: 210000 },
        raw,
        384
      )
    );
    const key = await crypto.subtle.importKey('raw', bytes.slice(16), 'AES-GCM', false, [
      'encrypt',
      'decrypt',
    ]);
    return { path: 'ntcz/duel1/' + hex(bytes.slice(0, 16)) + '/', key };
  }
  let address = null;
  async function send(packet) {
    const l = link,
      a = address,
      r = R;
    if (!r || !connected || !l || !a) return;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const body = new TextEncoder().encode(JSON.stringify({ from: r.id, to: r.other, ...packet }));
    try {
      const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, a.key, body);
      if (l !== link || !connected || r !== R) return;
      const bytes = new Uint8Array(12 + cipher.byteLength);
      bytes.set(iv);
      bytes.set(new Uint8Array(cipher), 12);
      l.send(a.path + (1 - r.me), bytes, 0, false);
    } catch {
      if (l === link && !closing) lost(l);
    }
  }
  function sendState() {
    if (!connected || !R || closing) return;
    lastSent = Date.now();
    if (R.me === 0) {
      if (R.other) send({ kind: 'state', data: snapshot() });
    } else send({ kind: 'hello', action: R.pending, ack: R.data?.rev ?? -1 });
    persist();
  }
  async function receive(msg, l) {
    if (l !== link || !R || !address || closing || msg.retained) return;
    let m;
    try {
      const bytes = new Uint8Array(msg.payloadBytes);
      if (bytes.length < 30 || bytes.length > 4096) return;
      const plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: bytes.slice(0, 12) },
        address.key,
        bytes.slice(12)
      );
      m = JSON.parse(new TextDecoder().decode(plain));
    } catch {
      return;
    }
    if (
      !R ||
      l !== link ||
      !connected ||
      closing ||
      !identity(m?.from) ||
      m.from === R.id ||
      (m.to !== R.id && m.to !== null)
    )
      return;
    if (R.other && m.from !== R.other) {
      if (R.me === 0 && m.kind === 'hello') send({ kind: 'full', to: m.from });
      return;
    }
    if (m.kind === 'bye' && m.from === R.other && m.to === R.id) {
      const keep = R.data?.phase === 'end' ? R.data.scores.join(' : ') : null;
      clearRoom();
      return notice(
        'Souboj skončil',
        keep ? 'Konečné skóre je ' + keep + '.' : 'Druhý hráč odešel. Můžeš založit novou hru.'
      );
    }
    if (!R.me && m.kind === 'hello') {
      lastHeard = Date.now();
      if (!R.other) {
        activity = Date.now();
        R.other = m.from;
        R.data.rev++;
      }
      if (m.action && m.to === R.id && move(1, m.action)) activity = Date.now();
      sendState();
      update();
      return;
    }
    if (R.me && m.to === R.id) {
      if (m.kind === 'full' && !R.other) {
        clearRoom();
        return notice('Hra je obsazená', 'V této hře už jsou dva hráči. Připoj se k jiné hře.');
      }
      if (m.kind !== 'state' || !valid(m.data)) return;
      if (R.data && m.data.rev < R.data.rev) return;
      if (!R.data || m.data.rev !== R.data.rev) activity = Date.now();
      R.other = m.from;
      lastHeard = Date.now();
      const d = (R.data = m.data),
        p = R.pending;
      if (
        p &&
        (p.round !== d.round ||
          p.match !== d.match ||
          p.phase !== d.phase ||
          (p.kind === 'pick' && d.picks[1] !== -1) ||
          (p.kind === 'next' && d.ready[1]))
      )
        R.pending = null;
      update();
      persist();
    }
  }
  function closeLink() {
    clearTimeout(retry);
    clearTimeout(watchdog);
    const old = link;
    link = null;
    connected = false;
    try {
      if (old?.isConnected()) old.disconnect();
    } catch {}
  }
  function lost(l) {
    if (l !== link || !R || closing) return;
    closeLink();
    failures++;
    update();
    retry = setTimeout(connect, Math.min(10000, 1200 * failures));
  }
  function connect() {
    if (!R || !address || closing) return;
    closeLink();
    const client = new Paho.Client(BROKER, 'nt' + randomId().slice(0, 20));
    link = client;
    client.onMessageArrived = (m) => receive(m, client);
    client.onConnectionLost = () => lost(client);
    const fail = () => lost(client);
    watchdog = setTimeout(fail, 23000);
    try {
      client.connect({
        timeout: 15,
        keepAliveInterval: 15,
        cleanSession: true,
        useSSL: true,
        mqttVersion: 4,
        reconnect: false,
        onFailure: fail,
        onSuccess: () => {
          if (link !== client) {
            client.disconnect();
            return;
          }
          client.subscribe(address.path + R.me, {
            qos: 0,
            timeout: 7,
            onFailure: fail,
            onSuccess: () => {
              if (link !== client) return;
              clearTimeout(watchdog);
              failures = 0;
              connected = true;
              joinedAt = Date.now();
              sendState();
              update();
            },
          });
        },
      });
    } catch {
      fail();
    }
  }
  async function begin(record) {
    if (!window.Paho || !window.crypto?.subtle) {
      clearRoom();
      return notice(
        'Připojení není dostupné',
        'Otevři hru v běžném prohlížeči přes zabezpečenou adresu HTTPS.'
      );
    }
    R = record;
    activity = Date.now();
    persist();
    update();
    try {
      const a = await keys(R.pin);
      if (R !== record) return;
      address = a;
      connect();
    } catch {
      if (R === record) {
        clearRoom();
        notice('Spojení se nezdařilo', 'Obnov stránku a zkus to prosím znovu.');
      }
    }
  }
  function enter(me, pin) {
    if (R || !validPin.test(pin)) return;
    const data = me === 0 ? { phase: 'paired', t: topic, n: count, rev: 0, match: 0, round: 0 } : null;
    begin({ me, pin, id: randomId(), other: null, pending: null, data });
  }
  function clearRoom() {
    closeLink();
    address = null;
    R = null;
    failures = 0;
    renderKey = '';
    lastHeard = 0;
    lastSent = 0;
    closing = false;
    play(null);
    save(KEY, null, true);
    status();
    if (dialog.open) dialog.close();
  }
  async function leave() {
    if (closing) return;
    closing = true;
    if (R?.other && connected) await send({ kind: 'bye' });
    clearRoom();
    home();
  }
  function goBack() {
    if (!R) {
      if (page === 'home') location.href = './';
      else home();
      return;
    }
    if (!R.other || page === 'end') return leave();
    if (dialog.showModal) {
      dialog.returnValue = '';
      dialog.showModal();
    } else if (confirm('Opustit hru pro oba hráče?')) leave();
  }
  dialog.onclose = () => {
    if (dialog.returnValue === 'yes' && R) leave();
  };
  back.onclick = (e) => {
    e.preventDefault();
    goBack();
  };
  screen.onclick = (e) => {
    const btn = e.target.closest('button[data-go]');
    if (!btn || btn.disabled || closing) return;
    const k = btn.dataset.go;
    if (k === 'home') home();
    if (k === 'create') setup();
    if (/^n\d+$/.test(k)) {
      count = Number(k.slice(1));
      screen
        .querySelectorAll('.steps button')
        .forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    }
    if (k === 'make') enter(0, newPin());
    if (k === 'share') share();
    if (k === 'retry') {
      failures = 0;
      joinedAt = Date.now();
      connect();
      update();
    }
    if (k === 'change') {
      clearRoom();
      home();
      document.getElementById('pin')?.focus();
    }
    if (k === 'start' || k === 'next') act(k);
    if (/^pick[0-3]$/.test(k)) act('pick', Number(k[4]));
    if (k === 'leave') leave();
  };
  window.addEventListener('keydown', (e) => {
    if (dialog.open || e.repeat || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    if (e.key === 'Escape') {
      e.preventDefault();
      goBack();
    }
    if (page === 'play' && /^[1-4]$/.test(e.key))
      screen.querySelector('[data-go="pick' + (+e.key - 1) + '"]')?.click();
  });
  // Guest heartbeats request the current state. The same move can be retried after a network change.
  setInterval(() => {
    if (!R || closing) return;
    const now = Date.now();
    if (now - activity > (R.other ? 45 : 10) * 60000) {
      clearRoom();
      return notice('Hra vypršela', 'Po delší nečinnosti jsme místnost zavřeli. Založ novou hru.');
    }
    if (connected && R.me === 1 && now - lastSent > (R.pending ? 1500 : R.other ? 5200 : 2100)) sendState();
    if (connected && R.other && now - Math.max(lastHeard, joinedAt) > 34000) connect();
    update();
  }, 650);
  function wake() {
    if (!R || closing || !address) return;
    if (!connected || Date.now() - Math.max(joinedAt, lastHeard) > 18000 || !link?.isConnected()) connect();
    else sendState();
    update();
  }
  window.addEventListener('online', wake);
  window.addEventListener('offline', () => {
    if (R && link) lost(link);
  });
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) wake();
  });
  window.addEventListener('pagehide', () => {
    persist();
    closeLink();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      persist();
      play(null);
    } else wake();
  });
  const pin = location.hash.slice(1);
  if (pin) history.replaceState(null, '', location.pathname + location.search);
  const prev = read(KEY, null, true);
  if (
    prev &&
    validPin.test(prev.pin) &&
    Date.now() - prev.savedAt < 7200000 &&
    (!validPin.test(pin) || pin === prev.pin)
  )
    begin(prev);
  else if (validPin.test(pin)) enter(1, pin);
  else home();
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol))
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});
})();
