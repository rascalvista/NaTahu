'use strict';
// Na tahu! — no network dependency during play.
if (/web[o0]s|smart-tv|netcast|hbbtv/i.test(navigator.userAgent))
  document.documentElement.classList.add('tv');
const stage = document.getElementById('stage'),
  upload = document.getElementById('upload');
const $ = (s) => stage.querySelector(s),
  all = (s) => Array.from(stage.querySelectorAll(s));
const text = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const pad = (n) => (n < 10 ? '0' : '') + n;
const modeNames = ['Soutěž', 'Klasika', 'Na čas'];
const rules = [
  'Za správnou odpověď je bod, v posledním kole dva. Když tým chybuje, může další tým bod ukrást.',
  'Každá správná odpověď je za jeden bod. Hrajete bez časového limitu.',
  'Na každou otázku máte 20 sekund. Správná odpověď je za bod. Čas se při pauze zastaví.',
];
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
let persistent = true;
function read(k, d) {
  try {
    return JSON.parse(localStorage.getItem(k)) || d;
  } catch (e) {
    return d;
  }
}
function write(k, v) {
  try {
    localStorage.setItem(k, JSON.stringify(v));
    return true;
  } catch (e) {
    persistent = false;
    return false;
  }
}
let opt = Object.assign(
  { teams: 2, rounds: 5, mode: 0, level: 0, topic: '*', names: guides.slice() },
  read('nt.settings', {})
);
let seen = read('natahu1', []),
  custom = read('nt.custom', []),
  game = read('nt.match', null);
let ignoreOK = 0;
let sound = read('nt.sound', 'yes') === 'yes',
  state = '',
  page = 0,
  reviewAt = 0,
  clock = 0,
  until = 0,
  locked = 0;
if (!Difficulty.valid(opt.level)) opt.level = 0;
if (!Array.isArray(seen)) seen = [];
seen = seen.filter((v) => typeof v === 'string');
if (!Array.isArray(custom)) custom = [];
if (game && (game.v !== 1 || !game.opt || !Array.isArray(game.deck) || !game.deck[game.pos] ||
    !Array.isArray(game.history) || !Array.isArray(game.answers) || game.answers.length !== 4)) game = null;
if (game && !Difficulty.valid(game.opt.level)) game.opt.level = 0;
const saved = () => write('nt.match', game);
const key = (s) => s.trim().toLowerCase().replace(/\s+/g, ' ');
function merged(extra) {
  const map = new Map();
  questions.concat(extra).forEach((q) => map.set(key(q[1]), q));
  return Array.from(map.values());
}
let bank = merged(custom);
// A saved local game contains whole rows. Refresh only unanswered cards when
// the bundled bank changes. Keep history, scores and the player's own deck.
function refreshPending(match) {
  const { deck, pos, done, history, opt: settings } = match;
  const finalStart = (settings.rounds - 1) * settings.teams;
  if (settings.mode === 0 && history.some((r, i) => r.delta < 0 || r.delta > (i < finalStart ? 1 : 2))) {
    match.legacyScore = true;
  }
  if (settings.topic === ':own') return;
  const byPrompt = new Map(questions.map((q) => [key(q[1]), q]));
  const own = new Set(custom.map((q) => key(q[1])));
  const used = new Set(deck.map((q) => key(q[1])));
  for (let i = pos + (done ? 1 : 0); i < deck.length; i++) {
    const old = deck[i];
    if (own.has(key(old[1]))) continue;
    let row = byPrompt.get(key(old[1]));
    if (!row) {
      const options = questions.filter((q) =>
        q[0] === old[0] && q[8] === old[8] && Difficulty.matches(q, settings.level) &&
        (settings.topic !== ':kids' || q[6] === '1') && !used.has(key(q[1])) && !own.has(key(q[1]))
      );
      // Prefer a reworded version of the very same question.
      row = options.find((q) => q.slice(2, 6).every((a, j) => a === old[j + 2])) ||
        options.find((q) => !seen.includes(q[1])) || options[0];
    }
    if (!row) continue;
    used.add(key(row[1]));
    deck[i] = row;
    if (i === pos) {
      // Preserve the shuffled positions when only the wording changed.
      match.answers = match.answers.map((a) => row[old.indexOf(a, 2)] || a);
      if (old[1] !== row[1]) {
        seen = seen.filter((s) => s !== old[1] && s !== row[1]).concat(row[1]);
        write('natahu1', seen);
      }
    }
  }
}
if (game) refreshPending(game);
function pool(topic = opt.topic) {
  return (topic === ':own' ? custom : bank).filter(
    (q) =>
      Difficulty.matches(q, opt.level) &&
      (topic === '*' || topic === ':own' || (topic === ':kids' ? q[6] === '1' : q[0] === topic))
  );
}
function topicName() {
  return opt.topic === '*'
    ? 'Všechna témata'
    : opt.topic === ':kids'
      ? 'Rodinný mix'
      : opt.topic === ':own'
        ? 'Vlastní otázky'
        : opt.topic;
}
if (!pool().length) opt.topic = '*';
// Draw unseen prompts first, then the least recent. Vary subjects within each lap.
function drawDeck(n, exclude = []) {
  const blocked = new Set(exclude.map((q) => key(q[1]))),
    history = new Map(seen.map((v, i) => [key(v), i]));
  const fresh = [],
    old = [],
    out = [],
    used = new Set();
  shuffle(pool().slice()).forEach((q) => {
    const id = key(q[1]);
    if (!blocked.has(id)) (history.has(id) ? old : fresh).push(q);
  });
  while (fresh.length && out.length < n) {
    let j = fresh.findIndex((q) => !used.has(q[0]));
    if (j === -1) {
      used.clear();
      j = fresh.findIndex((q) => !out.length || q[0] !== out[out.length - 1][0]);
    }
    const q = fresh.splice(Math.max(j, 0), 1)[0];
    out.push(q);
    used.add(q[0]);
  }
  old.sort((a, b) => history.get(key(a[1])) - history.get(key(b[1])));
  return out.concat(old).slice(0, n);
}
const clips = {};
['go', 'final', 'right', 'wrong'].forEach((k) => {
  try {
    const a = new Audio();
    a.preload = 'auto';
    a.src = (window.embeddedAudio || {})[k] || 'audio/' + k + '.mp3';
    a.volume = 0.64;
    clips[k] = a;
  } catch (e) {}
});
function quiet() {
  Object.keys(clips).forEach((k) => clips[k].pause());
}
function play(k) {
  quiet();
  if (!sound || !clips[k]) return;
  try {
    const a = clips[k];
    a.currentTime = 0;
    const p = a.play();
    if (p) p.catch(() => {});
  } catch (e) {}
}
function size() {
  const mobile = matchMedia('(max-aspect-ratio:6/5)').matches;
  const view = document.documentElement;
  const unit = (view.clientWidth || innerWidth) / 100;
  stage.style.fontSize = (mobile ? unit : Math.min(unit, (view.clientHeight || innerHeight) / 56.25)) + 'px';
  requestAnimationFrame(fit);
}
function shrink(el, maxH, min) {
  el.style.overflowWrap = 'normal';
  let f = parseFloat(getComputedStyle(el).fontSize),
    iterations = 0;
  while (
    (el.getBoundingClientRect().height > maxH + 0.7 || el.scrollWidth > el.clientWidth + 1) &&
    f > min &&
    iterations++ < 24
  ) {
    f = Math.max(min, f * 0.94);
    el.style.fontSize = f + 'px';
  }
  if (el.scrollWidth > el.clientWidth + 1) el.style.overflowWrap = 'anywhere';
}
function fit() {
  const unit = parseFloat(stage.style.fontSize),
    mobile = matchMedia('(max-aspect-ratio:6/5)').matches;
  const title = $('.prompt h2');
  if (title) {
    title.style.fontSize = '';
    shrink(title, unit * (mobile ? 43 : 12.45), unit * (mobile ? 3.3 : 2.06));
  }
  if (state === 'end') {
    const name = $('h2');
    name.style.fontSize = '';
    shrink(name, unit * (mobile ? 25 : 11), unit * (mobile ? 4.8 : 2.7));
    all('.rank span').forEach((el) => {
      el.style.fontSize = '';
      shrink(el, unit * (mobile ? 11 : 5), unit * (mobile ? 3 : 1.72));
    });
  }
  if (state === 'review' && !mobile) {
    all('.choice strong').forEach((el) => {
      el.style.fontSize = '';
      shrink(el, unit * 3.1, unit * 1.52);
    });
  }
  const words = all('.word');
  let smallest = Infinity;
  words.forEach((el) => {
    el.style.fontSize = '';
    shrink(el, el.parentElement.clientHeight * 0.82, unit * (mobile ? 3.4 : 1.55));
    smallest = Math.min(smallest, parseFloat(getComputedStyle(el).fontSize));
  });
  words.forEach((el) => (el.style.fontSize = smallest + 'px'));
}
function btn(a, label, cls = 'action slant', desc = '', disabled = false) {
  return (
    '<button type="button" class="' +
    cls +
    '" data-act="' +
    a +
    '"' +
    (desc ? ' aria-label="' + text(desc) + '" title="' + text(desc) + '"' : '') +
    (disabled ? ' disabled' : '') +
    '><span>' +
    label +
    '</span></button>'
  );
}
const back = (a = 'home') => btn(a, icon('back') + 'Zpět', 'text');
const soundBtn = () =>
  btn('sound', icon(sound ? 'sound' : 'silent'), 'round', sound ? 'Vypnout zvuk' : 'Zapnout zvuk');
