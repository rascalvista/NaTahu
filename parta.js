'use strict';
// The creator supervises one room and publishes a common scoreboard.
(() => {
  const tr = Mundo.t;
  const root = document.getElementById('duel'),
    screen = document.getElementById('screen');
  const net = document.getElementById('net'),
    back = document.getElementById('back'),
    audio = document.getElementById('audio');
  const dialog = document.getElementById('exit'),
    bigView = document.getElementById('bigView');
  const KEY = 'nt.parta.v3' + Mundo.key,
    BACK = 'nt.parta.zpet' + Mundo.key,
    BROKER = 'wss://broker.emqx.io:8084/mqtt';
  const topics = ['Všechna témata', 'Rodinný mix', ...new Set(questions.map((q) => q[0]))];
  const counts = [3, 5, 10, 15],
    letters = 'ABCD',
    validPin = /^[1-9]\d{5}$/;
  const hex = (a) => Array.from(a, (x) => x.toString(16).padStart(2, '0')).join('');
  const randomId = () => hex(crypto.getRandomValues(new Uint8Array(12)));
  const newPin = () => String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 400000));
  // PINs starting with 5–9 belong to rooms run by a TV.
  const tvPin = (pin) => /^[5-9]\d{5}$/.test(pin);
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
  let chosen = 0,
    nick = '',
    requestError = '',
    myPick = null,
    timeoutHandle = 0,
    pendingDialog = null;
  const peers = new Map(),
    self = () => Party.find(R?.data, R?.id),
    byId = (id) => document.getElementById(id);
  const label = (p) => html(p.nick || animals[p.animal]);
  const isHost = () => R?.me === 0;
  let R = null,
    page = 'home',
    count = 10,
    topic = 0,
    level = 0,
    seconds = 0,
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
    audio.setAttribute('aria-label', sound ? tr('Vypnout zvuk') : tr('Zapnout zvuk'));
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
  const topicLabel = (t, n) =>
    Difficulty.labels[R.data.level] + ' · ' + html(tr(topics[t])) + ' · ' + n + (n === 3 ? (' ' + tr('otázky')) : (' ' + tr('otázek')));
  function show(id, body, live = false) {
    page = id;
    screen.className = live ? 'playing' : '';
    screen.innerHTML = body;
    root.style.setProperty('--accent', palette[self()?.animal ?? chosen]);
    back.innerHTML = icon('back') + (R ? tr('Odejít') : id === 'home' ? 'Menu' : tr('Zpět'));
    window.scrollTo(0, 0);
  }
  function status(msg = '', kind = '') {
    if (net.textContent !== msg) net.textContent = msg;
    net.className = kind;
  }
  // The room survives a closed tab, so scanning the code again returns the same player.
  function lastRoom() {
    const r = read(BACK, null);
    return r && validPin.test(r.pin) && identity(r.id) && r.data && Date.now() - r.savedAt < 45 * 60000 ? r : null;
  }
  function home() {
    status();
    const unfinished = lastRoom();
    show(
      'home',
      (Mundo.on ? '<div class="eyebrow">Na tahu! · CZ + ES</div>' : foxOwl()) +
        ('<h1>' + tr('Hra na mobilech') + '</h1><p class="intro">' + tr('2–10 hráčů · Každý na svém telefonu') + '</p>') +
        (unfinished ? button('return', (tr('Vrátit se do hry') + ' ') + unfinished.pin.slice(0, 3) + ' ' + unfinished.pin.slice(3)) : '') +
        button('create', tr('Založit hru'), !!unfinished) +
        ('<label class="divider" for="pin">' + tr('Mám PIN') + '</label><form id="join"><input id="pin" inputmode="numeric" pattern="[1-9][0-9]{5}" maxlength="7" placeholder="000000" autocomplete="off" enterkeyhint="go" aria-label="' + tr('Šestimístný PIN') + '" required><button class="bigBtn outline" id="joinBtn" disabled>' + tr('Připojit se') + '</button></form>') +
        (Mundo.on ? simple('tv', Mundo.es ? 'TV + móviles' : 'TV + telefony') : simple('world', 'Čeština + Español')) +
        simple('album', tr('Prohlédnout všech 10 avatarů')) +
        ('<p class="light">' + tr('Všichni hráči potřebují připojení k internetu.') + '</p>')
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
  function album() {
    status();
    show(
      'album',
      ('<h1 class="headline">' + tr('Vyber si parťáka') + '</h1>') +
        '<div class="cast" id="cast"></div>' +
        ('<div class="expressions" role="group" aria-label="' + tr('Výraz') + '">') +
        [tr('Na startu'), tr('Správně!'), tr('Vedle!')]
          .map((m, i) => '<button data-go="mood' + i + '">' + m + '</button>')
          .join('') +
        '</div>' +
        ('<p class="light">' + tr('Klepni na zvířátko a zkus si ho i se selfie.') + '</p>') +
        button('create', tr('Založit hru'))
    );
    expression(0);
  }
  function expression(n) {
    const mood = ['', 'yay', 'oops'][n];
    screen
      .querySelectorAll('.expressions button')
      .forEach((el, i) => el.setAttribute('aria-pressed', String(i === n)));
    byId('cast').innerHTML = animals
      .map(
        (name, i) =>
          '<button data-go="wear' +
          i +
          '" style="--guide:' +
          palette[i] +
          '">' +
          portrait(i, mood) +
          '<b>' +
          name +
          '</b></button>'
      )
      .join('');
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
        button('home', tr('Zpět na výběr'))
    );
  }
  function inviteURL(pin) {
    return new URL(Mundo.on ? 'mundo.html' : 'parta.html', location.href).href + '#' + pin;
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
        ('<svg class="qr" role="img" aria-label="' + tr('QR kód pro další hráče') + '" viewBox="-4 -4 ') +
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
  async function share() {
    const url = inviteURL(R.pin);
    const el = document.getElementById('shared');
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Na tahu! · Hra na mobilech', url });
        return;
      }
      await navigator.clipboard.writeText(url);
      el.textContent = tr('Odkaz je zkopírovaný.');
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
  function deal(t, n, grade, used = []) {
    const seen = read('natahu1', []),
      hist = new Map((Array.isArray(seen) ? seen : []).map((s, i) => [s, i]));
    const pool = shuffle(
      questions
        .map((q, i) => i)
        .filter(
          (i) =>
            Mundo.matches(questions[i], grade) &&
            !used.includes(i) &&
            (t === 0 || (t === 1 ? questions[i][6] === '1' : questions[i][0] === topics[t]))
        )
    );
    if (pool.length < n) return [];
    const age = (i) => hist.get(questions[i][1]) ?? -1;
    pool.sort((a, b) => age(a) - age(b));
    const result = [],
      lap = new Set();
    while (result.length < n) {
      let i = pool.findIndex((v) => age(v) === age(pool[0]) && !lap.has(questions[v][0]));
      if (i < 0) {
        lap.clear();
        i = 0;
      }
      const q = pool.splice(i, 1)[0];
      lap.add(questions[q][0]);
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
  function persist() {
    if (R) {
      R.savedAt = Date.now();
      save(KEY, R, true);
      // The photo stays in this tab only.
      save(BACK, { ...R, picture: null });
    }
  }
  // The relay is public. Do not send PINs, private questions or plaintext moves.
  // Separate the room address and the message key. AES-GCM uses a fresh IV per message.
  async function keys(pin) {
    const enc = new TextEncoder();
    const raw = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
    const bytes = new Uint8Array(
      await crypto.subtle.deriveBits(
        {
          name: 'PBKDF2',
          hash: 'SHA-256',
          salt: enc.encode('NaTahu / mobile party / v3'),
          iterations: 210000,
        },
        raw,
        384
      )
    );
    const key = await crypto.subtle.importKey('raw', bytes.slice(16), 'AES-GCM', false, [
      'encrypt',
      'decrypt',
    ]);
    return { path: 'ntcz/party3/' + hex(bytes.slice(0, 16)) + '/', key };
  }
  let address = null;
  async function send(packet, channel = 1 - R.me) {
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
      l.send(a.path + channel, bytes, 0, false);
    } catch {
      if (l === link && !closing) lost(l);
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
          client.subscribe([address.path + R.me, address.path + 'img' + R.id], {
            qos: 0,
            timeout: 7,
            onFailure: fail,
            onSuccess: () => {
              if (link !== client) return;
              clearTimeout(watchdog);
              failures = 0;
              connected = true;
              joinedAt = Date.now();
              // After a host outage allow clients to announce themselves again.
              if (isHost()) R.data.players.forEach((p) => {
                if (!p.away) peers.set(p.id, joinedAt);
              });
              sendState(true);
              update();
            },
          });
        },
      });
    } catch {
      fail();
    }
  }
  // Each recipient gets its own encrypted thumbnail over a separate mailbox.
  // Private keys stay in the originating tab. Pictures are never part of game snapshots.
  const tiles = new Map(),
    requested = new Map(),
    delivered = new Map(),
    pairKeys = new Map();
  let deviceKey = null,
    picture = null;
  const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
  const raw = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const curve = { name: 'ECDH', namedCurve: 'P-256' };
  async function initDevice(r) {
    if (r.localKey) return crypto.subtle.importKey('jwk', r.localKey, curve, false, ['deriveKey']);
    const pair = await crypto.subtle.generateKey(curve, true, ['deriveKey']);
    r.localKey = await crypto.subtle.exportKey('jwk', pair.privateKey);
    r.pub = b64(await crypto.subtle.exportKey('raw', pair.publicKey));
    return pair.privateKey;
  }
  function pairKey(peer) {
    if (!pairKeys.has(peer.key)) {
      const privateKey = deviceKey;
      pairKeys.set(
        peer.key,
        crypto.subtle
          .importKey('raw', raw(peer.key), curve, false, [])
          .then((pub) =>
            crypto.subtle.deriveKey(
              { name: 'ECDH', public: pub },
              privateKey,
              { name: 'AES-GCM', length: 256 },
              false,
              ['encrypt', 'decrypt']
            )
          )
      );
    }
    return pairKeys.get(peer.key);
  }
  function requestTiles() {
    if (!connected || !self() || R.data.phase === 'lobby' || !deviceKey) return;
    for (const p of R.data.players) {
      if (p.id === R.id || !p.pic || tiles.has(p.id) || Date.now() - (requested.get(p.id) || 0) < 8500)
        continue;
      requested.set(p.id, Date.now());
      send({ kind: 'want', to: p.id, match: R.data.match }, 'img' + p.id);
    }
  }
  async function imageMessage(m) {
    const r = R,
      me = self(),
      p = Party.find(r.data, m.from);
    if (!me || !p || m.to !== r.id || r.data.phase === 'lobby' || m.match !== r.data.match) return;
    try {
      if (m.kind === 'want' && me.pic && r.picture && Date.now() - (delivered.get(p.id) || 0) > 2200) {
        delivered.set(p.id, Date.now());
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const cipher = await crypto.subtle.encrypt(
          { name: 'AES-GCM', iv },
          await pairKey(p),
          raw(r.picture.split(',')[1])
        );
        if (R === r && self()?.pic && r.data.phase !== 'lobby' && Party.find(r.data, p.id))
          send({ kind: 'tile', to: p.id, match: m.match, iv: b64(iv), bytes: b64(cipher) }, 'img' + p.id);
      } else if (
        m.kind === 'tile' &&
        p.pic &&
        !tiles.has(p.id) &&
        typeof m.bytes === 'string' &&
        m.bytes.length < 30500
      ) {
        const data = await crypto.subtle.decrypt(
          { name: 'AES-GCM', iv: raw(m.iv) },
          await pairKey(p),
          raw(m.bytes)
        );
        const jpeg = new Uint8Array(data);
        if (jpeg[0] !== 255 || jpeg[1] !== 216) return;
        const url = 'data:image/jpeg;base64,' + b64(jpeg);
        const img = new Image();
        img.src = url;
        await img.decode();
        if (
          img.naturalWidth !== 180 ||
          img.naturalHeight !== 180 ||
          R !== r ||
          r.data.phase === 'lobby' ||
          !Party.find(r.data, p.id)?.pic
        )
          return;
        tiles.set(p.id, url);
        document.querySelectorAll('[data-portrait="' + p.id + '"]').forEach((el) => {
          el.innerHTML = Selfie.icon(p.animal, url);
        });
      }
    } catch {
      /* Old-session or corrupt thumbnails never block a game. */
    }
  }
  function avatar(p, mood = '', expand = false) {
    const url = p.pic ? (R.id === p.id ? R.picture : tiles.get(p.id)) : null;
    const tag = expand ? 'button' : 'span';
    const attr = expand ? (' type="button" aria-label="' + tr('Zvětšit obrázek hráče') + ' ') + label(p) + '"' : '';
    return (
      '<' +
      tag +
      attr +
      ' class="avatar" data-portrait="' +
      p.id +
      '">' +
      Selfie.icon(p.animal, url, mood) +
      '</' +
      tag +
      '>'
    );
  }
  document.addEventListener('click', (e) => {
    const id = e.target.closest('button[data-portrait]')?.dataset.portrait,
      p = id && Party.find(R?.data, id);
    if (!p || bigView.open) return;
    bigView.dataset.player = p.id;
    byId('bigPlayer').innerHTML = avatar(p) + '<h2>' + label(p) + '</h2>';
    bigView.showModal();
  });
  bigView.onclose = () => byId('bigPlayer').replaceChildren();
  const busy = (i) => R?.data?.players.some((p) => p.animal === i);
  function available() {
    return connected && (isHost() || (!!R.other && Date.now() - lastHeard < 23000));
  }
  function playerForm(host) {
    const id = host ? 'setup' : 'choose';
    if (chosen < 0 || busy(chosen)) chosen = animals.findIndex((_, i) => !busy(i));
    if (chosen < 0) return endNotice(tr('Je plno'), tr('V místnosti už hraje deset lidí.'));
    if (page !== id) {
      show(
        id,
        ('<h1 class="headline">' + tr('Za koho hraješ?') + '</h1>') +
          '<div class="animalGrid" id="animals"></div>' +
          ('<div class="identity"><div id="mine"></div><div><label for="nick" class="eyebrow">' + tr('Přezdívka · nepovinná') + '</label>') +
          '<input type="text" id="nick" autocomplete="off" maxlength="14" spellcheck="false" value="' +
          html(nick) +
          '" enterkeyhint="done"></div></div>' +
          ('<div class="photoActions"><button data-go="camera"><svg viewBox="0 0 24 24" class="icon"><path d="M3 7h4l2-3h6l2 3h4v13H3Z"/><circle cx="12" cy="13" r="4"/></svg> ' + tr('Vyfotit se') + '</button><button data-go="gallery">' + tr('Vybrat fotku') + '</button><button data-go="clear" hidden>' + tr('Smazat') + '</button></div>') +
          '<p class="light" id="photoLine" hidden></p>' +
          (host
            ? ('<div class="opts filters"><div><label for="count">' + tr('Otázek') + '</label><select id="count">') +
              counts
                .map((n) => '<option' + (count === n ? ' selected' : '') + '>' + n + '</option>')
                .join('') +
              ('</select></div><div><label for="seconds">' + tr('Na odpověď') + '</label><select id="seconds">') +
              Party.LIMITS.map(
                (n) =>
                  '<option value="' +
                  n +
                  '"' +
                  (seconds === n ? ' selected' : '') +
                  '>' +
                  (n ? n + ' s' : tr('Bez limitu')) +
                  '</option>'
              ).join('') +
              '</select></div></div>' +
              ('<div class="opts filters"><div><label for="level">' + tr('Obtížnost') + '</label><select id="level">') +
              Difficulty.labels
                .map(
                  (v, i) =>
                    '<option value="' + i + '"' + (i === level ? ' selected' : '') + '>' + v + '</option>'
                )
                .join('') +
              ('</select></div><div><label for="topic">' + tr('Téma') + '</label><select id="topic">') +
              topics
                .map(
                  (s, i) =>
                    '<option value="' +
                    i +
                    '"' +
                    (topic === i ? ' selected' : '') +
                    '>' +
                    html(tr(s)) +
                    '</option>'
                )
                .join('') +
              '</select></div></div>'
            : '<p class="light" id="chosenGame"></p>') +
          '<p class="bad" role="status" id="formError" hidden></p>' +
          button(host ? 'make' : 'join', host ? tr('Ukázat QR kód a PIN') : tr('Přidat se ke hře'))
      );
      byId('nick').oninput = (e) => (nick = e.target.value);
      if (host) {
        const themes = byId('topic');
        function configure() {
          level = Number(byId('level').value);
          if (level && topic === 1) {
            topic = 0;
            themes.value = '0';
          }
          themes.options[1].disabled = !!level;
          themes.options[1].hidden = !!level;
          if (Mundo.on) {
            Array.from(themes.options).forEach((opt, i) => {
              if (i < 2) return;
              const enough = questions.filter(q => q[0] === topics[i] && Mundo.matches(q, level)).length >= count;
              opt.hidden = opt.disabled = !enough;
            });
            if (themes.options[topic].disabled) {
              topic = 0;
              themes.value = '0';
            }
          }
        }
        themes.onchange = (e) => (topic = Number(e.target.value));
        byId('count').onchange = (e) => { count = Number(e.target.value); configure(); };
        byId('seconds').onchange = (e) => (seconds = Number(e.target.value));
        byId('level').onchange = configure;
        configure();
      }
    }
    const lock = !!R?.pending;
    byId('animals').innerHTML = animals
      .map(
        (s, i) =>
          '<button data-go="animal' +
          i +
          '" style="--guide:' +
          palette[i] +
          '" aria-label="' +
          s +
          (busy(i) ? ' · ' + tr('obsazeno') : '') +
          '" aria-pressed="' +
          (i === chosen) +
          '" ' +
          (busy(i) || lock ? 'disabled' : '') +
          '>' +
          portrait(i) +
          '<b>' +
          s +
          '</b></button>'
      )
      .join('');
    root.style.setProperty('--accent', palette[chosen]);
    byId('mine').innerHTML = Selfie.icon(chosen, picture);
    byId('nick').placeholder = animals[chosen];
    byId('nick').disabled = lock;
    const line = byId('photoLine');
    line.hidden = !picture;
    line.textContent = tr('Výřez se po startu ukáže ostatním hráčům v místnosti.');
    screen.querySelector('[data-go=clear]').hidden = !picture;
    screen.querySelectorAll('.photoActions button').forEach((b) => (b.disabled = lock));
    byId('formError').hidden = !requestError;
    byId('formError').textContent = requestError;
    if (!host) {
      byId('chosenGame').textContent =
        Difficulty.labels[R.data.level] +
        ' · ' +
        tr(topics[R.data.t]) +
        ' · ' +
        R.data.players.length +
        (' / 10 ' + tr('v čekárně'));
      const b = screen.querySelector('[data-go=join]');
      b.disabled = lock || !available();
      b.textContent = lock ? tr('Připojuji…') : tr('Přidat se ke hře');
    }
  }
  function profilePhoto(source) {
    requestError = '';
    Selfie.choose(source, chosen, (result) => {
      if (page !== 'setup' && page !== 'choose') return;
      if (result) picture = result;
      else requestError = tr('Fotku se nepodařilo načíst. Zkus jinou.');
      playerForm(page === 'setup');
    });
  }
  function lobby(d) {
    const host = isHost(),
      p = self(),
      live = d.players.filter((p) => !p.away).length;
    const shareRow = host
      ? '<div class="joinData">' +
        qr(R.pin) +
        '<div><div class="code"><span>PIN</span>' +
        R.pin.slice(0, 3) +
        ' ' +
        R.pin.slice(3) +
        '</div>' +
        simple('share', navigator.share ? tr('Sdílet odkaz') : tr('Kopírovat odkaz')) +
        ('<p class="light" id="shared">' + tr('QR kód načtěte foťákem.') + '</p></div></div>')
      : '';
    show(
      'lobby',
      '<h1 class="headline">' +
        (host ? tr('Pozvi ostatní') : tr('Jsi ve hře!')) +
        '</h1>' +
        '<p class="light">' +
        topicLabel(d.t, d.n) +
        '</p>' +
        shareRow +
        ('<div class="playerTitle">' + tr('V čekárně') + ' <b>') +
        d.players.length +
        ' / 10</b></div>' +
        '<div class="seats">' +
        d.players
          .map(
            (v, i) =>
              '<div class="seat' +
              (p.id === v.id ? ' mine' : '') +
              '" style="--animal:' +
              palette[v.animal] +
              '">' +
              avatar(v) +
              '<div><strong>' +
              label(v) +
              '</strong><small>' +
              (v.away
                ? tr('Bez spojení')
                : i === 0
                  ? p === v
                    ? tr('Ty · Zakládáš')
                    : tr('Zakládá hru')
                  : p === v
                    ? tr('Ty')
                    : v.nick
                      ? animals[v.animal]
                      : '') +
              '</small></div>' +
              (host && i
                ? '<button data-go="remove' +
                  v.id +
                  ('" aria-label="' + tr('Odebrat hráče') + ' ') +
                  label(v) +
                  '">' +
                  icon('cross') +
                  '</button>'
                : '') +
              '</div>'
          )
          .join('') +
        '</div>' +
        (host
          ? button(
              'start',
              d.players.length < 2 ? tr('Čekám na hráče…') : tr('Spustit hru'),
              false,
              !connected || live < 2 || live !== d.players.length
            )
          : ('<p class="wait">' + tr('Čekám na spuštění hry…') + '</p>')) +
        (host && live < d.players.length
          ? ('<p class="light">' + tr('Počkej na obnovení spojení, nebo nepřipojené hráče odeber křížkem.') + '</p>')
          : '') +
        (p.pic ? simple('forget', tr('Odebrat moje selfie')) : '')
    );
  }
  function ranking(d, detail) {
    const rows = d.players.slice().sort((a, b) => b.points - a.points);
    return (
      '<div class="ladder">' +
      rows
        .map((p) => {
          const rank = 1 + rows.filter((x) => x.points > p.points).length;
          const mood =
            d.phase === 'end'
              ? rank === 1
                ? 'yay'
                : ''
              : d.phase === 'reveal'
                ? d.item[1][p.pick] === 0
                  ? 'yay'
                  : 'oops'
                : '';
          const choice =
            d.phase === 'reveal' ? (p.pick < 0 ? '–' : letters[p.pick]) : p.pick === -1 ? '…' : '✓';
          const note = p.away ? tr('Bez spojení') : p.id === R.id ? tr('Ty') : p.nick ? animals[p.animal] : '';
          return (
            '<div class="place' +
            (p.id === R.id ? ' mine' : '') +
            '" style="--animal:' +
            palette[p.animal] +
            '"><small>' +
            rank +
            '.</small>' +
            avatar(p, mood, true) +
            '<div><strong>' +
            label(p) +
            '</strong><small>' +
            note +
            '</small></div>' +
            (detail ? '<span class="mark ' + mood + '">' + choice + '</span>' : '') +
            '<b>' +
            p.points +
            '</b></div>'
          );
        })
        .join('') +
      '</div>'
    );
  }
  function results(d) {
    const max = Math.max(...d.players.map((p) => p.points)),
      wins = d.players.filter((p) => p.points === max);
    const title =
      wins.length > 1 ? tr('Remíza!') : wins[0].id === R.id ? tr('Vyhráváš!') : (tr('Vítězí') + ' ') + label(wins[0]) + '!';
    show(
      'end',
      ('<div class="eyebrow">' + tr('Výsledky') + ' · ') +
        topicLabel(d.t, d.n) +
        '</div><h1 class="headline">' +
        title +
        '</h1>' +
        (wins.length === 1 ? '<div class="champion">' + avatar(wins[0], 'yay', true) + '</div>' : '') +
        ranking(d, false) +
        (isHost()
          ? (wins.length > 1 ? button('tie', tr('Rozstřel'), false, !available()) : '') +
            button('rematch', tr('Další hra se stejnou partou'), wins.length > 1, !available())
          : ('<p class="light">' + tr('Další hru může založit') + ' ') + label(d.players[0]) + '.</p>') +
        simple('leave', tr('Odejít ze hry'))
    );
  }
  let promptKey = '';
  function showQuestion(d) {
    const me = self(),
      shown = d.phase === 'reveal',
      q = Mundo.question(questions[d.item[0]]),
      order = d.item[1];
    remember(questions[d.item[0]]);
    const mine =
      shown || isHost()
        ? me.pick
        : R.pending?.kind === 'pick'
          ? R.pending.value
          : myPick?.match === d.match && myPick?.round === d.round
            ? myPick.value
            : -1;
    const plays = Party.plays(d, me),
      crew = d.players.filter((p) => Party.plays(d, p) && (!p.away || p.pick !== -1));
    const locked = shown || mine >= 0 || me.pick !== -1 || !plays,
      done = crew.filter((p) => p.pick !== -1).length;
    // Keep the answer being touched in place when a different player locks in.
    const key = [
      d.match,
      d.round,
      me.id,
      d.phase,
      mine,
      locked,
      available(),
      !!R.pending,
      d.players.length,
      crew.length,
    ].join('/');
    if (!shown && page === 'play' && promptKey === key) {
      screen.querySelector('.progressNote b').textContent = done + ' / ' + crew.length + (' ' + tr('hotovo'));
      screen.querySelector('.meterLine i').style.width = (100 * done) / crew.length + '%';
      return;
    }
    promptKey = key;
    const header =
      '<div class="matchBar">' +
      avatar(me, shown && plays ? (order[me.pick] === 0 ? 'yay' : 'oops') : '') +
      '<div><b>' +
      label(me) +
      '</b><small>' +
      me.points +
      ' ' +
      (me.points === 1 ? tr('bod') : me.points >= 2 && me.points <= 4 ? tr('body') : tr('bodů')) +
      '</small></div>' +
      '<span class="counter">' +
      (d.extra ? tr('Rozstřel') : d.round + 1 + ' / ' + d.n) +
      ('</span><button data-go="ranks" aria-label="' + tr('Hráči a skóre') + '"><svg class="icon" viewBox="0 0 24 24"><path d="M2 21V10H9V21M9 21V3H15V21M15 21V13H22V21Z M2 21H22"/></svg>') +
      d.players.length +
      '</button></div>';
    const grid = order
      .map((answer, j) => {
        const mood = shown
          ? answer === 0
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
          (locked || !available() ? 'disabled' : '') +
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
    let foot = '';
    if (shown) {
      foot =
        '<div class="result"><strong class="' +
        (plays ? (order[me.pick] === 0 ? 'good' : 'wrong') : '') +
        '">' +
        (!plays ? tr('Rozstřel') : me.pick < 0 ? tr('Bez odpovědi') : order[me.pick] === 0 ? tr('Správně! +1') : tr('Vedle!')) +
        '</strong><button data-go="ranks">' + tr('Kdo co tipoval?') + '</button></div>';
      if (q[7]) foot += '<details class="reason"><summary>Proč?</summary><p>' + html(q[7]) + '</p></details>';
      const last = d.extra || d.round + 1 === d.n;
      if (d.pair || isHost()) {
        if (!me.ready && !R.pending)
          foot += button('next', last ? tr('Výsledky') : tr('Další otázka'), false, !available());
        else
          foot +=
            ('<p class="light">' + tr('Čekám na druhého hráče…') + '</p>') +
            (isHost() ? simple('force', tr('Pokračovat bez čekání')) : '');
      } else foot += ('<p class="light">' + tr('Pokračuje') + ' ') + label(d.players[0]) + '.</p>';
    } else {
      const hint = !plays
        ? (tr('O vítězi rozhodnou') + ' ') + crew.map(label).join(Mundo.es ? ' y ' : ' a ')
        : R.pending
          ? tr('Odesílám…')
          : locked
            ? tr('Odpověď uložena')
            : tr('Vyber odpověď');
      foot =
        '<div class="progressNote"><span>' +
        (available() ? hint : tr('Obnovuji spojení…')) +
        '</span><em id="left"></em><b>' +
        done +
        ' / ' +
        crew.length +
        (' ' + tr('hotovo') + '</b></div>') +
        '<div class="meterLine"><i style="width:' +
        (100 * done) / crew.length +
        '%"></i></div>' +
        (isHost() && locked ? simple('close', tr('Vyhodnotit dřív')) : '');
    }
    show(
      'play',
      header +
        '<div class="playPrompt"><div class="eyebrow">' +
        html(q[0]) +
        '</div><h2 class="' +
        (q[1].length > 68 ? 'long' : '') +
        '">' +
        html(q[1]) +
        '</h2></div><div class="grid">' +
        grid +
        '</div><div class="feedback" aria-live="polite">' +
        foot +
        '</div>',
      true
    );
    countdown();
  }
  function countdown() {
    const el = byId('left'),
      d = R?.data;
    if (!el || d?.phase !== 'ask' || !d.sec) return;
    const n = Math.min(d.sec, Math.max(0, Math.ceil((R.endsAt - Date.now()) / 1000)));
    el.textContent = n + ' s';
    el.className = n <= 5 ? 'hurry' : '';
  }
  function update() {
    if (!R || closing) return;
    const d = R.data,
      me = self(),
      ok = available();
    const late = !d && connected && Date.now() - joinedAt > 20000;
    const key = [connected, !!failures, ok, d?.rev, late, !!R.pending, requestError].join(':');
    if (renderKey !== key) {
      renderKey = key;
      if (!d || (!connected && isHost() && d.phase === 'lobby' && d.players.length === 1)) {
        if (late)
          show(
            'missing',
            foxOwl() +
              ('<h1 class="headline">' + tr('Hra se nehlásí') + '</h1><p>' + tr('Zkontroluj PIN a připojení prvního telefonu.') + '</p>') +
              button('change', tr('Zadat PIN znovu')) +
              simple('retry', tr('Zkusit znovu'))
          );
        else
          show(
            'connecting',
            '<div class="who">' +
              portrait(isHost() ? chosen : 1) +
              '</div><h1 class="headline">' +
              (failures ? tr('Obnovuji spojení…') : isHost() ? tr('Zakládám hru…') : tr('Hledám hru…')) +
              '</h1>' +
              (failures
                ? ('<p class="intro">' + tr('Zkus přepnout mezi Wi-Fi a mobilními daty.') + '</p>') +
                  button('retry', tr('Zkusit znovu'))
                : '') +
              simple('change', tr('Zpět na výběr'))
          );
      } else if (!me) {
        if (d.phase !== 'lobby') return endNotice(tr('Hra už běží'), tr('Do hry se dá vstoupit před první otázkou.'));
        if (d.players.length >= Party.MAX) return endNotice(tr('Je plno'), tr('V místnosti už hraje deset lidí.'));
        playerForm(false);
      } else {
        if (
          bigView.open &&
          (!Party.find(d, bigView.dataset.player) ||
            d.phase === 'lobby' ||
            (d.phase === 'ask' && R.noise !== d.match + '/' + d.phase + '/' + d.round))
        )
          bigView.close();
        if (d.phase === 'lobby') {
          tiles.clear();
          requested.clear();
          delivered.clear();
          if (dialog.open && pendingDialog === 'ranks') dialog.close();
          lobby(d);
        } else if (d.phase === 'end') results(d);
        else showQuestion(d);
        const soundID = d.match + '/' + d.phase + '/' + d.round;
        if (R.noise !== soundID) {
          R.noise = soundID;
          if (d.phase === 'ask' && !d.round) play('go');
          if (d.phase === 'reveal') play(d.item[1][me.pick] === 0 ? 'right' : 'wrong');
          if (d.phase === 'end') play('final');
        }
        if (dialog.open && pendingDialog === 'ranks') {
          if (d.phase === 'end' || (d.phase === 'ask' && dialog.dataset.round !== String(d.round)))
            dialog.close();
          else showRanks();
        }
        if (dialog.open && pendingDialog?.phase && pendingDialog.phase !== d.phase) dialog.close();
      }
      if (R) persist();
    }
    if (!connected) status(failures ? tr('Bez spojení. Zkouším to znovu…') : tr('Připojuji…'), 'warn');
    else if (!isHost() && d && !ok) status(tr('Čekám na telefon zakladatele…'), 'warn');
    else if (!d) status(tr('Hledám místnost…'), 'on');
    else if (me)
      status(
        isHost() ? tr('Hru řídíš ty') : (tr('Hru řídí') + ' ') + (d.players[0].nick || animals[d.players[0].animal]),
        'on'
      );
    else status(tr('Připojeno · Vyber si zvířátko'), 'on');
    requestTiles();
  }
  function sendState(now = false) {
    if (!R || closing || !connected) return;
    if (isHost()) {
      if (!R.data) return;
      if (!now) {
        if (!timeoutHandle)
          timeoutHandle = setTimeout(() => {
            timeoutHandle = 0;
            sendState(true);
          }, 145);
        return;
      }
      clearTimeout(timeoutHandle);
      timeoutHandle = 0;
      send({ kind: 'state', data: { ...Party.snapshot(R.data), mundo: Mundo.on, left: Math.max(0, (R.endsAt || 0) - Date.now()) } });
    } else {
      send({ kind: 'hello', ack: R.data?.rev ?? -1, action: R.pending });
    }
    lastSent = Date.now();
    persist();
  }
  // The host's clock decides. Everyone else counts down from the last message.
  function startClock() {
    const d = R.data,
      id = d.match + '/' + d.round;
    if (!isHost() || d.phase !== 'ask' || !d.sec || R.clock === id) return;
    R.clock = id;
    R.endsAt = Date.now() + d.sec * 1000 + 300;
  }
  function changed() {
    activity = Date.now();
    if (R.data) startClock();
    persist();
    update();
    sendState();
  }
  function start() {
    const d = R.data,
      deck = deal(d.t, d.n, d.level);
    if (!Party.start(d, deck)) return;
    R.deck = deck;
    changed();
  }
  function act(kind, value) {
    if (!R || !self() || R.pending || closing || !available()) return;
    const d = R.data;
    const m = { kind, value, match: d.match, round: d.round, phase: d.phase };
    if (kind === 'pick' && (d.phase !== 'ask' || self().pick !== -1)) return;
    if (kind === 'forget' && d.phase === 'lobby') {
      R.picture = picture = null;
      if (isHost()) {
        self().pic = false;
        d.rev++;
      } else R.pending = m;
    } else if (isHost()) {
      if (kind === 'tie') {
        const used = R.deck.map((x) => x[0]);
        const extra = deal(d.t, 1, d.level, used)[0] || deal(0, 1, d.level, used)[0] || deal(0, 1, 0, used)[0];
        if (extra) R.deck[d.round + 1] = extra;
      }
      if (!Party.apply(d, R.id, m, R.deck)) return;
    } else {
      if (kind === 'pick') myPick = R.myPick = m;
      R.pending = m;
    }
    changed();
  }
  function drop(id, why) {
    if (!Party.remove(R.data, id)) return;
    peers.delete(id);
    tiles.delete(id);
    if (why) send({ kind: why, to: id });
    changed();
  }
  function processGuest(m) {
    const d = R.data,
      guest = Party.find(d, m.from);
    if (m.kind === 'bye') {
      if (guest && m.to === R.id) drop(m.from);
      return;
    }
    if (m.kind !== 'hello') return;
    const a = m.action;
    if (!guest) {
      if (d.players.length >= Party.MAX || d.phase !== 'lobby') {
        send({ kind: d.phase !== 'lobby' ? 'started' : 'full', to: m.from });
        return;
      }
      if (m.to === R.id && a?.kind === 'join' && a.match === d.match) {
        const res = Party.joined(d, m.from, a.animal, a.nick, a.key, a.pic);
        if (res === 'ok') {
          peers.set(m.from, Date.now());
          changed();
          return;
        }
        send({ kind: res, to: m.from });
      }
      if (m.ack !== d.rev || d.players.length === 1) sendState();
      return;
    }
    peers.set(m.from, Date.now());
    let updated = false;
    if (guest.away) {
      guest.away = false;
      d.rev++;
      updated = true;
    }
    if (a && m.to === R.id) {
      if (a.kind === 'forget' && guest.pic && d.phase === 'lobby') {
        guest.pic = false;
        d.rev++;
        updated = true;
      } else if (Party.apply(d, guest.id, a, R.deck)) updated = true;
    }
    if (updated) changed();
    else if (m.ack !== d.rev || a) sendState();
  }
  function processHost(m) {
    if (R.other && m.from !== R.other) return;
    const reasons = {
      full: [tr('Je plno'), tr('V místnosti už hraje deset lidí.')],
      started: [tr('Hra už běží'), tr('Připoj se v čekárně další hry.')],
      removed: [tr('Už nejsi ve hře'), tr('Zakladatel tě odebral z místnosti.')],
      bye: [tr('Hra skončila'), tr('Zakladatel opustil místnost.')],
    };
    if (
      Object.hasOwnProperty.call(reasons, m.kind) &&
      (m.to === R.id || (m.kind === 'bye' && R.other === m.from))
    )
      return endNotice(...reasons[m.kind]);
    if (['taken', 'invalid'].includes(m.kind) && m.to === R.id && R.pending?.kind === 'join') {
      R.pending = null;
      requestError = tr('Zvířátko už má jiný hráč. Vyber prosím jiné.');
      update();
      persist();
      return;
    }
    if (
      m.kind !== 'state' ||
      !Party.valid(m.data, topics.length, questions.length) ||
      m.from !== m.data.players[0].id
    )
      return;
    if (Mundo.redirect(m.data.mundo, R.pin)) return;
    const prev = R.data,
      d = m.data;
    lastHeard = Date.now();
    if (prev && d.rev < prev.rev) return;
    if (d.phase === 'ask' && d.sec) R.endsAt = lastHeard + (Number(d.left) || 0);
    R.other = m.from;
    const was = self();
    if (!prev || d.rev !== prev.rev) activity = lastHeard;
    R.data = d;
    const me = self(),
      pending = R.pending;
    if (was && !me) return endNotice(tr('Už nejsi ve hře'), tr('Tvoje místo je teď volné.'));
    if (me && me.key !== R.pub) return endNotice(tr('Jiná karta'), tr('Vrať se do původní karty hry.'));
    if (pending) {
      if (pending.kind === 'join') {
        if (me || pending.match !== d.match) R.pending = null;
      } else if (
        !me ||
        pending.match !== d.match ||
        pending.phase !== d.phase ||
        pending.round !== d.round ||
        (pending.kind === 'pick' && me.pick !== -1) ||
        (pending.kind === 'next' && me.ready) ||
        (pending.kind === 'forget' && !me.pic)
      )
        R.pending = null;
    }
    if (me && !was) {
      picture = null;
      requestError = '';
    }
    if (!me && busy(chosen) && page === 'choose' && !pending)
      requestError = tr('Někdo si mezitím vybral stejné zvířátko.');
    update();
  }
  async function receive(msg, l) {
    if (l !== link || !R || !address || closing || msg.retained) return;
    const mailbox = msg.destinationName === address.path + 'img' + R.id;
    let m;
    try {
      const bytes = new Uint8Array(msg.payloadBytes);
      if (bytes.length < 30 || bytes.length > (mailbox ? 33000 : 7000)) return;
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
    if (mailbox) {
      if (R.data) imageMessage(m);
      return;
    }
    if (isHost()) processGuest(m);
    else processHost(m);
  }
  async function begin(record) {
    if (!window.Paho || !window.crypto?.subtle)
      return endNotice(tr('Připojení není dostupné'), tr('Otevři hru v běžném prohlížeči přes HTTPS.'));
    R = record;
    Nespi.hold(true);
    activity = Date.now();
    myPick = R.myPick || null;
    if (isHost()) {
      chosen = R.chosen;
      level = R.level;
      topic = R.topic;
      count = R.count;
      seconds = R.sec || 0;
      // Give a returning host a full clock instead of closing the question at once.
      R.clock = null;
      if (R.data) startClock();
    }
    if (R.data && !self()) {
      chosen = R.chosen ?? 1;
      nick = R.draft || '';
      picture = R.picture;
    }
    update();
    try {
      const [a, k] = await Promise.all([keys(record.pin), initDevice(record)]);
      if (R !== record) return;
      address = a;
      deviceKey = k;
      if (isHost()) {
        if (!R.data)
          R.data = Party.create(R.id, R.chosen, R.draft, R.topic, R.count, R.pub, !!R.picture, R.level, R.sec);
        R.data.players.forEach((p) => peers.set(p.id, Date.now()));
      }
      persist();
      connect();
    } catch {
      if (R === record) endNotice(tr('Spojení se nezdařilo'), tr('Obnov stránku a zkus to znovu.'));
    }
  }
  function enter(me, pin) {
    if (R || !validPin.test(pin)) return;
    if (me === 1 && tvPin(pin)) {
      location.href = './hlasuj.html' + Mundo.suffix + '#' + pin;
      return;
    }
    const known = me === 1 && lastRoom();
    if (known && known.pin === pin) return begin({ ...known, pending: null });
    if (me === 1) {
      chosen = 1;
      nick = '';
      picture = null;
    }
    begin({
      me,
      pin,
      topic,
      count,
      level,
      sec: seconds,
      id: randomId(),
      other: null,
      pending: null,
      data: null,
      chosen,
      draft: Party.nickname(nick),
      picture,
    });
  }
  function register() {
    if (!R || !available() || R.pending || self() || busy(chosen)) return;
    requestError = '';
    R.chosen = chosen;
    R.draft = Party.nickname(nick);
    R.picture = picture;
    R.pending = {
      kind: 'join',
      match: R.data.match,
      animal: chosen,
      nick: R.draft,
      key: R.pub,
      pic: !!picture,
    };
    changed();
  }
  function clearRoom() {
    // Leaving a form must not forget a room that is still open elsewhere.
    const kept = R ? null : read(BACK, null);
    clearTimeout(timeoutHandle);
    timeoutHandle = 0;
    closeLink();
    Selfie.cancel();
    deviceKey = address = R = picture = myPick = null;
    peers.clear();
    tiles.clear();
    requested.clear();
    delivered.clear();
    pairKeys.clear();
    failures = lastSent = lastHeard = joinedAt = chosen = 0;
    renderKey = nick = requestError = '';
    closing = false;
    play(null);
    save(KEY, null, true);
    save(BACK, kept);
    Nespi.hold(false);
    status();
    pendingDialog = null;
    if (bigView.open) bigView.close();
    byId('bigPlayer').replaceChildren();
    if (dialog.open) dialog.close();
    dialog.replaceChildren();
  }
  function endNotice(title, body) {
    clearRoom();
    notice(title, body);
  }
  async function leave() {
    if (closing) return;
    closing = true;
    if (R && connected && (isHost() || self() || R.pending?.kind === 'join')) await send({ kind: 'bye' });
    clearRoom();
    home();
  }
  function confirmAction(kind, title, sub, id) {
    pendingDialog = { kind, id, phase: R.data.phase };
    dialog.innerHTML =
      '<h2>' +
      title +
      '</h2><p>' +
      sub +
      ('</p><form method="dialog"><button autofocus value="no">' + tr('Zpět') + '</button><button value="yes">' + tr('Potvrdit') + '</button></form>');
    dialog.returnValue = '';
    dialog.showModal();
  }
  function showRanks() {
    pendingDialog = 'ranks';
    dialog.dataset.round = String(R.data.round);
    dialog.innerHTML =
      ('<h2>' + tr('Pořadí') + '</h2>') +
      ranking(R.data, true) +
      ('<form method="dialog"><button value="no">' + tr('Zpět do hry') + '</button></form>');
    if (!dialog.open) {
      dialog.returnValue = '';
      dialog.showModal();
    }
  }
  dialog.onclose = () => {
    const a = pendingDialog;
    pendingDialog = null;
    if (!R || !a || dialog.returnValue !== 'yes' || a.phase !== R.data?.phase) return;
    if (a.kind === 'leave') leave();
    else if (a.kind === 'remove' && isHost()) drop(a.id, 'removed');
    else if (a.kind === 'close' || a.kind === 'force') act(a.kind);
  };
  function goBack() {
    if (!R) {
      if (page === 'home') location.href = './';
      else {
        clearRoom();
        home();
      }
      return;
    }
    if (!self() || page === 'end' || (isHost() && R.data.players.length === 1)) return leave();
    confirmAction(
      'leave',
      tr('Odejít ze hry?'),
      isHost() ? tr('Jako zakladatel tím ukončíš hru všem.') : tr('Tvoje místo se uvolní.')
    );
  }
  back.onclick = (e) => {
    e.preventDefault();
    goBack();
  };
  screen.onclick = (e) => {
    const btn = e.target.closest('button[data-go]');
    if (!btn || btn.disabled || closing) return;
    const k = btn.dataset.go;
    if (k === 'world') return location.assign('./mundo.html');
    if (k === 'tv') return location.assign('./tv.html?mix=es');
    if (k === 'home') return home();
    if (k === 'return') {
      const r = lastRoom();
      return r ? begin({ ...r, pending: null }) : home();
    }
    if (k === 'create') return playerForm(true);
    if (k === 'album') return album();
    if (k.startsWith('mood')) return expression(+k.slice(4));
    if (k.startsWith('wear')) {
      chosen = +k.slice(4);
      return playerForm(true);
    }
    if (k.startsWith('animal')) {
      chosen = Number(k.slice(6));
      requestError = '';
      playerForm(!R);
      return;
    }
    if (k === 'camera' || k === 'gallery') return profilePhoto(k);
    if (k === 'clear') {
      picture = null;
      if (R) {
        R.picture = null;
        persist();
      }
      requestError = '';
      playerForm(!R);
      return;
    }
    if (k === 'make') return enter(0, newPin());
    if (k === 'join') return register();
    if (k === 'share') return share();
    if (k === 'retry') {
      failures = 0;
      joinedAt = Date.now();
      connect();
      update();
      return;
    }
    if (k === 'change') {
      clearRoom();
      home();
      byId('pin')?.focus();
      return;
    }
    if (k === 'start' && isHost()) return start();
    if (k === 'next' || k === 'rematch' || k === 'tie' || k === 'forget') return act(k);
    if (k === 'ranks') return showRanks();
    if (k.startsWith('remove') && isHost()) {
      const who = Party.find(R.data, k.slice(6));
      if (who) confirmAction('remove', tr('Odebrat hráče?'), label(who) + (' ' + tr('opustí místnost.')), who.id);
      return;
    }
    if (k === 'force' || k === 'close')
      return confirmAction(
        k,
        tr('Pokračovat?'),
        k === 'force'
          ? tr('Druhý hráč ještě nepotvrdil pokračování.')
          : tr('Kdo neodpověděl, za tuhle otázku bod nedostane.')
      );
    if (/^pick[0-3]$/.test(k)) act('pick', Number(k[4]));
    if (k === 'leave') leave();
  };
  window.addEventListener('keydown', (e) => {
    if (
      dialog.open ||
      bigView.open ||
      byId('photoBox').open ||
      e.repeat ||
      e.target.tagName === 'INPUT' ||
      e.target.tagName === 'SELECT'
    )
      return;
    if (e.key === 'Escape') {
      e.preventDefault();
      goBack();
    }
    if (page === 'play' && /^[1-4]$/.test(e.key))
      screen.querySelector('[data-go="pick' + (+e.key - 1) + '"]')?.click();
  });
  setInterval(() => {
    if (!R || closing) return;
    const now = Date.now();
    if (now - activity > (R.data?.phase === 'lobby' || !R.data ? 12 : 45) * 60000)
      return endNotice(tr('Hra vypršela'), tr('Po delší nečinnosti se místnost zavřela.'));
    if (connected && isHost()) {
      const d = R.data;
      let changedStatus = false;
      for (const p of d.players.slice(1)) {
        const missing = now - (peers.get(p.id) || 0);
        if (d.phase === 'lobby' && missing > 95000) {
          drop(p.id, 'removed');
          continue;
        }
        if (p.away !== (missing > 10000)) {
          p.away = !p.away;
          d.rev++;
          changedStatus = true;
        }
      }
      if (changedStatus) {
        Party.settle(d, R.deck);
        changed();
      }
      if (d.phase === 'ask' && d.sec && now >= R.endsAt) {
        Party.expire(d);
        changed();
      }
      if (now - lastSent > 5200 && d.players.length > 1) sendState(true);
    } else if (connected) {
      if (now - lastSent > (R.pending ? 1700 : R.data ? 3000 : 2300)) sendState(true);
      if (R.other && now - Math.max(lastHeard, joinedAt) > 38000) connect();
    }
    countdown();
    update();
  }, 550);
  function wake() {
    if (!R || closing || !address) return;
    if (
      !connected ||
      !link?.isConnected() ||
      (!isHost() && Date.now() - Math.max(joinedAt, lastHeard) > 23000)
    )
      connect();
    else sendState(true);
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
  Mundo.setup(() => {
    soundBtn();
    const before = page;
    const digits = byId('pin') && byId('pin').value;
    page = promptKey = renderKey = '';
    if (R) update();
    else if (before === 'setup') playerForm(true);
    else if (before === 'album') album();
    else {
      home();
      if (digits) { byId('pin').value = digits; byId('pin').oninput(); }
    }
  });
  soundBtn();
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
  else {
    save(KEY, null, true);
    if (pin === 'avatary') album();
    else home();
  }
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol))
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});
})();
