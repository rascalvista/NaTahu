'use strict';
// The TV owns the room: questions, clock, scores and the order of play. Phones only vote.
// Keep the syntax within ES2018 (webOS 5 has Chromium 68).
(() => {
  const agent = navigator.userAgent;
  const isTV = /web[o0]s|smart-?tv|netcast|hbbtv|googletv|android tv|bravia|aft[a-z]+ build/i.test(agent);
  if (isTV) document.documentElement.classList.add('tv');
  const stage = document.getElementById('stage');
  const $ = (s) => stage.querySelector(s),
    all = (s) => Array.from(stage.querySelectorAll(s));
  const text = (s) =>
    String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const KEY = 'nt.tv',
    HOUR = 3600000;
  function read(k, d) {
    try {
      const v = JSON.parse(localStorage.getItem(k));
      return v === null ? d : v;
    } catch (e) {
      return d;
    }
  }
  function write(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
      return true;
    } catch (e) {
      return false;
    }
  }
  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /* ---------- Questions ---------- */
  const norm = (s) => String(s).trim().toLowerCase().replace(/\s+/g, ' ');
  let custom = read('nt.custom', []);
  if (!Array.isArray(custom)) custom = [];
  let bank = [];
  function mergeBank() {
    const map = new Map();
    questions.concat(custom).forEach((q) => map.set(norm(q[1]), q));
    bank = Array.from(map.values());
  }
  mergeBank();
  function pool(topic, level) {
    return (topic === ':own' ? custom : bank).filter(
      (q) =>
        Difficulty.matches(q, level) &&
        (topic === '*' || topic === ':own' || (topic === ':kids' ? q[6] === '1' : q[0] === topic))
    );
  }
  function topics(level) {
    const count = new Map();
    pool('*', level).forEach((q) => count.set(q[0], (count.get(q[0]) || 0) + 1));
    const list = [['*', 'Všechna témata', pool('*', level).length]];
    if (!level) list.push([':kids', 'Rodinný mix', pool(':kids', level).length]);
    if (custom.length) list.push([':own', 'Vlastní otázky', pool(':own', level).length]);
    count.forEach((v, k) => list.push([k, k, v]));
    return list;
  }
  function topicName(set) {
    const t = topics(set.level).find((v) => v[0] === set.topic);
    return t ? t[1] : 'Všechna témata';
  }
  // Unseen questions first, then those played longest ago. Topics take turns.
  function deal(n, set, used) {
    const seen = read('natahu1', []);
    const age = new Map((Array.isArray(seen) ? seen : []).map((s, i) => [norm(s), i]));
    const skip = new Set(used.map((q) => norm(q.q)));
    const list = shuffle(pool(set.topic, set.level).filter((q) => !skip.has(norm(q[1]))));
    const when = (q) => (age.has(norm(q[1])) ? age.get(norm(q[1])) : -1);
    list.sort((a, b) => when(a) - when(b));
    const out = [],
      lap = new Set();
    while (out.length < n && list.length) {
      let i = list.findIndex((q) => when(q) === when(list[0]) && !lap.has(q[0]));
      if (i < 0) {
        lap.clear();
        i = 0;
      }
      const q = list.splice(i, 1)[0];
      lap.add(q[0]);
      const order = shuffle([0, 1, 2, 3]);
      out.push({ cat: q[0], q: q[1], opts: order.map((k) => q[2 + k]), ok: order.indexOf(0), why: q[7] || '' });
    }
    return out;
  }
  function markSeen(q) {
    const seen = read('natahu1', []);
    write('natahu1', (Array.isArray(seen) ? seen : []).filter((s) => norm(s) !== norm(q)).concat(q));
  }

  /* ---------- Sound ---------- */
  // webOS has one media player. Mix short effects through Web Audio so
  // a correct answer cannot interrupt the full-screen video or its music.
  let sound = read('nt.sound', 'yes') === 'yes', audio = null, effect = null;
  const clips = {};
  function unlockAudio() {
    try {
      if (!audio) {
        audio = new (window.AudioContext || window.webkitAudioContext)();
        ['go', 'final', 'right', 'wrong'].forEach((k) => {
          fetch('audio/' + k + '.mp3')
            .then((r) => r.arrayBuffer())
            .then((bytes) => audio.decodeAudioData(bytes, (buf) => { clips[k] = buf; }, () => {}))
            .catch(() => {});
        });
      }
      if (audio.state === 'suspended') audio.resume().catch(() => {});
    } catch (e) {}
  }
  function quiet() {
    if (effect) effect.stop();
    effect = null;
  }
  function play(k) {
    quiet();
    if (!sound) return;
    if (!audio || !clips[k]) return blip(k === 'wrong' ? 220 : 660, 0.18);
    const src = audio.createBufferSource(), gain = audio.createGain();
    src.buffer = clips[k];
    gain.gain.value = 0.64;
    src.connect(gain);
    gain.connect(audio.destination);
    src.start();
    effect = src;
  }
  function blip(freq, len) {
    if (!sound) return;
    try {
      if (!audio) unlockAudio();
      if (!audio || audio.state !== 'running') return;
      const o = audio.createOscillator(),
        g = audio.createGain(),
        t = audio.currentTime;
      o.type = 'triangle';
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + (len || 0.12));
      o.connect(g);
      g.connect(audio.destination);
      o.start(t);
      o.stop(t + (len || 0.12));
    } catch (e) {}
  }

  // The spinning record is part of the 16:9 video. Its AAC track supplies
  // the music. Only open a standalone MP3 when there is no video player.
  let video = null, videoFailed = false, lounge = null,
    music = read('nt.tv.music', true), blocked = false, attempt = 0,
    checkedAt = 0, lastPosition = -1;
  const wantsVideo = () => !videoFailed && read('nt.tv.video', isTV || !Nespi.supported ? 'yes' : 'no') === 'yes';
  const musicLabel = () => music && !blocked ? 'Vypnout hudbu' : 'Zapnout hudbu';
  function updateMusic() {
    const label = $('[data-act="music"] span');
    if (label) label.textContent = musicLabel();
  }
  function soundtrack() {
    updateMusic();
    if (!d || document.hidden) return;
    const audible = music && !blocked && overlay !== 'quit';
    if (!video && !audible) {
      if (lounge) lounge.pause();
      return;
    }
    if (!video && !lounge) {
      lounge = new Audio('audio/lounge.mp3');
      lounge.loop = true;
      lounge.volume = 0.7;
    }
    const media = video || lounge;
    if (!media.paused && media.muted === !audible) return;
    const id = ++attempt;
    media.muted = !audible;
    const pending = media.play();
    if (pending) pending.catch((err) => {
      if (id !== attempt || document.hidden || !audible || err.name === 'AbortError') return;
      // The remote must unlock sound, but a muted movie can already run.
      blocked = true;
      updateMusic();
      if (video) soundtrack();
    });
  }
  function stopVideo() {
    if (!video) return;
    ++attempt;
    const old = video;
    video = null;
    document.documentElement.classList.remove('movie');
    old.pause();
    old.removeAttribute('src');
    old.load();
    old.remove();
  }
  function calm() {
    Nespi.hold(true);
    if (!wantsVideo()) {
      stopVideo();
      return soundtrack();
    }
    if (!video) {
      if (lounge) {
        lounge.pause();
        lounge.removeAttribute('src');
        lounge.load();
        lounge = null;
      }
      const v = document.createElement('video');
      video = v;
      v.loop = true;
      v.setAttribute('playsinline', '');
      v.setAttribute('webkit-playsinline', '');
      v.disablePictureInPicture = true;
      v.volume = 0.55;
      const fallback = () => {
        if (video !== v) return;
        videoFailed = true;
        stopVideo();
        soundtrack();
      };
      v.addEventListener('webkitbeginfullscreen', fallback);
      v.addEventListener('error', fallback);
      v.addEventListener('playing', () => {
        if (video === v) document.documentElement.classList.add('movie');
      });
      v.src = 'klid.mp4?v=143';
      document.getElementById('calm').appendChild(v);
      checkedAt = Date.now();
      lastPosition = -1;
    }
    soundtrack();
  }
  function keepPlaying() {
    if (!video || document.hidden || Date.now() - checkedAt < 4000) return;
    checkedAt = Date.now();
    // Some webOS players remain "playing" but stop advancing after sleep.
    if (video.currentTime === lastPosition && video.readyState >= 2) {
      video.pause();
      video.currentTime = 0;
    }
    lastPosition = video.currentTime;
    if (video.paused) soundtrack();
  }
  function unlock(e) {
    unlockAudio();
    if (e.target.closest && e.target.closest('[data-act="music"]')) return;
    if (blocked || (video && video.paused)) {
      blocked = false;
      soundtrack();
    }
  }
  document.addEventListener('keydown', unlock, true);
  document.addEventListener('click', unlock, true);

  /* ---------- Room ---------- */
  let room = null, // { pin, id, jwk, pub, d, savedAt }
    d = null,
    secret = null,
    link = null;
  const heard = new Map(),
    tiles = new Map(),
    asked = new Map();
  let bankIn = null;
  let sendTimer = 0,
    lastSent = 0,
    lastUse = Date.now();
  const label = (p) => p.nick || animals[p.animal];
  const live = () => d.players.filter((p) => !p.away);
  const online = () => !!link && link.connected();

  function persist() {
    if (!room) return;
    room.savedAt = Date.now();
    write(KEY, room);
  }
  function lobbyInfo() {
    const list = d.phase === 'lobby' ? topics(d.set.level) : [];
    return {
      pub: room.pub,
      paused: stopped(),
      set: d.phase === 'lobby' ? Object.assign({ topics: list, own: custom.length }, d.set) : undefined,
      have: d.phase === 'lobby' ? pool(d.set.topic, d.set.level).length : undefined,
    };
  }
  function sendState(now) {
    if (!now) {
      if (!sendTimer)
        sendTimer = setTimeout(() => {
          sendTimer = 0;
          sendState(true);
        }, 110);
      return;
    }
    clearTimeout(sendTimer);
    sendTimer = 0;
    if (!online()) return;
    lastSent = Date.now();
    link.send({ kind: 'state', data: TvHra.snapshot(d, lobbyInfo()) }, '1');
  }
  function changed() {
    const startingGrace = !d.grace && d.phase === 'ask' && TvHra.allIn(d);
    TvHra.syncGrace(d);
    d.rev++;
    lastUse = Date.now();
    persist();
    sendState(startingGrace);
    paint();
  }
  async function openRoom(saved) {
    if (!Spojeni.ready()) return fatal('Tenhle prohlížeč neumí šifrované spojení. Zkuste jiný, nebo hru otevřete přes HTTPS.');
    room = saved || {
      pin: Spojeni.newPin(),
      id: Spojeni.randomId(),
      jwk: null,
      pub: '',
      d: TvHra.create(cleanSet(read('nt.tv.set', {}))),
    };
    d = room.d;
    heard.clear();
    tiles.clear();
    asked.clear();
    // A returning TV gives everyone a moment to say hello again.
    d.players.forEach((p) => heard.set(p.id, Date.now()));
    view = '';
    paint();
    try {
      const device = await Spojeni.device(room.jwk);
      room.jwk = device.jwk;
      room.pub = device.pub;
      secret = device.secret;
    } catch (e) {
      return fatal('Šifrování v tomhle prohlížeči nefunguje.');
    }
    persist();
    link = Spojeni.open(room.pin, room.id, '0', receive, () => {
      lastTick = performance.now();
      if (online()) sendState(true);
      paint();
    });
  }
  function closeRoom() {
    if (link) {
      const old = link;
      Promise.resolve(old.send({ kind: 'bye' }, '1')).then(() => setTimeout(old.close, 250));
    }
    link = room = d = null;
    write(KEY, null);
  }
  function cleanSet(s) {
    const set = { n: 10, level: 0, topic: '*', sec: 20 };
    if (s && TvHra.LENGTHS.includes(s.n)) set.n = s.n;
    if (s && TvHra.LIMITS.includes(s.sec)) set.sec = s.sec;
    if (s && Difficulty.valid(s.level)) set.level = s.level;
    if (s && topics(set.level).some((t) => t[0] === s.topic)) set.topic = s.topic;
    return set;
  }
  const enough = () => pool(d.set.topic, d.set.level).length >= d.set.n;

  function command(kind, value) {
    if (kind === 'start' && d.phase === 'lobby' && enough()) {
      if (!TvHra.start(d, deal(d.set.n, d.set, []))) return;
      write('nt.tv.set', d.set);
      markSeen(TvHra.item(d).q);
      overlay = view = '';
      play('go');
    } else if (kind === 'close' && d.phase === 'ask') {
      TvHra.lock(d);
    } else if (kind === 'next' && d.phase === 'reveal') {
      TvHra.next(d);
      quiet();
      if (d.phase === 'end') play('final');
      else markSeen(TvHra.item(d).q);
    } else if (kind === 'tie' && TvHra.tied(d)) {
      let extra = deal(1, d.set, d.deck)[0];
      if (!extra) extra = deal(1, Object.assign({}, d.set, { topic: '*' }), d.deck)[0];
      if (!TvHra.tie(d, extra)) return;
      markSeen(extra.q);
      play('go');
    } else if (kind === 'again' && d.phase === 'end') {
      quiet();
      TvHra.lobby(d);
    } else if (kind === 'opts' && d.phase === 'lobby') {
      const next = cleanSet(Object.assign({}, d.set, value));
      if (JSON.stringify(next) === JSON.stringify(d.set)) return;
      d.set = next;
      write('nt.tv.set', next);
    } else return;
    if (d.phase === 'ask') lastTick = performance.now();
    changed();
  }

  /* ---------- Phones ---------- */
  function receive(m) {
    if (!d) return;
    if (m.kind === 'tile') return tileIn(m);
    if (m.kind === 'bank') return bankPart(m);
    if (m.kind === 'bye') {
      if (TvHra.remove(d, m.from)) {
        tiles.delete(m.from);
        changed();
      }
      return;
    }
    if (m.kind !== 'hi') return;
    const a = m.act && typeof m.act === 'object' ? m.act : null;
    let p = TvHra.find(d, m.from);
    if (!p) {
      if (a && (a.kind === 'join' || a.kind === 'claim')) {
        const res = TvHra[a.kind](d, m.from, a);
        if (res === 'ok') {
          heard.set(m.from, Date.now());
          fresh = m.from;
          blip(660, 0.18);
          return changed();
        }
        link.send({ kind: 'no', to: m.from, why: res }, '1');
      }
      // Even the first phone, still choosing a photo, needs a heartbeat.
      if (m.rev !== d.rev || a || Date.now() - lastSent > 2000) sendState();
      return;
    }
    heard.set(p.id, Date.now());
    const back = TvHra.away(d, p.id, false);
    if (a && Number.isSafeInteger(a.seq) && a.seq > p.seq) {
      p.seq = a.seq;
      act(p, a);
      return changed();
    }
    if (back) changed();
    else if (a || m.rev !== d.rev) sendState();
  }
  function act(p, a) {
    if (d.phase !== 'lobby' && (stopped() || a.epoch !== (d.epoch || 0))) return;
    if (a.at !== d.match + '/' + d.round + '/' + d.phase) return;
    if (a.kind === 'close' && (d.grace || p.pick < 0)) return;
    if (a.kind === 'vote') {
      const first = p.pick < 0;
      if (TvHra.vote(d, p.id, a.value)) {
        p.accepted = a.seq;
        if (first) blip(440 + 40 * d.players.filter((x) => x.pick >= 0).length);
      }
    } else if (d.cap === p.id) {
      if (a.kind === 'drop' && a.value !== p.id && d.phase === 'lobby') {
        if (TvHra.remove(d, a.value)) link.send({ kind: 'no', to: String(a.value), why: 'removed' }, '1');
      } else command(a.kind, a.value);
    }
  }
  function wantTiles() {
    if (!online()) return;
    d.players.forEach((p) => {
      if (!p.pic || p.away || tiles.has(p.id) || Date.now() - (asked.get(p.id) || 0) < 4000) return;
      asked.set(p.id, Date.now());
      link.send({ kind: 'want', to: p.id }, '1');
    });
  }
  async function tileIn(m) {
    const p = TvHra.find(d, m.from);
    if (!p || !p.pic || tiles.has(p.id) || typeof m.bytes !== 'string') return;
    try {
      const jpeg = await Spojeni.unseal(secret, p.key, m);
      if (jpeg[0] !== 255 || jpeg[1] !== 216 || jpeg.length > 24000) return;
      const url = 'data:image/jpeg;base64,' + Spojeni.b64(jpeg);
      const img = new Image();
      img.onload = () => {
        if (!d || img.naturalWidth !== 180 || img.naturalHeight !== 180 || !TvHra.find(d, p.id)) return;
        tiles.set(p.id, url);
        all('[data-face="' + p.id + '"]').forEach((el) => setFace(el, p, el.dataset.mood || ''));
      };
      img.src = url;
    } catch (e) {}
  }
  // The captain can send the custom questions stored on the phone. A TV has no file picker.
  function validRow(r) {
    return (
      Array.isArray(r) &&
      r.length === 10 &&
      r.every((v, i) => typeof v === 'string' && v.length <= [28, 155, 40, 40, 40, 40, 1, 190, 1, 1][i]) &&
      r.slice(0, 6).every((v) => v.trim()) &&
      new Set(r.slice(2, 6).map(norm)).size === 4 &&
      !['*', ':own', ':kids'].includes(r[0]) &&
      /^[01]$/.test(r[6]) &&
      /^[1-4]$/.test(r[8]) &&
      /^[01]$/.test(r[9])
    );
  }
  function bankPart(m) {
    if (d.cap !== m.from || d.phase !== 'lobby' || !Array.isArray(m.rows)) return;
    if (!(m.of > 0 && m.of <= 60 && m.i >= 0 && m.i < m.of)) return;
    if (!bankIn || bankIn.id !== m.id) bankIn = { id: m.id, parts: [], done: false };
    bankIn.parts[m.i] = m.rows.filter(validRow);
    link.send({ kind: 'bankok', to: m.from, id: m.id, i: m.i }, '1');
    if (bankIn.done || Array.from({ length: m.of }).some((_, i) => !bankIn.parts[i])) return;
    bankIn.done = true;
    const map = new Map(custom.map((q) => [norm(q[1]), q]));
    bankIn.parts.forEach((rows) => rows.forEach((q) => map.set(norm(q[1]), q)));
    custom = Array.from(map.values());
    write('nt.custom', custom);
    mergeBank();
    if (pool(':own', d.set.level).length) d.set.topic = ':own';
    changed();
  }

  /* ---------- Clock ---------- */
  let lastTick = performance.now(),
    lastSecond = -1;
  const stopped = () => !!d && (!online() || !!overlay || !live().length || document.hidden);
  setInterval(() => {
    // A sleeping browser skips ticks. Count only the time the game was on the screen.
    const t = performance.now(),
      gap = t - lastTick;
    lastTick = t;
    if (view === 'test') testTick(gap);
    if (!d) return;
    keepPlaying();
    const now = Date.now();
    if (gap > 4000 && !document.hidden) {
      resume(true);
      return;
    }
    let moved = false;
    if (!document.hidden && online() && now - link.since > 10000)
      d.players.forEach((p) => {
        if (now - (heard.get(p.id) || 0) > 10000) moved = TvHra.away(d, p.id, true) || moved;
      });
    const wasCounting = !!d.grace;
    if (!stopped() && TvHra.tick(d, gap)) {
      moved = true;
      if (d.phase === 'reveal') play(d.players.some((p) => p.pick === TvHra.item(d).ok) ? 'right' : 'wrong');
      else quiet();
    }
    if (moved || wasCounting !== !!d.grace) changed();
    else if (now - lastSent > (d.grace ? 850 : 4600) && d.players.length) sendState(true);
    if (d.phase === 'ask' && Math.floor(t / 2000) !== Math.floor((t - gap) / 2000)) persist();
    wantTiles();
    clockTick();
    banner();
    if (!document.hidden && now - lastUse > 3 * HOUR) {
      closeRoom();
      location.href = './';
    }
  }, 200);

  /* ---------- Drawing ---------- */
  let view = '',
    overlay = '', // settings, pause, quit
    fresh = '',
    boardKey = '',
    couldStart = false,
    order = [];
  const HINT = '<span><b class="key">↑ ↓ ← →</b> Výběr</span><span><b class="key">OK</b> Potvrdit</span>';
  function btn(a, html, cls, off) {
    return (
      '<button type="button" class="' +
      (cls || 'action slant') +
      '" data-act="' +
      a +
      '"' +
      (off ? ' disabled' : '') +
      '><span>' +
      html +
      '</span></button>'
    );
  }
  const soundBtn = () => btn('sound', icon(sound ? 'sound' : 'silent'), 'round');
  const fullBtn = () => (!isTV && document.documentElement.requestFullscreen ? btn('full', icon('full'), 'round') : '');
  const top = (left) => '<header>' + left + '<div class="tools">' + btn('music', musicLabel(), 'text') + soundBtn() + fullBtn() + '</div></header>';
  const foot = (right) => '<footer class="foot"><div class="keys">' + HINT + '</div><div>' + (right || '') + '</div></footer>';
  function setFace(el, p, mood) {
    el.dataset.mood = mood;
    el.innerHTML = Selfie.icon(p.animal, tiles.get(p.id), mood);
    // The round photo keeps its ratio by padding, old browsers have no aspect-ratio.
    const hole = el.querySelector('.portrait');
    if (hole) hole.style.paddingTop = hole.style.width;
  }
  const pic = (p) => '<span class="pic" data-face="' + p.id + '"></span>';
  function faces(mood) {
    all('[data-face]').forEach((el) => {
      const p = TvHra.find(d, el.dataset.face);
      if (p && !el.firstChild) setFace(el, p, mood ? mood(p) : '');
    });
  }
  const at = (a) => $('[data-act="' + a + '"]');
  const controls = () => all('button:not(:disabled)');
  function aim(el) {
    if (el) el.focus();
  }
  function show(name, html, cls, focus, force) {
    const before = !force && view === name && document.activeElement && document.activeElement.dataset.act;
    view = name;
    stage.className = cls || name;
    stage.innerHTML = html + '<div id="banner" hidden></div>';
    fit();
    aim((before && at(before)) || at(focus) || controls()[0]);
    banner();
  }
  function banner() {
    const el = document.getElementById('banner');
    if (!el || !d) return;
    let msg = '';
    if (view === 'test') msg = '';
    else if (!online()) msg = link && link.failures ? 'Bez internetu. Zkouším to znovu…' : 'Připojuji místnost…';
    else if (d.phase !== 'lobby' && !overlay && !live().length) msg = 'Žádný telefon není připojený. Hra čeká.';
    el.hidden = !msg;
    if (el.textContent !== msg) el.textContent = msg;
  }
  function size() {
    const v = document.documentElement;
    // During wake-up the TV can briefly report a zero-size viewport.
    if (!v.clientWidth || !v.clientHeight) return;
    stage.style.fontSize = Math.min(v.clientWidth / 100, v.clientHeight / 56.25) + 'px';
    fit();
  }
  function shrink(el, maxH, min) {
    let f = parseFloat(getComputedStyle(el).fontSize),
      n = 0;
    while ((el.getBoundingClientRect().height > maxH + 0.7 || el.scrollWidth > el.clientWidth + 1) && f > min && n++ < 26) {
      f = Math.max(min, f * 0.94);
      el.style.fontSize = f + 'px';
    }
    if (el.scrollWidth > el.clientWidth + 1) el.style.overflowWrap = 'anywhere';
  }
  function fit() {
    const unit = parseFloat(stage.style.fontSize) || 10;
    all('.board .prompt h2').forEach((el) => {
      el.style.fontSize = '';
      shrink(el, unit * 12.4, unit * 2.4);
    });
    let least = Infinity;
    const words = all('.board .card .word');
    words.forEach((el) => {
      el.style.fontSize = '';
      shrink(el, unit * 7, unit * 1.9);
      least = Math.min(least, parseFloat(getComputedStyle(el).fontSize));
    });
    words.forEach((el) => (el.style.fontSize = least + 'px'));
    all('.finale h2').forEach((el) => {
      el.style.fontSize = '';
      shrink(el, unit * 11, unit * 2.6);
    });
  }
  const together = (list) => list.map(label).join(', ').replace(/, ([^,]*)$/, ' a $1');
  function plural(n, one, few, many) {
    return n + ' ' + (n === 1 ? one : n >= 2 && n <= 4 ? few : many);
  }

  function paint() {
    soundtrack();
    if (!d || view === 'test') return;
    if (overlay === 'settings' && d.phase !== 'lobby') overlay = '';
    if (overlay === 'settings') return settings();
    if (overlay === 'pause' || overlay === 'quit') return;
    if (d.phase === 'lobby') return lobby();
    if (d.phase === 'end') return finale();
    board();
  }

  function qr(url) {
    const code = qrcode(0, 'M');
    code.addData(url);
    code.make();
    const n = code.getModuleCount();
    let path = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (code.isDark(y, x)) path += 'M' + x + ' ' + y + 'h1v1h-1Z';
    return (
      '<svg class="qr" role="img" aria-label="QR kód pro připojení" viewBox="-3 -3 ' +
      (n + 6) +
      ' ' +
      (n + 6) +
      '" shape-rendering="crispEdges"><path fill="#27033f" d="' +
      path +
      '"/></svg>'
    );
  }
  const spaced = (pin) => pin.slice(0, 3) + ' ' + pin.slice(3);
  const setLine = () =>
    plural(d.set.n, 'otázka', 'otázky', 'otázek') +
    ' · ' +
    topicName(d.set) +
    ' · ' +
    Difficulty.labels[d.set.level] +
    ' · ' +
    (d.set.sec ? d.set.sec + ' s' : 'bez limitu');
  let qrCache = { pin: '', svg: '' };
  function lobby() {
    if (qrCache.pin !== room.pin)
      qrCache = { pin: room.pin, svg: qr(location.href.split(/[?#]/)[0].replace(/[^/]*$/, '') + 'hlasuj.html#' + room.pin) };
    const n = d.players.length,
      cap = TvHra.find(d, d.cap);
    const seats = d.players
      .map(
        (p) =>
          '<div class="seat' +
          (p.away ? ' gone' : '') +
          (p.id === fresh ? ' fresh' : '') +
          '" style="--animal:' +
          palette[p.animal] +
          '">' +
          pic(p) +
          '<strong>' +
          text(label(p)) +
          '</strong><small>' +
          (p.away ? 'Bez spojení' : p.id === d.cap ? 'Kapitán' : '&nbsp;') +
          '</small></div>'
      )
      .concat(Array(Math.max(0, (n < 5 ? 5 : 10) - n)).fill('<div class="seat free"></div>'))
      .join('');
    fresh = '';
    const can = live().length > 0 && enough(),
      woke = can && !couldStart;
    couldStart = can;
    const site = location.host + location.pathname.replace(/[^/]*$/, '');
    show(
      'lobby',
      top(btn('menu', icon('back') + 'Hlavní menu', 'text')) +
        '<div class="cols"><section class="invite">' +
        qrCache.svg +
        '<div class="pin">' +
        spaced(room.pin) +
        '</div><p>Namiřte foťák na QR kód. Nebo otevřete <b>' +
        text(site) +
        '</b>, zvolte <b>Hra na mobilech</b> a zadejte PIN.</p></section>' +
        '<section class="room"><h2>' +
        (n ? 'Hrají <span class="count">' + n + '</span> z 10' : 'Čekám na telefony') +
        '</h2><div class="seats">' +
        seats +
        '</div><div class="go">' +
        btn('start', enough() ? (n ? 'Spustit hru' : 'Připojte se') + ' &nbsp;' + icon('play') : 'Málo otázek', 'action slant primary', !can) +
        btn('settings', 'Nastavení') +
        '</div></section></div>' +
        foot(
          text(setLine()) + (cap ? ' &nbsp; · &nbsp; Hru může spustit i <b>' + text(label(cap)) + '</b> z telefonu' : '')
        ),
      'lobby',
      can ? 'start' : music && blocked ? 'music' : 'settings',
      woke
    );
    faces();
  }

  const rows = [
    ['n', 'Počet otázek', () => TvHra.LENGTHS, (v) => String(v)],
    ['sec', 'Čas na odpověď', () => TvHra.LIMITS, (v) => (v ? v + ' s' : 'Bez limitu')],
    ['topic', 'Téma', () => topics(d.set.level).map((t) => t[0]), () => topicName(d.set)],
    ['level', 'Obtížnost', () => [0, 1, 2, 3, 4], (v) => Difficulty.labels[v]],
  ];
  function settings() {
    const have = pool(d.set.topic, d.set.level).length;
    show(
      'settings',
      top(btn('close-set', icon('back') + 'Zpět', 'text')) +
        '<section class="config"><div class="left"><h2>Nastavení</h2><p>Odpověď jde na telefonu měnit, dokud běží čas. Jakmile hlasují všichni, zbývají nejvýš 3 sekundy na změnu.</p>' +
        btn('close-set', 'Hotovo', 'action slant primary') +
        '</div><div class="settings">' +
        rows
          .map(
            (r) =>
              '<button class="setting" data-act="set-' +
              r[0] +
              '"><span>' +
              r[1] +
              '</span><span class="value">' +
              icon('left') +
              '<span>' +
              text(r[3](d.set[r[0]])) +
              '</span>' +
              icon('right') +
              '</span></button>'
          )
          .join('') +
        btn('test', 'Test televize &nbsp;' + icon('next'), 'setting') +
        '</div></section>' +
        foot(have >= d.set.n ? have + ' otázek v sadě' : 'V sadě je jen ' + plural(have, 'otázka', 'otázky', 'otázek') + '. Zkraťte hru, nebo změňte téma.'),
      'configPage tvset',
      'set-n'
    );
  }
  function adjust(k, dir) {
    const list = rows.find((r) => r[0] === k)[2]();
    const next = list[(list.indexOf(d.set[k]) + dir + list.length) % list.length];
    command('opts', { [k]: next });
  }

  // The board is built once per question. Votes and results then only move or recolour parts of it.
  const CARD = { x: 4.7, y: 21.6, w: 43.85, h: 9.6, dx: 46.75, dy: 13 };
  function board() {
    const q = TvHra.item(d),
      key = d.match + '/' + d.round;
    const built = view === 'board' && boardKey === key;
    if (!built) {
      boardKey = key;
      lastSecond = -1;
      order = d.players
        .slice()
        .sort((a, b) => b.points - a.points)
        .map((p) => p.id);
      show(
        'board',
        (d.set.sec ? '<div class="tvtimer"></div>' : '') +
          '<div class="head"><div><span class="slant meter"><span>' +
          (d.extra ? 'Rozstřel' : d.round + 1 + ' / ' + d.set.n) +
          '</span></span><span id="clock"></span></div><div class="tag">' +
          text(q.cat) +
          '</div><div class="late">Přidat se jde i teď · PIN <b>' +
          spaced(room.pin) +
          '</b></div></div>' +
          '<div class="prompt"><h2>' +
          text(q.q) +
          '</h2></div>' +
          q.opts
            .map(
              (o, i) =>
                '<div class="slant ans card" data-card="' +
                i +
                '" style="left:' +
                (CARD.x + (i % 2) * CARD.dx) +
                'em;top:' +
                (CARD.y + (i > 1 ? CARD.dy : 0)) +
                'em"><span class="letter">' +
                'ABCD'[i] +
                '</span><span class="word">' +
                text(o) +
                '</span></div>'
            )
            .join('') +
          '<div id="cast"></div><div id="lower"></div>',
        'board match'
      );
    }
    cast(!built);
    if (stage.dataset.phase !== key + d.phase || !built) {
      stage.dataset.phase = key + d.phase;
      phase();
    }
    if (d.phase === 'reveal') standings();
    clockTick();
  }
  function cast(instant) {
    const box = $('#cast'),
      q = TvHra.item(d),
      flying = d.phase !== 'ask',
      spots = [[], [], [], []];
    d.players.forEach((p) => {
      if (!order.includes(p.id)) order.push(p.id);
    });
    order = order.filter((id) => TvHra.find(d, id));
    Array.from(box.children).forEach((el) => {
      if (!order.includes(el.dataset.id)) el.remove();
    });
    if (flying) order.forEach((id) => {
      const p = TvHra.find(d, id);
      if (p.pick >= 0) spots[p.pick].push(id);
    });
    const row = order.filter((id) => TvHra.voter(d, TvHra.find(d, id))),
      w = Math.min(10, 91 / Math.max(1, row.length));
    order.forEach((id) => {
      const k = Math.max(0, row.indexOf(id));
      const p = TvHra.find(d, id);
      let el = box.querySelector('[data-id="' + id + '"]');
      const made = !el;
      if (made) {
        el = document.createElement('div');
        el.dataset.id = id;
        el.style.setProperty('--animal', palette[p.animal]);
        el.innerHTML = pic(p) + '<span class="name"></span><span class="done">' + icon('tick') + '</span>';
        box.appendChild(el);
        setFace(el.firstChild, p, '');
      }
      const name = '<em>' + text(label(p)) + '</em><b>' + p.points + '</b>';
      const tag = el.querySelector('.name');
      if (d.phase === 'ask' && tag.innerHTML !== name) tag.innerHTML = name;
      let x = 50 - (row.length * w) / 2 + k * w + (w - 9) / 2,
        y = 45.7;
      const placed = flying && p.pick >= 0;
      if (placed) {
        const list = spots[p.pick],
          step = Math.min(5.6, (CARD.w - 6) / list.length),
          i = p.pick;
        x = CARD.x + (i % 2) * CARD.dx + CARD.w - 8.6 - list.indexOf(id) * step;
        y = CARD.y + (i > 1 ? CARD.dy : 0) + CARD.h - 1.9;
      }
      const right = d.phase === 'reveal' && placed && p.pick === q.ok;
      el.className =
        'actor' +
        (instant || made ? ' still' : '') +
        (p.away ? ' gone' : '') +
        (!TvHra.voter(d, p) || (flying && !placed) ? ' out' : '') +
        (placed ? ' placed' : p.pick >= 0 ? ' voted' : ' waits') +
        (right ? ' win' : d.phase === 'reveal' && placed ? ' miss' : '');
      el.style.transitionDelay = placed && d.phase === 'lock' ? k * 70 + 'ms' : '0ms';
      el.style.transform = 'translate(' + x.toFixed(2) + 'em,' + y.toFixed(2) + 'em)';
      const mood = d.phase === 'reveal' && placed ? (right ? 'yay' : 'oops') : '';
      el.firstChild.style.fontSize = placed ? Math.min(1, 6.5 / spots[p.pick].length) + 'em' : '';
      if (el.firstChild.dataset.mood !== mood) setFace(el.firstChild, p, mood);
    });
  }
  // Keep the choices and avatars visible. The question moves into the header
  // while a single row shows the old order, the points and the new ranks.
  function standings() {
    const ids = d.players.map((p) => p.id).join('/');
    let strip = $('#standings');
    if (strip && strip.dataset.ids === ids) return;
    const changedList = !!strip;
    if (!strip) {
      strip = document.createElement('div');
      strip.id = 'standings';
      strip.setAttribute('aria-label', 'Průběžné pořadí');
      stage.appendChild(strip);
    }
    strip.dataset.ids = ids;
    const hit = (p) => TvHra.voter(d, p) && p.pick === TvHra.item(d).ok;
    const before = (p) => p.points - (hit(p) ? 1 : 0);
    const rank = (p, score) => 1 + d.players.filter((x) => score(x) > score(p)).length;
    const previous = d.players.slice().sort((a, b) => before(b) - before(a) || d.players.indexOf(a) - d.players.indexOf(b));
    const sorted = previous.slice().sort((a, b) => b.points - a.points || previous.indexOf(a) - previous.indexOf(b));
    const width = Math.min(16, 91 / Math.max(1, sorted.length));
    strip.innerHTML = sorted.map((p, i) => {
      const place = rank(p, (x) => x.points);
      const gain = rank(p, before) - place;
      const offset = (previous.indexOf(p) - i) * width;
      return '<div class="runner' + (hit(p) ? ' scored' : '') + (place === 1 ? ' leads' : '') +
        '" style="width:' + width + 'em;left:' + (50 + (i - sorted.length / 2) * width) +
        'em;--travel:' + offset + 'em;--animal:' + palette[p.animal] + '">' +
        pic(p) + '<span class="who">' + text(label(p)) + '</span>' +
        '<span class="placing">' + place + '.</span>' +
        (gain > 0 ? '<span class="climb">▲' + gain + '</span>' : '') +
        '<b>' + p.points + '</b></div>';
    }).join('');
    faces((p) => hit(p) ? 'yay' : '');
    if (changedList) return;
    const recap = document.createElement('div');
    recap.className = 'recap';
    recap.textContent = TvHra.item(d).q;
    $('.head').appendChild(recap);
    const unit = parseFloat(stage.style.fontSize) || 10;
    shrink(recap, unit * 5.2, unit * 1.4);
    // Detached nodes cannot update another question after a quick Next or pause.
    setTimeout(() => {
      if ($('#standings') === strip) stage.classList.add('ranked');
    }, 1650);
  }
  function phase() {
    const q = TvHra.item(d),
      low = $('#lower'),
      open = d.phase === 'reveal';
    all('.card').forEach((el, i) => {
      el.classList.toggle('yes', open && i === q.ok);
      el.classList.toggle('no', open && i !== q.ok && d.players.some((p) => p.pick === i));
      el.classList.toggle('faint', open && i !== q.ok && !d.players.some((p) => p.pick === i));
      if (open && i === q.ok && !el.querySelector('.icon')) el.insertAdjacentHTML('beforeend', icon('tick'));
    });
    if (!open) {
      low.innerHTML = '<p class="hint"></p>';
      return;
    }
    const inPlay = d.players.filter((p) => TvHra.voter(d, p)),
      hits = inPlay.filter((p) => p.pick === q.ok);
    const verdict = !hits.length
      ? 'Tohle nikdo neuhodl.'
      : hits.length === inPlay.length && hits.length > 1
        ? 'Všichni správně!'
        : hits.length > 4
          ? 'Bod získává ' + hits.length + ' hráčů z ' + inPlay.length + '.'
          : (hits.length > 1 ? 'Bod získávají ' : 'Bod získává ') + together(hits) + '.';
    low.innerHTML =
      '<div class="after"><div class="say"><strong' +
      (hits.length ? '' : ' class="none"') +
      '>' +
      text(verdict) +
      '</strong>' +
      (q.why ? '<p>' + text(q.why) + '</p>' : '') +
      '</div>' +
      btn('next', (TvHra.last(d) ? 'Výsledky' : 'Další otázka') + ' &nbsp;' + icon('next'), 'action slant primary') +
      '</div>';
    const unit = parseFloat(stage.style.fontSize) || 10;
    const reason = low.querySelector('.say p');
    if (reason) shrink(reason, unit * 4.2, unit * 1.15);
    aim(at('next'));
  }
  function clockTick() {
    if (!d || view !== 'board') return;
    const bar = $('.tvtimer'),
      clock = $('#clock'),
      hint = $('.hint');
    const ms = TvHra.remaining(d);
    const second = Math.ceil(ms / 1000);
    if (bar) {
      Odpocet.bar(bar, ms, d.set.sec, stopped(), d.grace);
      bar.classList.toggle('hurry', second <= 5);
    }
    if (second !== lastSecond) {
      if (second && second <= 5 && lastSecond > second && !stopped()) blip(520, 0.07);
      lastSecond = second;
      clock.textContent = second ? second + ' s' : '';
      clock.classList.toggle('hurry', second <= 5);
    }
    if (hint) {
      const line =
        d.phase === 'lock'
          ? 'Hlasování skončilo'
          : d.grace > 0
            ? 'Poslední šance změnit odpověď!'
            : d.only
              ? 'Rozstřel hrají ' + together(d.players.filter((p) => TvHra.voter(d, p)))
              : isTV
                ? 'OK na ovladači hru pozastaví'
                : 'Enter hru pozastaví';
      if (hint.textContent !== line) hint.textContent = line;
    }
  }

  function finale() {
    const best = TvHra.leaders(d),
      tied = TvHra.tied(d),
      list = d.players.slice().sort((a, b) => b.points - a.points);
    const head = !list.length ? 'Konec hry' : best.length > 1 ? 'Remíza!' : 'Vítězí ' + label(best[0]) + '!';
    show(
      'finale',
      top(btn('menu', icon('back') + 'Hlavní menu', 'text')) +
        '<div class="cols"><div class="left"><div class="champs' +
        (best.length > 2 ? ' crowd' : '') +
        '">' +
        best.slice(0, 10).map(pic).join('') +
        '</div><div class="kicker">' +
        text(topicName(d.set) + ' · ' + Difficulty.labels[d.set.level]) +
        '</div><h2>' +
        text(head) +
        '</h2><div class="stack">' +
        (tied ? btn('tie', 'Rozstřel', 'action slant primary') : '') +
        btn('again', 'Hrát znovu', 'action slant' + (tied ? '' : ' primary')) +
        '</div></div><div class="ranks' +
        (list.length > 5 ? ' many' : '') +
        '">' +
        list
          .map(
            (p) =>
              '<div class="rank"><small>' +
              (1 + list.filter((x) => x.points > p.points).length) +
              '.</small>' +
              pic(p) +
              '<span>' +
              text(label(p)) +
              '</span><b style="color:' +
              palette[p.animal] +
              '">' +
              p.points +
              '</b></div>'
          )
          .join('') +
        '</div></div>' +
        foot(tied ? 'V rozstřelu hrají jen první' : ''),
      'finale',
      tied ? 'tie' : 'again'
    );
    faces((p) => (best.includes(p) ? 'yay' : ''));
  }

  function panel(name, title, body, buttons, focus) {
    if (!overlay && d) {
      // A late tap from before the pause must not be replayed after resume.
      d.epoch = (d.epoch || 0) + 1;
      d.rev++;
      persist();
    }
    overlay = name;
    soundtrack();
    show(name, '<div></div><div class="panel"><h2>' + title + '</h2><p>' + body + '</p><div class="stack">' + buttons + '</div></div>' + foot(), name, focus);
    sendState();
  }
  function fatal(msg) {
    view = 'fatal';
    stage.className = 'fatal';
    stage.innerHTML = '<div></div><div class="panel"><h2>Tady to nepůjde</h2><p>' + text(msg) + '</p><div class="stack">' + btn('home', 'Hlavní menu', 'action slant primary') + '</div></div><div></div>';
    room = d = null;
    aim(controls()[0]);
  }
  const pause = () =>
    panel(
      'pause',
      'Pauza',
      'Čas stojí. Telefony zůstávají připojené.',
      btn('unpause', 'Pokračovat', 'action slant primary') + btn('music', musicLabel()) + btn('quit', 'Ukončit hru'),
      'unpause'
    );
  const quit = () =>
    panel(
      'quit',
      'Zavřít místnost?',
      'Telefony se odpojí a rozehraná hra skončí.',
      btn('unpause', 'Zpět do hry', 'action slant primary') + btn('quit-yes', 'Zavřít místnost'),
      'unpause'
    );

  /* ---------- TV check ---------- */
  let test = null;
  function openTest() {
    overlay = 'settings';
    test = { start: performance.now(), best: 0, frames: 0, from: performance.now(), log: [] };
    view = 'test';
    const m = /Chrom(?:e|ium)\/(\d+)/.exec(agent),
      os = /web[o0]s/i.test(agent) ? 'webOS, ' : '';
    stage.className = 'probe';
    stage.innerHTML =
      top(btn('close-test', icon('back') + 'Zpět', 'text')) +
      '<div class="config"><div class="rows">' +
      '<div><span>Prohlížeč</span><b>' +
      text(os + (m ? 'Chromium ' + m[1] : 'jiný')) +
      '</b></div><div><span>Obraz</span><b>' +
      innerWidth +
      ' × ' +
      innerHeight +
      '</b></div><div><span>Spojení</span><b id="tLink"></b></div><div><span>Plynulost</span><b id="tFps">měřím…</b></div>' +
      '<div><span>Video proti spořiči</span><b id="tVideo"></b></div><div><span>Uspání prohlížeče</span><b id="tSleep">zatím žádné</b></div>' +
      '</div><div class="side"><p>Bez dotyku ovladače</p><div id="quietTime">0:00</div><p>Nechte test běžet a ovladače se nedotýkejte. Až naskočí spořič, zrušte ho a podívejte se na čas.</p><p id="tBest"></p>' +
      btn('video', 'Přepnout video') +
      '</div></div><div id="track"></div>';
    const track = $('#track');
    for (let i = 0; i < 10; i++) {
      const s = document.createElement('span');
      s.className = 'pic';
      s.innerHTML = portrait(i, i % 2 ? 'yay' : '');
      track.appendChild(s);
    }
    size();
    aim(at('close-test'));
    requestAnimationFrame(function run(t) {
      if (view !== 'test') return;
      test.frames++;
      const list = track.children;
      for (let i = 0; i < list.length; i++)
        list[i].style.transform =
          'translate(' + (42 + 38 * Math.sin(t / 1300 + i * 0.63)).toFixed(2) + 'em,' + (-1.2 * Math.abs(Math.sin(t / 210 + i))).toFixed(2) + 'em)';
      requestAnimationFrame(run);
    });
  }
  const mmss = (ms) => Math.floor(ms / 60000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0');
  function testTick(gap) {
    const t = performance.now();
    if (gap > 3000) {
      test.log.push(Math.round(gap / 1000) + ' s');
      $('#tSleep').textContent = test.log.slice(-3).join(', ');
      $('#tSleep').className = 'bad';
      test.from = t;
      test.frames = 0;
    }
    if (t - test.from > 2000) {
      const fps = Math.round((1000 * test.frames) / (t - test.from));
      $('#tFps').textContent = fps + ' snímků/s';
      $('#tFps').className = fps < 30 ? 'bad' : '';
      test.from = t;
      test.frames = 0;
    }
    $('#tLink').textContent = online() ? 'v pořádku' : 'nepřipojeno';
    $('#tLink').className = online() ? '' : 'bad';
    $('#tVideo').textContent = !video ? 'vypnuto' : video.paused ? 'nehraje' : 'hraje';
    $('#tVideo').className = video && video.paused ? 'bad' : '';
    $('#quietTime').textContent = mmss(t - test.start);
    $('#tBest').textContent = test.best > 5000 ? 'Nejdelší klid: ' + mmss(test.best) : '';
    keepPlaying();
  }

  /* ---------- Remote control ---------- */
  function dispatch(a, dir) {
    if (a === 'home') location.href = './';
    else if (a === 'music') {
      music = !music || blocked;
      blocked = false;
      write('nt.tv.music', music);
      soundtrack();
      aim(at('music'));
    } else if (a === 'sound') {
      sound = !sound;
      write('nt.sound', sound ? 'yes' : 'no');
      if (sound) play('right');
      else quiet();
      at('sound').outerHTML = soundBtn();
      aim(at('sound'));
    } else if (a === 'full') {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen().catch(() => {});
    } else if (a === 'video') {
      write('nt.tv.video', wantsVideo() ? 'no' : 'yes');
      videoFailed = false;
      calm();
    } else if (a === 'close-test') {
      view = '';
      paint();
    } else if (a === 'test') openTest();
    else if (a === 'settings') {
      overlay = 'settings';
      paint();
    } else if (a === 'close-set' || a === 'unpause') {
      if (overlay !== 'settings') {
        d.rev++;
        lastTick = performance.now();
        persist();
      }
      overlay = '';
      view = '';
      paint();
      sendState();
    } else if (a.startsWith('set-')) adjust(a.slice(4), dir || 1);
    else if (a === 'menu') {
      if (d.players.length) quit();
      else dispatch('quit-yes');
    } else if (a === 'quit') quit();
    else if (a === 'quit-yes') {
      closeRoom();
      setTimeout(() => (location.href = './'), 300);
    } else command(a);
  }
  function move(k) {
    const nodes = controls(),
      el = document.activeElement,
      act = (el && el.dataset.act) || '';
    const flat = k === 'ArrowLeft' || k === 'ArrowRight',
      dir = k === 'ArrowLeft' || k === 'ArrowUp' ? -1 : 1;
    if (flat && act.startsWith('set-')) return adjust(act.slice(4), dir);
    if (!nodes.includes(el)) return aim(nodes[0]);
    const b = el.getBoundingClientRect(),
      x = b.left + b.width / 2,
      y = b.top + b.height / 2;
    let target = null,
      best = Infinity;
    nodes.forEach((o) => {
      const r = o.getBoundingClientRect(),
        dx = r.left + r.width / 2 - x,
        dy = r.top + r.height / 2 - y;
      const along = (flat ? dx : dy) * dir;
      if (o === el || along < 2) return;
      const dist = along + 2 * Math.abs(flat ? dy : dx);
      if (dist < best) {
        best = dist;
        target = o;
      }
    });
    aim(target);
  }
  function goBack() {
    if (view === 'test') dispatch('close-test');
    else if (overlay) dispatch('unpause');
    else if (!d) dispatch('home');
    else if (d.phase === 'lobby' || d.phase === 'end') dispatch('menu');
    else pause();
  }
  const codes = { 13: 'Enter', 27: 'Escape', 37: 'ArrowLeft', 38: 'ArrowUp', 39: 'ArrowRight', 40: 'ArrowDown', 461: 'Escape', 10009: 'Escape', 415: 'p', 19: 'p' };
  document.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (test) {
      test.best = Math.max(test.best, performance.now() - test.start);
      test.start = performance.now();
    }
    lastUse = Date.now();
    const k = codes[e.keyCode] || e.key || '';
    if (k === 'Escape' || k === 'Backspace' || k === 'BrowserBack' || k === 'GoBack') {
      e.preventDefault();
      if (!e.repeat) goBack();
    } else if (/^Arrow/.test(k)) {
      e.preventDefault();
      move(k);
    } else if (k === 'Enter' || k === ' ') {
      e.preventDefault();
      if (e.repeat) return;
      const el = document.activeElement;
      if (controls().includes(el)) dispatch(el.dataset.act, 1);
      else if (view === 'board') pause();
      else aim(controls()[0]);
    } else if (!e.repeat && (k === 'p' || k === 'P')) {
      if (overlay === 'pause') dispatch('unpause');
      else if (view === 'board') pause();
    } else if (!e.repeat && (k === 'f' || k === 'F') && !isTV) dispatch('full');
  });
  stage.addEventListener('mousedown', (e) => {
    if (!e.target.closest('button')) e.preventDefault();
  });
  stage.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) {
      if (view === 'board' && d.phase === 'ask') pause();
      return;
    }
    if (b.disabled) return;
    const left = e.target.closest('.value .icon');
    dispatch(b.dataset.act, left && left === b.querySelector('svg') ? -1 : 1);
  });
  window.addEventListener('resize', size);
  let hiddenAt = 0;
  function resume(slept) {
    if (document.hidden || !d) return;
    lastTick = performance.now();
    lastUse = Date.now();
    if (slept && !hiddenAt) d.epoch = (d.epoch || 0) + 1;
    hiddenAt = 0;
    if (slept && video) stopVideo();
    calm();
    d.players.forEach((p) => heard.set(p.id, lastUse));
    d.rev++;
    persist();
    if (link && (slept || !online())) link.connect();
    if (view === 'board') view = '';
    size();
    paint();
    requestAnimationFrame(size);
    sendState(true);
  }
  window.addEventListener('pagehide', persist);
  window.addEventListener('pageshow', (e) => { if (e.persisted) resume(true); });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return resume(!!hiddenAt && Date.now() - hiddenAt > 4000);
    hiddenAt = Date.now();
    if (d) {
      d.epoch = (d.epoch || 0) + 1;
      d.rev++;
      persist();
      sendState(true);
    }
    quiet();
    ++attempt;
    if (lounge) lounge.pause();
    if (video) video.pause();
  });
  window.addEventListener('online', () => link && link.connect());
  // Some old engines set variable fonts with wrong letter widths. Compare with Arial and give up on it if so.
  function checkFont() {
    const width = (family) => {
      const s = document.createElement('span');
      s.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;letter-spacing:0;font:700 60px ' + family;
      s.textContent = 'Která věta je napsaná';
      document.body.appendChild(s);
      const w = s.getBoundingClientRect().width;
      s.remove();
      return w;
    };
    document.documentElement.classList.toggle('plain', width('Outfit, Arial') < 0.7 * width('Arial'));
    fit();
  }
  if (document.fonts) document.fonts.load('700 60px Outfit', 'Kěa').then(checkFont, checkFont);

  size();
  calm();
  const old = read(KEY, null);
  const usable =
    old && old.d && old.d.v === 1 && Spojeni.tvPin(old.pin) && Date.now() - old.savedAt < 3 * HOUR && Array.isArray(old.d.players);
  openRoom(usable ? old : null).then(() => {
    if (location.hash === '#test' && d) openTest();
  });
  if ('serviceWorker' in navigator && location.protocol === 'https:')
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});
})();