function fullBtn() {
  return document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen
    ? btn(
        'full',
        icon(document.fullscreenElement || document.webkitFullscreenElement ? 'exit' : 'full'),
        'round',
        'Celá obrazovka'
      )
    : '';
}
function toolbarNT(l = back()) {
  return '<header>' + l + '<div class="tools">' + soundBtn() + fullBtn() + '</div></header>';
}
function footer(note = '') {
  return (
    '<footer class="foot"><div class="keys"><span><b class="key">↑ ↓ ← →</b> Výběr</span><span><b class="key">OK</b> Potvrdit</span></div><div>' +
    (!persistent ? 'Ukládání není dostupné' : note) +
    '</div></footer>'
  );
}
function controls() {
  return all('button:not(:disabled),input').filter((el) => el.offsetParent !== null);
}
function aim(el) {
  if (!el) return;
  try {
    el.focus({ preventScroll: true });
  } catch (e) {
    el.focus();
  }
  if (innerWidth / innerHeight <= 1.2) {
    const r = el.getBoundingClientRect();
    if (r.bottom > innerHeight || r.top < 0) el.scrollIntoView({ block: 'nearest' });
  }
}
function at(a) {
  return $('[data-act="' + a + '"]');
}
function render(s, html, f, cls = '') {
  clearInterval(clock);
  clock = 0;
  state = s;
  stage.className = cls || s;
  stage.style.setProperty('--tone', colors[0]);
  stage.innerHTML = html;
  window.scrollTo(0, 0);
  fit();
  // Read the prompt first. Only the player should put focus on an answer.
  aim(f === null ? $('.question h2') : at(f) || controls()[0]);
}
function menu(f) {
  quiet();
  const resume = game ? btn('resume', 'Pokračovat ' + icon('play'), 'action slant primary') : '';
  render(
    'home',
    toolbarNT('<span class="kicker">Domácí kvíz</span>') +
      '<div><div class="duo">' +
      face(0) +
      '<h1 class="logo">NA TAHU<i>!</i></h1>' +
      face(1) +
      '</div>' +
      '<div class="capline"><div class="line"></div><span class="kicker">1–4 týmy</span><div class="line"></div></div></div>' +
      '<div class="stack">' +
      resume +
      btn('new', 'Nová hra &nbsp;' + icon('next'), 'action slant' + (game ? '' : ' primary')) +
      (window.embeddedAudio
        ? ''
        : '<div class="modes">' +
          btn('tv', 'TV + telefony', 'action slant pair') +
          btn('duel', 'Hra na mobilech', 'action slant pair') +
          '</div>') +
      '<div class="sub row">' +
      btn('rules', icon('help') + 'Pravidla', 'text') +
      (window.embeddedAudio ? '' : btn('mundo', 'CZ + ES', 'text', 'CZ + ES · Čeština a španělština')) +
      btn('library', icon('book') + 'Otázky', 'text') +
      '</div></div>' +
      footer(bank.length + ' otázek &nbsp; · &nbsp; v1.5.1'),
    f || (game ? 'resume' : 'new')
  );
}
function setting(id, name, v) {
  return (
    '<button class="setting" data-act="' +
    id +
    '"><span>' +
    name +
    '</span><span class="value">' +
    icon('left') +
    '<span>' +
    text(v) +
    '</span>' +
    icon('right') +
    '</span></button>'
  );
}
function countQs(n) {
  return n + (n === 1 ? ' otázka' : n >= 2 && n <= 4 ? ' otázky' : ' otázek');
}
function config(f = 'start') {
  const n = opt.teams * opt.rounds,
    available = pool().length,
    ok = available >= n;
  render(
    'configPage',
    toolbarNT() +
      '<section class="config"><div class="left"><h2>Nová hra</h2><p>' +
      rules[opt.mode] +
      '</p>' +
      btn('start', 'Spustit hru &nbsp;' + icon('play'), 'primary action slant', '', !ok) +
      '</div>' +
      '<div class="settings">' +
      setting('teams', 'Počet týmů', opt.teams) +
      setting('rounds', 'Otázek na tým', opt.rounds) +
      setting('mode', 'Režim', modeNames[opt.mode]) +
      setting('topic', 'Téma', topicName()) +
      setting('level', 'Obtížnost', Difficulty.labels[opt.level]) +
      btn('names', 'Názvy týmů &nbsp;' + icon('pen'), 'setting') +
      '</div></section>' +
      footer(
        ok ? countQs(n) + ' ve hře' : 'V sadě je jen ' + countQs(available) + '. Zkrať hru nebo změň sadu.'
      ),
    ok ? f : f === 'start' ? 'rounds' : f
  );
}
const roundSizes = [3, 5, 10, 15];
function adjust(k, d) {
  const v =
    k === 'level' ? [0, 1, 2, 3, 4] : k === 'mode' ? [0, 1, 2] : k === 'teams' ? [1, 2, 3, 4] : roundSizes;
  opt[k] = v[(v.indexOf(opt[k]) + d + v.length) % v.length];
  if (k === 'level' && (opt.topic === ':kids' || !pool().length)) opt.topic = '*';
  config(k);
}
function names() {
  let items = '';
  for (let i = 0; i < opt.teams; i++)
    items +=
      '<label class="teamedit">' +
      face(i) +
      '<input autocomplete="off" aria-label="Tým ' +
      (i + 1) +
      '" maxlength="14" placeholder="' +
      guides[i] +
      '" value="' +
      text(opt.names[i]) +
      '">' +
      icon('pen') +
      '</label>';
  render(
    'names',
    toolbarNT(back('cancelNames')) +
      '<div class="config"><div class="left"><h2>Názvy týmů</h2><p>Prázdné políčko ponechá název podle zvířete.</p>' +
      btn('saveNames', 'Hotovo', 'action slant primary') +
      '</div><div class="teamlist">' +
      items +
      '</div></div>' +
      footer('Max. 14 znaků'),
    'saveNames'
  );
}
function topics() {
  const count = new Map();
  pool('*').forEach((q) => count.set(q[0], (count.get(q[0]) || 0) + 1));
  const choices = [
    ['*', 'Všechna témata', pool('*').length],
    ...(!opt.level ? [[':kids', 'Rodinný mix', pool(':kids').length]] : []),
  ];
  if (custom.length) choices.push([':own', 'Vlastní otázky', pool(':own').length]);
  count.forEach((v, k) => choices.push([k, k, v]));
  const max = Math.ceil(choices.length / 12);
  page = Math.min(page, max - 1);
  const items = choices
    .slice(page * 12, page * 12 + 12)
    .map(
      (v, i) =>
        '<button data-act="pick' +
        i +
        '" class="option"' +
        (v[2] ? '' : ' disabled') +
        '><span>' +
        text(v[1]) +
        (opt.topic === v[0] ? ' ' + icon('tick') : '') +
        '</span><b>' +
        v[2] +
        '</b></button>'
    )
    .join('');
  render(
    'topics',
    toolbarNT(back('config')) +
      '<h2>Sada otázek</h2><div class="topics">' +
      items +
      '</div><footer class="topicsNav"><small>Obtížnost · ' +
      Difficulty.labels[opt.level] +
      '</small>' +
      (max > 1 ? btn('topicsNext', 'Další (' + (page + 1) + '/' + max + ') ' + icon('next')) : '') +
      '</footer>',
    'pick0',
    'info'
  );
  all('[data-act^=pick]').forEach((el, i) => (el.dataset.topic = choices[page * 12 + i][0]));
}
function help() {
  const rows = [
    [
      'Tahy',
      'Za správnou odpověď je bod. Po otázce předejte ovladač dalšímu týmu. V sólu zkuste překonat svůj rekord.',
    ],
    ['Odpověď', 'Vyberte šipkami a potvrďte OK. Čísla 1–4 odpovídají A–D a volbu rovnou potvrdí.'],
    ['Soutěž', 'Po chybě může další tým otázku ukrást za bod. Poslední otázka každého týmu je za dva.'],
    ['Rozstřel', 'Při remíze si mohou nejlepší týmy zahrát další kolo. Každá správná odpověď je za bod.'],
  ];
  render(
    'rules',
    toolbarNT() +
      '<div class="bodygrid"><div class="left"><h2 class="title">Jak hrát</h2>' +
      rows.map((r) => '<div class="rule"><b>' + r[0] + '</b><p>' + r[1] + '</p></div>').join('') +
      '</div><div class="portrait">' +
      face(0) +
      face(1) +
      '</div></div>' +
      footer('Šipkou dolů ze spodní řady přejdete na pauzu.'),
    'home',
    'info'
  );
}
function library(note = '') {
  let used = new Set(seen.map(key));
  render(
    'library',
    toolbarNT() +
      '<div class="bodygrid"><div class="left"><div class="kicker">Databáze otázek</div><div class="big">' +
      bank.length +
      ' otázek</div><p class="summary">' +
      bank.filter((q) => !used.has(key(q[1]))).length +
      ' nehraných · ' +
      custom.length +
      ' vlastních</p><p class="summary">Vlastní sadu přidáte ze souboru CSV. Stáhněte si vzor, upravte ho a načtěte zpět. Stejné zadání nahradí původní otázku.</p><p class="summary">Sady zůstávají v tomto prohlížeči. Vyberete je při nastavení nové hry.</p></div><div class="stack">' +
      btn('load', 'Nahrát CSV') +
      btn('export', 'Stáhnout otázky') +
      btn('sample', 'Stáhnout vzor') +
      (custom.length ? btn('reset', 'Odebrat vlastní', 'text end') : '') +
      '</div></div><p class="flash" role="status">' +
      text(note) +
      '</p>' +
      footer('CSV · UTF-8 · oddělovač středník'),
    'load',
    'info'
  );
}
function exportCsv(sample) {
  const rows = sample
    ? [
        [
          'Sport',
          'Za kolik bodů je v basketbalu úspěšný trestný hod?',
          '1',
          '2',
          '3',
          '4',
          '1',
          'Trestný hod je za jeden bod, ze hry lze dát koš za dva nebo za tři.',
        ],
        [
          'Sport',
          'Kterým náčiním se odpaluje míček v golfu?',
          'Holí',
          'Raketou',
          'Pálkou',
          'Hokejkou',
          '1',
          '',
        ],
        ['Sport', 'Kolik hráčů hraje dvouhru ve stolním tenise?', '2', '4', '3', '6', '1', ''],
      ]
    : bank;
  const csv = [
    [
      'Téma',
      'Otázka',
      'Správně',
      'Chybně 1',
      'Chybně 2',
      'Chybně 3',
      'Rodinná',
      'Vysvětlení',
      'Obtížnost',
      'Původní mix',
    ],
  ]
    .concat(rows.map((r) => r.slice(0, 8).concat([r[8] || (r[6] === '1' ? '1' : '2'), r[9] || '1'])))
    .map((row) => row.map((v) => '"' + v.replace(/"/g, '""') + '"').join(';'))
    .join('\r\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
  link.download = sample ? 'Vzor.csv' : 'Na-tahu.csv';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 4000);
}
function parseCsv(src) {
  const map = new Map(custom.map((q) => [key(q[1]), q]));
  let n = 0;
  const lines = src.replace(/^\uFEFF/, '').split(/\r?\n/);
  if (!/^[ "]*téma[" ]*;/i.test(lines[0]))
    throw Error('Chybí záhlaví. Použijte vzor a oddělte sloupce středníkem.');
  lines.slice(1).forEach((l, i) => {
    if (!l.trim()) return;
    let row = [],
      s = '',
      quoted = false;
    for (let j = 0; j < l.length; j++) {
      const c = l[j];
      if (c === '"') {
        if (quoted && l[j + 1] === '"') {
          s += '"';
          j++;
        } else quoted = !quoted;
      } else if (c === ';' && !quoted) {
        row.push(s.trim());
        s = '';
      } else s += c;
    }
    row.push(s.trim());
    if (
      quoted ||
      row.length < 6 ||
      row.length > 10 ||
      row.some(
        (v, j) =>
          (j < 6 && !v) ||
          v.length > [28, 155, 40, 40, 40, 40, 1, 190, 1, 1][j] ||
          /^[=+@-]/.test(v) ||
          v.includes('\uFFFD')
      ) ||
      new Set(row.slice(2, 6).map(key)).size < 4 ||
      !/^([01])?$/.test(row[6] || '') ||
      ['*', ':own', ':kids'].includes(row[0])
    )
      throw Error('Chyba na řádku ' + (i + 2) + '. Zkontrolujte formát a čtyři různé odpovědi.');
    if (!/^[1-4]?$/.test(row[8] || '') || !/^[01]?$/.test(row[9] || ''))
      throw Error('Řádek ' + (i + 2) + ' vyžaduje obtížnost 1 až 4 a příznak původního mixu 0 nebo 1.');
    row[6] = row[6] || '0';
    row[8] = row[8] || (row[6] === '1' ? '1' : '2');
    row[9] = row[9] || '1';
    row[7] = row[7] || '';
    map.set(key(row[1]), row);
    n++;
  });
  if (!n || map.size > 5000) throw Error('Načtěte 1 až 5 000 vlastních otázek.');
  return Array.from(map.values());
}
upload.onchange = () => {
  const file = upload.files[0];
  if (!file) return;
  upload.value = '';
  if (file.size > 2500000) return library('Maximální velikost je 2,5 MB.');
  const r = new FileReader();
  r.onload = () => {
    if (state !== 'library') return;
    try {
      const changed = parseCsv(r.result);
      if (!write('nt.custom', changed)) throw Error('V úložišti není místo. Sada se nezměnila.');
      custom = changed;
      bank = merged(custom);
      if (!pool().length) opt.topic = '*';
      library('Sada byla načtena.');
    } catch (e) {
      library(e.message);
    }
  };
  r.onerror = () => library('Soubor nelze otevřít.');
  r.readAsText(file);
};
function start() {
  const n = opt.teams * opt.rounds,
    deck = drawDeck(n);
  if (deck.length !== n) return config();
  write('nt.settings', opt);
  game = {
    v: 1,
    opt: JSON.parse(JSON.stringify(opt)),
    deck,
    pos: 0,
    scores: Array(opt.teams).fill(0),
    order: deck.map((q, i) => i % opt.teams),
    history: [],
    extra: 0,
  };
  play('go');
  ask();
}
// In the contest mode a wrong answer opens the question to the next team, once and for one point.
const team = () => (game.steal ? game.steal.by : game.order[game.pos]),
  current = () => game.deck[game.pos],
  player = (i) => text(game.opt.names[i]);
const isShow = () => game.opt.mode === 0 && !game.extra;
const lastRound = () => isShow() && game.pos >= game.deck.length - game.opt.teams;
const timed = () => game.opt.mode === 2;
const canSteal = () => isShow() && game.opt.teams > 1 && !game.steal;
function ask() {
  const q = current();
  seen = seen.filter((x) => key(x) !== key(q[1]));
  seen.push(q[1]);
  write('natahu1', seen);
  game.answers = shuffle(q.slice(2, 6));
  game.done = false;
  game.steal = null;
  game.ms = 20000;
  ignoreOK = Date.now() + 240;
  saved();
  board();
}
function scoreBar() {
  const n = game.opt.teams;
  const badge = (i) =>
    '<div class="badge ' +
    (i === team() ? '' : 'idle ') +
    (i % 2 ? 'right' : '') +
    '" style="--team:' +
    colors[i] +
    '" aria-label="' +
    player(i) +
    ' ' +
    game.scores[i] +
    '">' +
    face(i, game.done && i === team() ? (game.result.win ? 'yay' : 'oops') : '') +
    '<div class="slant number"><span>' +
    game.scores[i] +
    '</span></div></div>';
  const counter =
    '<div class="slant meter"><span>' +
    (game.extra ? '+' + game.extra : pad(game.pos + 1) + ' / ' + pad(game.deck.length)) +
    '</span></div>';
  const line = '<div class="line"></div>';
  return (
    '<div class="strip ' +
    (n > 2 ? 'multi' : n === 1 ? 'solo' : '') +
    '">' +
    badge(0) +
    (n > 2 ? badge(2) : '') +
    line +
    counter +
    line +
    (n > 3 ? badge(3) : '') +
    (n > 1 ? badge(1) : '<div class="badge">' + face(1) + '</div>') +
    '</div>'
  );
}
function board() {
  const q = current(),
    i = team(),
    done = game.done,
    r = game.result;
  const steal = game.steal;
  const marker = steal ? 'Krade otázku' : game.extra ? 'Rozstřel' : lastRound() ? 'Finále ×2' : q[0];
  const meta =
    '<div class="tag">' +
    player(i) +
    '<span class="sep"></span>' +
    text(marker) +
    (timed() && !done
      ? '<span class="sep"></span>' +
        icon('clock') +
        '<span id="seconds">' +
        Math.ceil(game.ms / 1000) +
        ' s</span>'
      : '') +
    '</div>';
  const grid = game.answers
    .map((v, j) => {
      let cls = '',
        symbol = '';
      if (done) {
        if (v === q[2]) {
          cls = 'yes';
          symbol = icon('tick');
        } else if (j === r.pick || (steal && j === steal.pick)) {
          cls = 'no';
          symbol = icon('cross');
        } else cls = 'faint';
      } else if (steal && j === steal.pick) {
        cls = 'no faint';
        symbol = icon('cross');
      }
      return (
        '<button class="slant ans ' +
        cls +
        '" data-act="a' +
        j +
        '" ' +
        (done || (steal && j === steal.pick) ? 'disabled' : '') +
        '><span class="letter">' +
        'ABCD'[j] +
        '</span><span class="word">' +
        text(v) +
        '</span>' +
        symbol +
        '</button>'
      );
    })
    .join('');
  let actions = '',
    status = '';
  if (done) {
    const final = game.pos === game.deck.length - 1;
    status =
      '<span class="msg" role="status" style="color:' +
      (r.win ? 'var(--lime)' : 'var(--miss)') +
      '">' +
      (r.win ? (steal ? 'Ukradeno!' : 'Správně!') : r.pick === -1 ? 'Čas vypršel.' : 'Vedle!') +
      ' ' +
      (r.delta > 0 ? '+' : '') +
      r.delta +
      ' ' +
      (Math.abs(r.delta) === 1 ? 'bod' : r.delta === 0 ? 'bodů' : 'body') +
      '</span>';
    actions = btn(
      'next',
      (final ? 'Výsledky' : 'Na tahu: ' + player(game.order[game.pos + 1])) + ' &nbsp;' + icon('next'),
      'action slant next'
    );
  } else {
    const note = steal
      ? player(steal.from) + ' vedle. ' + player(steal.by) + ' může ukrást bod.'
      : game.extra
        ? 'Rozhodující otázka'
        : lastRound()
          ? 'Dvojnásobek bodů'
          : '';
    status = '<span class="msg">' + note + '</span>';
    actions = btn('pause', icon('pause') + 'Pauza', 'chip');
  }
  render(
    done ? 'done' : 'ask',
    (timed() && !done ? '<div class="timer"></div>' : '') +
      scoreBar() +
      '<section class="question">' +
      meta +
      '<div class="prompt"><h2 tabindex="-1">' +
      text(q[1]) +
      '</h2></div></section><div class="answers">' +
      grid +
      '</div><footer class="turn">' +
      status +
      '<div class="tools">' +
      actions +
      '</div></footer>',
    done ? 'next' : null,
    'match'
  );
  stage.style.setProperty('--tone', colors[i]);
  if (timed() && !done) {
    until = Date.now() + game.ms;
    let shownSecond = -1;
    const tick = () => {
      if (state !== 'ask') return;
      game.ms = Math.max(0, until - Date.now());
      if (!game.ms) {
        answer(-1);
        return;
      }
      const second = Math.ceil(game.ms / 1000);
      if (second === shownSecond) return;
      shownSecond = second;
      $('#seconds').textContent = second + ' s';
      $('.timer').style.transform = 'scaleX(' + second / 20 + ')';
    };
    clock = setInterval(tick, 120);
    tick();
  }
}
function answer(j) {
  if (state !== 'ask' || game.done) return;
  if (timed() && Date.now() >= until) j = -1;
  if (game.steal && j === game.steal.pick) return;
  const win = game.answers[j] === current()[2],
    delta = win ? (lastRound() && !game.steal ? 2 : 1) : 0;
  if (!win && canSteal()) {
    const from = team();
    game.steal = { from, by: (from + 1) % game.opt.teams, pick: j, value: game.answers[j] };
    ignoreOK = Date.now() + 600;
    saved();
    play('wrong');
    return board();
  }
  game.scores[team()] += delta;
  game.result = { pick: j, value: game.answers[j] || '', delta, win };
  if (game.steal) Object.assign(game.result, { by: game.steal.by, first: game.steal.value });
  game.history.push(game.result);
  game.done = true;
  locked = Date.now() + 350;
  saved();
  play(win ? 'right' : 'wrong');
  board();
}
function pause() {
  if (timed()) game.ms = Math.max(0, until - Date.now());
  saved();
  quiet();
  render(
    'paused',
    toolbarNT(back('unpause')) +
      '<div class="panel">' +
      face(team()) +
      '<h2>Pauza</h2><p>' +
      player(team()) +
      ' · Otázka ' +
      (game.pos + 1) +
      ' z ' +
      game.deck.length +
      '</p><div class="stack">' +
      btn('resume', 'Pokračovat', 'action slant primary') +
      btn('home', 'Hlavní menu') +
      '</div></div>' +
      footer(persistent ? 'Partie je uložená' : ''),
    'resume'
  );
}
function leaders() {
  const top = Math.max(...game.scores);
  return game.scores.map((s, i) => (s === top ? i : -1)).filter((i) => i >= 0);
}
function shootout() {
  const ids = leaders(),
    extra = drawDeck(ids.length, game.deck);
  if (extra.length < ids.length) return finish(false);
  game.deck.push(...extra);
  game.order.push(...ids);
  game.pos++;
  game.extra++;
  ask();
}
function recordKey() {
  const c = game.opt;
  // Scores earned with the former bonus rules belong to a separate leaderboard.
  const prefix = c.mode === 0 && !game.legacyScore ? 'nt.best.final.' : 'nt.best.';
  return prefix + JSON.stringify([c.mode, c.rounds, c.topic].concat(c.level ? [c.level] : []));
}
function finish(music = true, f) {
  const best = leaders(),
    solo = game.opt.teams === 1,
    n = game.opt.rounds;
  const tie = best.length > 1;
  const target = n + (game.opt.mode === 0 ? (game.legacyScore ? 3 : 1) : 0);
  let headline = solo ? game.scores[0] + ' / ' + target : tie ? 'Remíza!' : player(best[0]) + ' vítězí!';
  const available = tie && drawDeck(best.length, game.deck).length === best.length;
  if (solo && game.record === undefined) {
    const prev = read(recordKey(), null);
    game.record = prev === null ? game.scores[0] : Math.max(prev.best, game.scores[0]);
    write(recordKey(), { best: game.record });
  }
  const sub = solo
    ? 'Správně ' + game.history.filter((r) => r.win).length + ' z ' + n + ' · Rekord ' + game.record
    : tie
      ? available
        ? 'Stejné skóre. Každý z lídrů dostane ještě jednu otázku za bod.'
        : 'V sadě už není dost otázek pro rozstřel.'
      : 'Správné odpovědi vítěze: ' +
        game.history.filter((v, j) => v.win && (v.by === undefined ? game.order[j] : v.by) === best[0]).length;
  const rows = game.scores
    .map((v, i) => i)
    .sort((a, b) => game.scores[b] - game.scores[a])
    .map(
      (i) =>
        '<div class="rank"><small>' +
        (1 + game.scores.filter((v) => v > game.scores[i]).length) +
        '.</small>' +
        face(i, best.includes(i) ? 'yay' : '') +
        '<span>' +
        player(i) +
        '</span><b style="color:' +
        colors[i] +
        '">' +
        game.scores[i] +
        '</b></div>'
    )
    .join('');
  write('nt.match', null);
  if (music) play('final');
  render(
    'end',
    toolbarNT() +
      '<div class="bodygrid"><div class="left"><div class="kicker">' +
      modeNames[game.opt.mode] +
      ' · ' +
      Difficulty.labels[game.opt.level] +
      '</div><h2>' +
      headline +
      '</h2><p>' +
      sub +
      '</p><div class="stack">' +
      (available ? btn('tie', 'Rozstřel', 'action slant primary') : '') +
      btn('again', 'Hrát znovu', 'action slant' + (available ? '' : ' primary')) +
      btn('review', 'Projít odpovědi') +
      btn('leave', 'Hlavní menu', 'text') +
      '</div></div><div class="stats">' +
      rows +
      '</div></div>' +
      footer(),
    f || (available ? 'tie' : 'again')
  );
}
function review() {
  const j = reviewAt,
    q = game.deck[j],
    r = game.history[j];
  const pick = (k, v, c) =>
    '<div class="choice"><span class="kicker">' +
    k +
    '</span><strong style="color:' +
    c +
    '">' +
    text(v) +
    '</strong></div>';
  render(
    'review',
    toolbarNT(back('backToEnd')) +
      '<div class="tag">' +
      player(game.order[j]) +
      ' · ' +
      (j + 1) +
      ' / ' +
      game.deck.length +
      ' · ' +
      text(q[0]) +
      '</div><div class="prompt"><h2>' +
      text(q[1]) +
      '</h2></div><div>' +
      (r.first ? pick(player(game.order[j]), r.first, 'var(--miss)') : '') +
      pick(
        r.first ? player(r.by) + ' krade' : 'Vaše odpověď',
        r.value || 'Čas vypršel',
        r.win ? 'var(--lime)' : 'var(--miss)'
      ) +
      (r.win ? '' : pick('Správná odpověď', q[2], 'var(--lime)')) +
      (q[7] ? '<p>' + text(q[7]) + '</p>' : '') +
      '</div><footer>' +
      btn('prevReview', icon('left') + ' Předchozí') +
      btn('end', 'Výsledky', 'text') +
      btn('nextReview', 'Další ' + icon('right')) +
      '</footer>',
    'nextReview'
  );
}
function confirmBox(title, sub, cancel, yes) {
  render(
    'confirm',
    '<div></div><div class="panel"><h2>' +
      title +
      '</h2><p>' +
      sub +
      '</p><div class="stack">' +
      btn(cancel, 'Zpět') +
      btn(yes, 'Potvrdit') +
      '</div></div>' +
      footer(),
    cancel
  );
}
function dispatch(a, d = 1) {
  if (a === 'mundo') {
    const television = document.documentElement.classList.contains('tv');
    return location.assign(television ? './mundo.html?tv' : './mundo.html');
  }
  if (a === 'tv') {
    location.href = './tv.html';
    return;
  }
  if (a === 'duel') {
    location.href = './parta.html';
    return;
  }
  if (a === 'sound') {
    sound = !sound;
    write('nt.sound', sound ? 'yes' : 'no');
    if (!sound) quiet();
    else play('right');
    at('sound').outerHTML = soundBtn();
    aim(at('sound'));
    return;
  }
  if (a === 'full') {
    try {
      const doc = document,
        root = doc.documentElement;
      const p =
        doc.fullscreenElement || doc.webkitFullscreenElement
          ? (doc.exitFullscreen || doc.webkitExitFullscreen).call(doc)
          : (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
      if (p) p.catch(() => {});
    } catch (e) {}
    return;
  }
  if (a === 'home') {
    if (state === 'end') game = null;
    menu();
    return;
  }
  if (a === 'new') {
    opt = Object.assign({}, opt, { names: opt.names.slice() });
    if (!pool().length) opt.topic = '*';
    config();
    return;
  }
  if (a === 'rules') return help();
  if (a === 'library') return library();
  if (a === 'load') return upload.click();
  if (a === 'sample' || a === 'export') return exportCsv(a === 'sample');
  if (a === 'reset')
    return confirmBox(
      'Odebrat vlastní sadu?',
      'Vestavěné otázky i průběh hry zůstanou uložené.',
      'library',
      'resetYes'
    );
  if (a === 'resetYes') {
    if (!write('nt.custom', [])) return library('Sadu nelze odebrat. Ukládání není dostupné.');
    custom = [];
    bank = merged([]);
    if (!pool().length) opt.topic = '*';
    return library('Vlastní otázky byly odebrány.');
  }
  if (a === 'teams' || a === 'rounds' || a === 'mode' || a === 'level') return adjust(a, d);
  if (a === 'topic') {
    page = 0;
    return topics();
  }
  if (a === 'topicsNext') {
    page = page + 1 >= Math.ceil(allTopicCount() / 12) ? 0 : page + 1;
    return topics();
  }
  if (a.startsWith('pick')) {
    opt.topic = at(a).dataset.topic;
    return config('topic');
  }
  if (a === 'config') return config('topic');
  if (a === 'names') return names();
  if (a === 'saveNames' || a === 'cancelNames') {
    if (a === 'saveNames') all('input').forEach((el, i) => (opt.names[i] = el.value.trim() || guides[i]));
    return config('names');
  }
  if (a === 'start' && game)
    return confirmBox('Začít novou hru?', 'Rozehraná partie se tím nahradí.', 'cancelStart', 'replace');
  if (a === 'cancelStart') return config();
  if (a === 'start' || a === 'replace') return start();
  if ((a === 'resume' || a === 'unpause') && game) {
    opt = JSON.parse(JSON.stringify(game.opt));
    saved();
    return board();
  }
  if (a === 'pause' && state === 'ask') return pause();
  if (/^a[0-3]$/.test(a)) return answer(+a[1]);
  if (a === 'next' && state === 'done') {
    if (Date.now() < locked) return;
    if (game.pos + 1 === game.deck.length) return finish();
    game.pos++;
    quiet();
    return ask();
  }
  if (a === 'again' || a === 'tie') {
    opt = JSON.parse(JSON.stringify(game.opt));
    if (a === 'tie') return shootout();
    if (!pool().length) {
      opt.topic = '*';
      game = null;
      return config('topic');
    }
    game = null;
    return start();
  }
  if (a === 'leave') {
    game = null;
    menu();
    return;
  }
  if (a === 'review') {
    reviewAt = 0;
    return review();
  }
  if (a === 'end' || a === 'backToEnd') return finish(false, 'review');
  if (a === 'prevReview' || a === 'nextReview') {
    reviewAt = (reviewAt + (a === 'nextReview' ? 1 : -1) + game.deck.length) % game.deck.length;
    return review();
  }
}
function allTopicCount() {
  return (opt.level ? 1 : 2) + (custom.length ? 1 : 0) + new Set(pool('*').map((q) => q[0])).size;
}
// Use spatial focus for d-pads and ignore repeated OK events from remotes.
function move(k) {
  const nodes = controls(),
    el = document.activeElement,
    act = el.dataset.act || '';
  const horizontal = k === 'ArrowLeft' || k === 'ArrowRight',
    dir = k === 'ArrowLeft' || k === 'ArrowUp' ? -1 : 1;
  if (horizontal && ['mode', 'teams', 'rounds', 'level'].includes(act)) return adjust(act, dir);
  if (state === 'configPage') {
    if (act === 'start' && (k === 'ArrowRight' || k === 'ArrowDown')) return aim(at('teams'));
    if ((act === 'teams' && k === 'ArrowUp') || (act === 'names' && k === 'ArrowDown'))
      return aim(at(at('start').disabled ? 'home' : 'start'));
    if (act === 'topic' && k === 'ArrowRight') return dispatch('topic');
    if (['topic', 'names'].includes(act) && k === 'ArrowLeft')
      return aim(at(at('start').disabled ? 'home' : 'start'));
  }
  if (state === 'names' && act === 'saveNames' && (k === 'ArrowRight' || k === 'ArrowDown'))
    return aim(all('input')[0]);
  if (state === 'review' && horizontal) return dispatch(dir === 1 ? 'nextReview' : 'prevReview');
  if (state === 'ask') {
    const column = matchMedia('(max-aspect-ratio:6/5)').matches;
    // While stealing, one answer is already crossed out. Its neighbour takes over.
    const aimAnswer = (n) => aim(at('a' + (game.steal && n === game.steal.pick ? (column ? (n + 1) % 4 : n ^ 1) : n)));
    if (act === 'pause') return aimAnswer(dir > 0 ? 0 : 3);
    if (!/^a[0-3]$/.test(act)) {
      // The grid starts neutral. Honour the first direction on a two-column screen.
      if (column) return aimAnswer(dir > 0 ? 0 : 3);
      return aimAnswer(k === 'ArrowRight' ? 1 : k === 'ArrowDown' ? 2 : 0);
    }
    const index = Number(act[1]);
    if (column || !horizontal) {
      let next = index + dir * (column ? 1 : 2);
      if (column && game.steal && next === game.steal.pick) next += dir;
      return next < 0 || next > 3 ? aim(at('pause')) : aimAnswer(next);
    }
    return aimAnswer(index ^ 1);
  }
  if (!nodes.includes(el)) return aim(nodes[0]);
  const box = el.getBoundingClientRect(),
    x = box.left + box.width / 2,
    y = box.top + box.height / 2;
  let target = null,
    best = Infinity;
  nodes.forEach((o) => {
    if (o === el) return;
    const r = o.getBoundingClientRect(),
      dx = r.left + r.width / 2 - x,
      dy = r.top + r.height / 2 - y;
    const along = (horizontal ? dx : dy) * dir,
      side = Math.abs(horizontal ? dy : dx);
    if (along < 2) return;
    const dist = along + side * 2;
    if (dist < best) {
      best = dist;
      target = o;
    }
  });
  aim(target || nodes[(nodes.indexOf(el) + dir + nodes.length) % nodes.length]);
}
function goBack() {
  if (state === 'ask') pause();
  else if (state === 'paused') board();
  else if (state === 'done') menu();
  else if (state === 'names') config('names');
  else if (state === 'topics') config('topic');
  else if (state === 'confirm') dispatch(controls()[0].dataset.act);
  else if (state === 'review') finish(false, 'review');
  else if (state === 'end') {
    game = null;
    menu();
  } else if (state !== 'home') menu();
}
stage.addEventListener('focusin', (e) => {
  const a = e.target.dataset.act || '';
  if (state === 'ask' && /^a[0-3]$/.test(a)) {
    const index = Number(a[1]);
    all('.pupil').forEach((p) =>
      p.setAttribute(
        'transform',
        'translate(' + (index % 2 ? 1 : -2) + ' ' + (index < 2 ? 0 : 3) + ')'
      )
    );
  }
});
// Keep remote navigation in place when a motion remote clicks the background.
stage.addEventListener('mousedown', (e) => {
  if (!e.target.closest('button,input,label')) e.preventDefault();
});
stage.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  const left = e.target.closest('.value .icon');
  dispatch(b.dataset.act, left && left === b.querySelector('svg') ? -1 : 1);
});
document.addEventListener('keydown', (e) => {
  const codes = {
    13: 'Enter',
    49: '1',
    50: '2',
    51: '3',
    52: '4',
    27: 'Escape',
    37: 'ArrowLeft',
    38: 'ArrowUp',
    39: 'ArrowRight',
    40: 'ArrowDown',
    461: 'Escape',
    10009: 'Escape',
  };
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  const k = codes[e.keyCode] || e.key || '';
  if (e.target.tagName === 'INPUT') {
    if (k === 'Enter' || k === 'Escape') {
      e.preventDefault();
      aim(at('saveNames'));
    } else if (k === 'ArrowDown' || k === 'ArrowUp') {
      e.preventDefault();
      move(k);
    }
    return;
  }
  if (k === 'Escape' || k === 'Backspace' || k === 'BrowserBack' || k === 'GoBack') {
    if (state === 'home') return;
    e.preventDefault();
    if (!e.repeat) goBack();
    return;
  }
  if (k === 'Enter' || k === ' ' || k === 'Select') {
    e.preventDefault();
    if (!e.repeat) {
      const el = document.activeElement;
      if (state === 'ask' && Date.now() < ignoreOK) return;
      if (controls().includes(el)) dispatch(el.dataset.act);
      else aim(controls()[0]);
    }
    return;
  }
  if (/^Arrow/.test(k)) {
    e.preventDefault();
    ignoreOK = 0;
    move(k);
    return;
  }
  if (e.repeat) return;
  if (state === 'ask' && /^[1-4]$/.test(k)) {
    e.preventDefault();
    answer(+k - 1);
  }
  if (k === 'p' || k === 'P') {
    if (state === 'ask') pause();
    else if (state === 'paused') board();
  }
  if (k === 'f' || k === 'F') dispatch('full');
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    quiet();
    if (state === 'ask' && timed()) pause();
  }
});
window.addEventListener('pagehide', () => {
  if (state === 'ask' || state === 'done' || state === 'paused') saved();
});
window.addEventListener('resize', size);
['fullscreenchange', 'webkitfullscreenchange'].forEach((k) =>
  document.addEventListener(k, () => {
    const f = at('full');
    if (f) {
      const focus = f === document.activeElement;
      f.outerHTML = fullBtn();
      if (focus) aim(at('full'));
    }
    size();
  })
);
if (document.fonts) document.fonts.ready.then(fit);
write('nt.sound', sound ? 'yes' : 'no');
size();
menu();
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !window.embeddedAudio) {
  const worker = navigator.serviceWorker;
  // Switch releases at the menu, never while a player is reading a question.
  if (worker.controller) {
    worker.addEventListener('controllerchange', () => {
      if (state === 'home') location.reload();
    }, { once: true });
  }
  worker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});
}
