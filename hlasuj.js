'use strict';
// Phone in a room run by the TV. It sends choices and shows what the TV reports back.
(() => {
  const tr = Mundo.t;
  const root = document.getElementById('duel'),
    screen = document.getElementById('screen'),
    net = document.getElementById('net'),
    back = document.getElementById('back'),
    score = document.getElementById('score'),
    dialog = document.getElementById('exit');
  const KEY = 'nt.hlas' + Mundo.key,
    byId = (id) => document.getElementById(id);
  const html = (v) =>
    String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  function read(k, d, store) {
    try {
      const v = JSON.parse((store || localStorage).getItem(k));
      return v === null ? d : v;
    } catch (e) {
      return d;
    }
  }
  function save(k, v, store) {
    try {
      (store || localStorage).setItem(k, JSON.stringify(v));
    } catch (e) {}
  }

  let R = null, // identity in one room: { pin, id, jwk, seq, joined, vote }
    data = null, // latest state from the TV
    link = null,
    secret = null,
    pub = '',
    lastHeard = 0,
    lastSent = 0,
    pending = null,
    tv = '',
    picture = null,
    chosen = -1,
    nick = '',
    error = '',
    page = '',
    paintKey = '',
    deadline = 0,
    begun = 0,
    sending = null; // transfer of custom questions
  const me = () => (data ? data.players.find((p) => p.id === R.id) : null);
  const label = (p) => p.nick || animals[p.animal];
  const available = () => !!link && link.connected() && !!data && Date.now() - lastHeard < 14000;
  const captain = () => !!data && data.cap === R.id;
  const where = () => data.match + '/' + data.round + '/' + data.phase;

  function persist() {
    if (!R) return;
    R.savedAt = Date.now();
    save(KEY, R);
    save(KEY + '.foto', picture, sessionStorage);
    if (!R.joined) save(KEY + '.draft', { id: R.id, chosen, nick }, sessionStorage);
  }
  function show(id, body, live) {
    page = id;
    screen.className = live ? 'playing' : '';
    screen.innerHTML = body;
    const p = me();
    root.style.setProperty('--accent', palette[p ? p.animal : Math.max(chosen, 0)]);
    back.innerHTML = icon('back') + (R ? tr('Odejít') : 'Menu');
    window.scrollTo(0, 0);
  }
  const button = (act, text, other, off) =>
    '<button type="button" class="bigBtn' + (other ? ' outline' : '') + '" data-go="' + act + '"' + (off ? ' disabled' : '') + '>' + text + '</button>';
  const simple = (act, text) => '<button type="button" class="simple" data-go="' + act + '">' + text + '</button>';
  function status(msg, kind) {
    if (net.textContent !== msg) net.textContent = msg;
    net.className = kind || '';
  }
  const points = (n) => n + ' ' + (n === 1 ? tr('bod') : n >= 2 && n <= 4 ? tr('body') : tr('bodů'));

  /* ---------- Room ---------- */
  function home(note) {
    status('');
    score.textContent = '';
    show(
      'home',
      '<div class="duet">' + face(0) + face(1) + ('</div><h1>' + tr('Hlasování') + '</h1><p class="intro">') +
        (note || tr('Na televizi otevřete TV + telefony a opište PIN.')) +
        ('</p><form id="join"><input id="pin" inputmode="numeric" pattern="[0-9]{6}" maxlength="7" placeholder="000000" autocomplete="off" enterkeyhint="go" aria-label="' + tr('Šestimístný PIN') + '" required><button class="bigBtn" id="joinBtn" disabled>' + tr('Připojit se') + '</button></form>')
    );
    const pin = byId('pin');
    pin.oninput = () => {
      pin.value = pin.value.replace(/\D/g, '').slice(0, 6);
      byId('joinBtn').disabled = !/^[1-9]\d{5}$/.test(pin.value);
    };
    byId('join').onsubmit = (e) => {
      e.preventDefault();
      enter(pin.value);
    };
  }
  async function enter(pin) {
    if (!Spojeni.tvPin(pin)) {
      location.href = './parta.html' + Mundo.suffix + '#' + pin;
      return;
    }
    if (!Spojeni.ready()) return home(tr('Tenhle prohlížeč neumí šifrované spojení. Otevři hru v Safari nebo v Chromu.'));
    leaveLink();
    const old = read(KEY, null);
    const same = old && old.pin === pin && Party.validId(old.id) && Date.now() - old.savedAt < 3 * 3600000;
    R = same ? old : { pin, id: Spojeni.randomId(), jwk: null, joined: false, vote: null };
    const draft = read(KEY + '.draft', null, sessionStorage);
    chosen = same && draft && draft.id === R.id ? draft.chosen : -1;
    nick = same && draft && draft.id === R.id ? draft.nick : '';
    picture = same ? read(KEY + '.foto', null, sessionStorage) : null;
    // Sequence numbers must keep growing even after a reload.
    R.seq = Math.max(Date.now(), R.seq || 0);
    data = pending = null;
    begun = Date.now();
    lastHeard = 0;
    paintKey = '';
    paint();
    const mine = R;
    try {
      const device = await Spojeni.device(R.jwk);
      if (R !== mine) return;
      R.jwk = device.jwk;
      pub = device.pub;
      secret = device.secret;
    } catch (e) {
      R = null;
      return home(tr('Spojení se nepovedlo připravit. Obnov stránku.'));
    }
    persist();
    link = Spojeni.open(pin, R.id, '1', receive, () => {
      if (link && link.connected()) hello();
      paint();
    });
    Nespi.hold(true);
  }
  function leaveLink() {
    if (link) {
      const old = link;
      setTimeout(old.close, 300);
    }
    link = null;
  }
  function quit(title, body) {
    leaveLink();
    Selfie.cancel();
    Nespi.hold(false);
    R = data = pending = picture = sending = null;
    chosen = -1;
    error = '';
    save(KEY, null);
    save(KEY + '.foto', null, sessionStorage);
    save(KEY + '.draft', null, sessionStorage);
    if (dialog.open) dialog.close();
    if (!title) return home();
    status('');
    score.textContent = '';
    show('notice', '<div class="duet">' + face(0, 'oops') + '</div><h1 class="headline">' + title + '</h1><p class="intro">' + body + '</p>' + button('home', tr('Zadat PIN')));
  }
  function hello() {
    if (!R || !link || !link.connected()) return;
    lastSent = Date.now();
    link.send({ kind: 'hi', rev: me() ? data.rev : -1, act: pending }, '0');
  }
  function act(kind, value) {
    if (!available() || (data.paused && data.phase !== 'lobby')) return;
    pending = { kind, value, at: where(), epoch: data.epoch || 0, seq: ++R.seq };
    if (kind === 'vote') R.vote = { at: data.match + '/' + data.round, value };
    persist();
    hello();
    paint();
  }
  function seat(kind) {
    if (!available() || pending) return;
    error = '';
    R.joined = false;
    pending = { kind, seq: ++R.seq, animal: chosen, nick: Party.nickname(nick), key: pub, pic: !!picture };
    persist();
    hello();
    paint();
  }
  function receive(m) {
    if (!R) return;
    if (tv && m.from !== tv && data) return;
    if (m.kind === 'bye' && data) return quit(tr('Hra skončila'), tr('Televize místnost zavřela.'));
    if (m.kind === 'no' && m.to === R.id) {
      if (m.why === 'removed') return quit(tr('Už nejsi ve hře'), tr('Kapitán tě odebral. Můžeš se připojit znovu.'));
      pending = null;
      error =
        m.why === 'full' ? tr('Je plno, hraje už deset lidí.') : m.why === 'taken' ? tr('Tohle zvířátko už někdo má. Vyber jiné.') : tr('Nepovedlo se to. Zkus to znovu.');
      return paint();
    }
    if (m.kind === 'want' && m.to === R.id) return sendPicture();
    if (m.kind === 'bankok' && sending && m.id === sending.id) {
      sending.ok[m.i] = true;
      return sendBank();
    }
    if (m.kind !== 'state' || !m.data || m.data.v !== 1 || !Array.isArray(m.data.players)) return;
    if (Mundo.redirect(m.data.mundo, R.pin)) return;
    lastHeard = Date.now();
    if (data && m.data.rev < data.rev) return;
    tv = m.from;
    deadline = Odpocet.deadline(data, m.data, deadline, performance.now());
    data = m.data;
    const p = me();
    if (p) {
      if (!R.joined) save(KEY + '.draft', null, sessionStorage);
      R.joined = true;
      // Show only a confirmed selection when a pause interrupts a change of vote.
      if (R.vote && R.vote.at === data.match + '/' + data.round && data.phase === 'ask') {
        if (p.accepted === R.seq && p.voted) R.confirmed = R.vote;
        if (p.seq >= R.seq || data.paused) R.vote = p.voted ? R.confirmed : null;
      }
      if (pending && pending.kind === 'vote' && data.paused) pending = null;
      if (pending && (pending.kind === 'join' || pending.kind === 'claim' || p.seq >= pending.seq)) pending = null;
    } else if (R.joined) return quit(tr('Už nejsi ve hře'), tr('Tvoje místo je volné. Můžeš se připojit znovu.'));
    persist();
    paint();
  }
  async function sendPicture() {
    if (!picture || !data) return;
    try {
      const sealed = await Spojeni.seal(secret, data.pub, Spojeni.raw(picture.split(',')[1]));
      if (link) link.send(Object.assign({ kind: 'tile' }, sealed), '0');
    } catch (e) {}
  }
  function sendBank() {
    if (!sending || !link) return;
    const i = sending.parts.findIndex((_, k) => !sending.ok[k]);
    if (i < 0) {
      sending = null;
      paintKey = '';
      return paint();
    }
    sending.at = Date.now();
    link.send({ kind: 'bank', id: sending.id, i, of: sending.parts.length, rows: sending.parts[i] }, '0');
    const el = byId('bankLine');
    if (el) el.textContent = ('Posílám ' + tr('otázky') + '… ') + Math.round((100 * i) / sending.parts.length) + ' %';
  }
  const ownRows = () => {
    if (Mundo.on) return [];
    const rows = read('nt.custom', []);
    return Array.isArray(rows) ? rows.filter((r) => Array.isArray(r) && r.length === 10).slice(0, 1500) : [];
  };

  /* ---------- Screens ---------- */
  function paint() {
    if (!R) return;
    const p = me(),
      ok = available();
    const key = [data && data.rev, data && data.paused, data && !!data.grace, ok, pending && pending.seq, error, link && link.failures > 0, !!data, late()].join('|');
    // An open drop-down would close with every redraw.
    const typing = page === 'lobby' && data && data.phase === 'lobby' && document.activeElement && document.activeElement.tagName === 'SELECT';
    if (key !== paintKey && !typing) {
      paintKey = key;
      if (!data) waiting();
      else if (!p) choose();
      else if (data.phase === 'lobby') lobby(p);
      else if (data.phase === 'ask') vote(p);
      else if (data.phase === 'lock') locked(p);
      else if (data.phase === 'reveal') reveal(p);
      else finale(p);
      score.textContent = p && data.phase !== 'lobby' ? points(p.points) : '';
    }
    if (!link || !link.connected()) status(link && link.failures ? tr('Bez spojení. Zkouším to znovu…') : tr('Připojuji…'), 'warn');
    else if (!data) status(tr('Hledám televizi…'), 'on');
    else if (!ok) status(tr('Televize se neozývá. Čekám na ni…'), 'warn');
    else if (data.paused && data.phase !== 'lobby') status(tr('Pauza'), 'warn');
    else status(p ? label(p) + (captain() ? (' · ' + tr('Kapitán')) : '') : tr('Připojeno'), 'on');
  }
  const late = () => !data && Date.now() - begun > 20000;
  function waiting() {
    if (late())
      return show(
        'missing',
        '<div class="duet">' + face(1, 'oops') + ('</div><h1 class="headline">' + tr('Televize se nehlásí') + '</h1><p>' + tr('Zkontroluj PIN a jestli je na televizi pořád otevřená čekárna.') + '</p>') + button('home', tr('Zadat PIN znovu')) + simple('retry', tr('Zkusit znovu'))
      );
    show('connecting', '<div class="who">' + portrait(1) + ('</div><h1 class="headline">' + tr('Hledám televizi…') + '</h1>'));
  }
  const busy = (i) => data.players.some((p) => p.animal === i);
  function choose() {
    if (chosen < 0 || (busy(chosen) && !pending)) chosen = animals.findIndex((_, i) => !busy(i));
    const gone = data.players.filter((p) => p.away);
    if (page !== 'choose') {
      show(
        'choose',
        ('<div class="return" id="gone"></div><h1 class="headline">' + tr('Za koho hraješ?') + '</h1><div class="animalGrid" id="animals"></div>') +
          ('<div class="identity"><div id="mine"></div><div><label for="nick" class="eyebrow">' + tr('Přezdívka · nepovinná') + '</label>') +
          '<input type="text" id="nick" autocomplete="off" maxlength="14" spellcheck="false" value="' +
          html(nick) +
          '" enterkeyhint="done"></div></div>' +
          ('<div class="photoActions"><button data-go="camera"><svg viewBox="0 0 24 24" class="icon"><path d="M3 7h4l2-3h6l2 3h4v13H3Z"/><circle cx="12" cy="13" r="4"/></svg> ' + tr('Vyfotit se') + '</button><button data-go="gallery">' + tr('Vybrat fotku') + '</button><button data-go="clear" hidden>' + tr('Smazat') + '</button></div>') +
          '<p class="bad" role="status" id="formError" hidden></p>' +
          button('join', tr('Přidat se ke hře'))
      );
      byId('nick').oninput = (e) => (nick = e.target.value);
    }
    const lock = !!pending;
    byId('gone').innerHTML = gone.length
      ? ('<span class="eyebrow">' + tr('Vypadlo ti spojení?') + '</span>') +
        gone
          .map((p) => '<button data-go="claim' + p.animal + '" style="--guide:' + palette[p.animal] + '"' + (lock ? ' disabled' : '') + '>' + portrait(p.animal) + (tr('Vrátit se jako') + ' ') + html(label(p)) + '</button>')
          .join('')
      : '';
    byId('gone').hidden = !gone.length;
    byId('animals').innerHTML = animals
      .map(
        (s, i) =>
          '<button data-go="animal' + i + '" style="--guide:' + palette[i] + '" aria-label="' + s + (busy(i) ? ' · ' + tr('obsazeno') : '') + '" aria-pressed="' + (i === chosen) + '" ' + (busy(i) || lock ? 'disabled' : '') + '>' + portrait(i) + '<b>' + s + '</b></button>'
      )
      .join('');
    root.style.setProperty('--accent', palette[Math.max(chosen, 0)]);
    byId('mine').innerHTML = chosen < 0 ? '' : Selfie.icon(chosen, picture);
    byId('nick').placeholder = chosen < 0 ? '' : animals[chosen];
    byId('nick').disabled = lock;
    screen.querySelector('[data-go=clear]').hidden = !picture;
    byId('formError').hidden = !error;
    byId('formError').textContent = error;
    const b = screen.querySelector('[data-go=join]');
    b.disabled = lock || !available() || chosen < 0;
    b.textContent = lock ? tr('Připojuji…') : chosen < 0 ? tr('Je plno') : tr('Přidat se ke hře');
  }
  const mine = (p, mood) => '<div class="bigme">' + Selfie.icon(p.animal, picture, mood) + '</div>';
  const select = (id, name, options, value) =>
    '<div><label for="' + id + '">' + name + '</label><select id="' + id + '">' + options.map((o) => '<option value="' + html(o[0]) + '"' + (o[0] === value ? ' selected' : '') + '>' + html(o[1]) + '</option>').join('') + '</select></div>';
  function lobby(p) {
    if (!captain())
      return show('lobby', mine(p, 'yay') + ('<h1 class="headline">' + tr('Jsi ve hře!') + '</h1><p class="intro">' + tr('Otázky uvidíš i tady. Klepnutím vybereš odpověď.') + '</p><p class="wait">' + tr('Čekám na spuštění hry…') + '</p>'));
    const s = data.set,
      others = data.players.filter((x) => x.id !== p.id),
      own = ownRows();
    show(
      'lobby',
      ('<h1 class="headline">' + tr('Jsi kapitán') + '</h1><p class="light">' + tr('Hru spustíš a posouváš z telefonu. Funguje i ovladač.') + '</p><div class="captain">') +
        '<div class="opts filters">' +
        select('n', tr('Otázek'), [5, 10, 15, 20].map((n) => [n, n]), s.n) +
        select('sec', tr('Na odpověď'), [[0, tr('Bez limitu')], [15, '15 s'], [20, '20 s'], [30, '30 s']], s.sec) +
        '</div><div class="opts filters">' +
        select('level', tr('Obtížnost'), Difficulty.labels.map((v, i) => [i, v]), s.level) +
        select('topic', tr('Téma'), s.topics.map((t) => [t[0], tr(t[1]) + ' (' + t[2] + ')']), s.topic) +
        '</div></div>' +
        (own.length && own.length !== s.own ? '<p class="light" id="bankLine"></p>' + simple('bank', ('Poslat na TV moje ' + tr('otázky') + ' (') + own.length + ')') : '') +
        (others.length
          ? '<div class="crew">' + others.map((x) => '<button data-go="drop' + x.id + '" style="--animal:' + palette[x.animal] + ('" aria-label="' + tr('Odebrat hráče') + ' ') + html(label(x)) + '">' + html(label(x)) + icon('cross') + '</button>').join('') + '</div>'
          : ('<p class="light">' + tr('Zatím hraješ sám. Ostatní naskenují QR kód na televizi.') + '</p>')) +
        (data.have < s.n ? ('<p class="bad">' + tr('V sadě je jen') + ' ') + data.have + (' ' + tr('otázek') + '.</p>') : '') +
        button('start', tr('Spustit hru'), false, !available() || !!pending || data.have < s.n)
    );
    ['n', 'sec', 'level', 'topic'].forEach((k) => {
      byId(k).onchange = (e) => {
        e.target.blur();
        act('opts', { [k]: k === 'topic' ? e.target.value : Number(e.target.value) });
      };
    });
    if (sending) sendBank();
  }
  const canVote = (p) => !data.only || data.only.includes(p.id);
  function current() {
    const at = data.match + '/' + data.round;
    return R.vote && R.vote.at === at ? R.vote.value : -1;
  }
  const wording = () => Mundo.es && data.es ? data.es : data;
  function ballot(pickable, mark) {
    const value = current();
    return (
      '<div class="votes">' +
      wording().opts
        .map(
          (o, i) =>
            '<button type="button" class="vote ' + (mark ? mark(i) : '') + '" data-go="vote' + i + '" aria-pressed="' + (value === i) + '"' + (pickable ? '' : ' disabled') + '><b>' + 'ABCD'[i] + '</b><span>' + html(o) + '</span>' + (value === i ? icon('tick') : '') + '</button>'
        )
        .join('') +
      '</div>'
    );
  }
  function promptText() {
    const q = wording().question || '';
    return q ? '<h2 class="phoneQuestion' + (q.length > 78 ? ' long' : '') + '">' + html(q) + '</h2>' : '';
  }
  function vote(p) {
    if (!canVote(p))
      return show('watch', mine(p) + ('<h1 class="headline">' + tr('Rozstřel') + '</h1><p class="intro">' + tr('O vítězi rozhodnou') + ' ') + html(data.players.filter(canVote).map(label).join(Mundo.es ? ' y ' : ' a ')) + '.</p>' + promptText());
    const ok = available() && !data.paused,
      value = current(),
      sent = p.voted && !pending;
    const key = [data.match, data.round, data.epoch, ok].join('/');
    // Redraw only what changed, so a finger never lands on a button that has just moved.
    if (page === 'vote' && screen.dataset.key === key) {
      screen.querySelectorAll('.vote').forEach((b, i) => {
        b.setAttribute('aria-pressed', String(i === value));
        const tick = b.querySelector('.icon');
        if (i === value && !tick) b.insertAdjacentHTML('beforeend', icon('tick'));
        else if (i !== value && tick) tick.remove();
      });
    } else {
      show(
        'vote',
        '<div class="topline"><span>' +
          (data.extra ? tr('Rozstřel') : (tr('Otázka') + ' ') + (data.round + 1) + (Mundo.es ? ' de ' : ' z ') + data.n) +
          '</span><span id="sec"></span></div>' +
          (data.sec ? '<div class="timeline"><i></i></div>' : '') +
          promptText() + ballot(ok) +
          '<div class="votenote" aria-live="polite"><p class="light" id="note"></p><div id="capRow"></div></div>',
        true
      );
      screen.dataset.key = key;
      navigator.vibrate && document.hasFocus() && navigator.vibrate(25);
    }
    byId('note').textContent =
      data.paused ? tr('Pauza. Hlasování je pozastavené.') : value < 0 ? (data.question ? tr('Vyber odpověď.') : tr('Otázka je na televizi.')) : pending ? tr('Odesílám…') : sent ? (data.grace ? tr('Poslední šance změnit odpověď.') : tr('Odesláno. Odpověď můžeš ještě změnit.')) : tr('Odesílám…');
    const row = byId('capRow'),
      close = ok && captain() && value >= 0 && !pending && !data.grace;
    if (!!row.firstChild !== close) row.innerHTML = close ? simple('close', tr('Uzavřít hlasování')) : '';
    clock();
  }
  function clock() {
    if (page !== 'vote' || !data || data.phase !== 'ask') return;
    const left = data.paused ? data.left : Math.max(0, deadline - performance.now());
    const sec = byId('sec'),
      bar = screen.querySelector('.timeline i');
    const s = data.sec || data.grace ? Math.ceil(left / 1000) + ' s' : '';
    if (sec && sec.textContent !== s) sec.textContent = s;
    if (bar) {
      Odpocet.bar(bar, left, data.sec, data.paused, data.grace);
      bar.style.background = left < 5000 ? 'var(--miss)' : '';
    }
  }
  function locked(p) {
    show('locked', mine(p) + '<h1 class="headline">Koukej na televizi</h1><p class="intro">' + (canVote(p) && !p.voted ? tr('Tentokrát bez odpovědi.') : tr('Hlasování skončilo.')) + '</p>');
  }
  function reveal(p) {
    const plays = canVote(p),
      hit = p.pick === data.ok;
    if (page !== 'reveal' && plays && navigator.vibrate) navigator.vibrate(hit ? [40, 50, 90] : 160);
    show(
      'reveal',
      mine(p, plays ? (hit ? 'yay' : 'oops') : '') +
        (plays
          ? '<div class="verdict ' + (hit ? 'good' : 'wrong') + '">' + (hit ? tr('Správně! +1') : p.pick < 0 ? tr('Bez odpovědi') : tr('Vedle!')) + '</div>'
          : '') +
        (hit ? '' : '<div class="truth"><b>' + 'ABCD'[data.ok] + '</b>' + html(wording().opts[data.ok]) + '</div>') +
        (captain() ? button('next', data.last ? tr('Výsledky') : tr('Další otázka'), false, data.paused || !available() || !!pending) : '')
    );
  }
  function finale(p) {
    const list = data.players.slice().sort((a, b) => b.points - a.points),
      rank = 1 + list.filter((x) => x.points > p.points).length,
      shared = list.filter((x) => x.points === p.points).length > 1;
    show(
      'end',
      mine(p, rank === 1 ? 'yay' : '') +
        '<h1 class="headline">' +
        (rank === 1 ? (shared ? tr('Dělené první místo') : tr('Vyhráváš!')) : (Mundo.es ? 'Puesto ' + rank : rank + '. místo')) +
        '</h1><p class="intro">' +
        points(p.points) +
        '</p>' +
        (captain()
          ? (data.tied ? button('tie', tr('Rozstřel'), false, data.paused || !available() || !!pending) : '') + button('again', tr('Hrát znovu'), data.tied, !available() || !!pending)
          : ('<p class="light">' + tr('Další hru spustí') + ' ') + html(label(data.players.find((x) => x.id === data.cap) || p)) + '.</p>')
    );
  }

  /* ---------- Controls ---------- */
  screen.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-go]');
    if (!b || b.disabled) return;
    const k = b.dataset.go;
    if (k === 'home') {
      quit();
    } else if (k === 'retry') {
      begun = Date.now();
      if (link) link.connect();
      paint();
    } else if (k.startsWith('animal')) {
      chosen = Number(k.slice(6));
      error = '';
      choose();
    } else if (k === 'camera' || k === 'gallery') {
      persist();
      Selfie.choose(k, Math.max(chosen, 0), (result) => {
        if (!R || page !== 'choose') return;
        wake();
        if (result) {
          error = '';
          picture = result;
        } else error = tr('Fotku se nepodařilo načíst. Zkus jinou.');
        persist();
        choose();
      });
    } else if (k === 'clear') {
      picture = null;
      persist();
      choose();
    } else if (k === 'join') seat('join');
    else if (k.startsWith('claim')) {
      chosen = Number(k.slice(5));
      seat('claim');
    } else if (k.startsWith('vote')) {
      const v = Number(k.slice(4));
      if (data.paused || data.phase !== 'ask' || (v === current() && me().voted)) return;
      if (navigator.vibrate) navigator.vibrate(18);
      act('vote', v);
    } else if (k === 'bank') {
      const rows = ownRows(),
        parts = [];
      for (let i = 0; i < rows.length; i += 25) parts.push(rows.slice(i, i + 25));
      sending = { id: Spojeni.randomId(), parts, ok: [], at: 0 };
      b.hidden = true;
      sendBank();
    } else if (k.startsWith('drop')) {
      const who = data.players.find((p) => p.id === k.slice(4));
      if (who) ask(tr('Odebrat hráče?'), html(label(who)) + (' ' + tr('opustí místnost.')), () => act('drop', who.id));
    } else if (!pending) act(k);
  });
  let onYes = null;
  function ask(title, body, yes) {
    onYes = yes;
    dialog.innerHTML = '<h2>' + title + '</h2><p>' + body + ('</p><form method="dialog"><button autofocus value="no">' + tr('Zpět') + '</button><button value="yes">' + tr('Potvrdit') + '</button></form>');
    dialog.returnValue = '';
    dialog.showModal();
  }
  dialog.onclose = () => {
    const f = onYes;
    onYes = null;
    if (f && dialog.returnValue === 'yes' && R) f();
  };
  back.onclick = () => {
    if (!R) location.href = './';
    else if (!me()) quit();
    else
      ask(tr('Odejít ze hry?'), tr('Tvoje body se smažou.'), () => {
        if (link) link.send({ kind: 'bye' }, '0');
        quit();
      });
  };
  setInterval(() => {
    if (!R) return;
    clock();
    if (!link) return;
    const now = Date.now();
    if (link.connected()) {
      if (now - lastSent > (pending ? 1400 : data ? 3000 : 2000)) hello();
      if (sending && now - sending.at > 2500) sendBank();
      if (now - Math.max(lastHeard, link.since) > 30000) link.connect();
    }
    paint();
  }, 250);
  function wake() {
    if (!R || !link) return;
    if (!link.connected() || Date.now() - Math.max(lastHeard, link.since) > 12000) link.connect();
    else hello();
  }
  window.addEventListener('hashchange', () => {
    const next = location.hash.slice(1);
    if (!/^[1-9]\d{5}$/.test(next)) return;
    history.replaceState(null, '', location.pathname + location.search);
    if (!R || R.pin !== next) enter(next);
  });
  window.addEventListener('online', wake);
  window.addEventListener('focus', () => { if (page === 'choose' && Date.now() - lastSent > 1000) wake(); });
  window.addEventListener('pageshow', (e) => e.persisted && wake());
  window.addEventListener('pagehide', persist);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) persist();
    else wake();
  });

  Mundo.setup(() => {
    const digits = byId('pin') && byId('pin').value;
    page = paintKey = '';
    if (R) paint();
    else {
      home();
      if (digits) { byId('pin').value = digits; byId('pin').oninput(); }
    }
  });
  const pin = location.hash.slice(1);
  if (pin) history.replaceState(null, '', location.pathname + location.search);
  const last = read(KEY, null);
  if (/^[1-9]\d{5}$/.test(pin)) enter(pin);
  else if (last && Date.now() - last.savedAt < 3600000 &&
      (last.joined || (read(KEY + '.draft', {}, sessionStorage) || {}).id === last.id)) enter(last.pin);
  else home();
  if ('serviceWorker' in navigator && location.protocol === 'https:')
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});
})();
