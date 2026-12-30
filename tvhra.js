'use strict';
// Rules for a room run by the TV. Pure state changes, no screen and no network.
const TvHra = (() => {
  const MAX = 10,
    GRACE = 3000, // votes can still change after the last player votes
    SUSPENSE = 2700; // animals run to their answers
  const LENGTHS = [5, 10, 15, 20],
    LIMITS = [0, 15, 20, 30];
  const okKey = (k) => typeof k === 'string' && /^B[A-Za-z0-9+/]{86}=$/.test(k);
  const slot = (n, max) => Number.isInteger(n) && n >= 0 && n < max;
  const create = (set) => ({
    v: 1,
    rev: 1,
    phase: 'lobby',
    match: 0,
    round: 0,
    extra: 0,
    only: null,
    cap: null,
    set: Object.assign({ n: 10, level: 0, topic: '*', sec: 20 }, set),
    deck: [],
    left: 0,
    grace: 0,
    epoch: 0,
    wait: 0,
    players: [],
  });
  const find = (d, id) => d.players.find((p) => p.id === id);
  const item = (d) => d.deck[d.round];
  const voter = (d, p) => !d.only || d.only.includes(p.id);

  function captain(d) {
    const now = find(d, d.cap);
    if (now && !now.away) return;
    const next = d.players.find((p) => !p.away);
    if (next) d.cap = next.id;
    else if (!now) d.cap = null;
  }
  function join(d, id, a) {
    if (!Party.validId(id) || !okKey(a.key) || !slot(a.animal, MAX)) return 'invalid';
    if (find(d, id)) return 'ok';
    if (d.players.length >= MAX) return 'full';
    if (d.players.some((p) => p.animal === a.animal)) return 'taken';
    d.players.push({
      id,
      animal: a.animal,
      nick: Party.nickname(a.nick),
      key: a.key,
      pic: !!a.pic,
      points: 0,
      pick: -1,
      away: false,
      seq: 0,
    });
    captain(d);
    return 'ok';
  }
  // Another browser on the same phone has a new identity. It may take over an empty seat.
  function claim(d, id, a) {
    if (!Party.validId(id) || !okKey(a.key)) return 'invalid';
    if (find(d, id)) return 'ok';
    const p = d.players.find((x) => x.animal === a.animal);
    if (!p || !p.away) return 'taken';
    if (d.only) d.only = d.only.map((v) => (v === p.id ? id : v));
    if (d.cap === p.id) d.cap = id;
    Object.assign(p, { id, key: a.key, pic: !!a.pic, away: false, seq: 0 });
    captain(d);
    return 'ok';
  }
  function remove(d, id) {
    const at = d.players.findIndex((p) => p.id === id);
    if (at < 0) return false;
    d.players.splice(at, 1);
    if (d.only) d.only = d.only.filter((v) => v !== id);
    captain(d);
    return true;
  }
  function away(d, id, gone) {
    const p = find(d, id);
    if (!p || p.away === gone) return false;
    p.away = gone;
    captain(d);
    return true;
  }
  function ask(d) {
    d.phase = 'ask';
    d.left = d.set.sec * 1000;
    d.grace = d.wait = 0;
    d.players.forEach((p) => (p.pick = -1));
  }
  function start(d, deck) {
    if (d.phase !== 'lobby' || !d.players.some((p) => !p.away) || deck.length !== d.set.n) return false;
    d.match++;
    d.round = d.extra = 0;
    d.only = null;
    d.deck = deck;
    d.players.forEach((p) => (p.points = 0));
    ask(d);
    return true;
  }
  function vote(d, id, value) {
    const p = find(d, id);
    if (d.phase !== 'ask' || !p || !voter(d, p) || !slot(value, 4)) return false;
    p.pick = value;
    return true;
  }
  // A player without a connection never holds up the others.
  function allIn(d) {
    const list = d.players.filter((p) => voter(d, p));
    return list.some((p) => p.pick >= 0) && !list.some((p) => !p.away && p.pick < 0);
  }
  // Keep the original deadline, even when the last player answers in the last second.
  function syncGrace(d) {
    if (d.phase !== 'ask') return;
    // A reconnect can still vote, but must not rewind the clock for everyone.
    if (!d.grace && allIn(d)) d.grace = d.set.sec ? Math.min(GRACE, d.left) : GRACE;
  }
  const remaining = (d) => d.phase === 'ask' ? d.grace || d.left : 0;
  function lock(d) {
    if (d.phase !== 'ask') return false;
    d.phase = 'lock';
    d.wait = d.players.some((p) => p.pick >= 0) ? SUSPENSE : 700;
    d.grace = 0;
    return true;
  }
  function reveal(d) {
    if (d.phase !== 'lock') return false;
    d.players.forEach((p) => {
      if (voter(d, p) && p.pick === item(d).ok) p.points++;
    });
    d.phase = 'reveal';
    return true;
  }
  // Advance the clocks by dt milliseconds. Returns true when the phase changes.
  function tick(d, dt) {
    if (d.phase === 'lock') {
      d.wait -= dt;
      return d.wait <= 0 && reveal(d);
    }
    if (d.phase !== 'ask') return false;
    syncGrace(d);
    if (d.set.sec) d.left = Math.max(0, d.left - dt);
    if (d.grace > 0 && d.grace <= dt) return lock(d);
    if (d.grace) d.grace -= dt;
    return d.set.sec > 0 && d.left <= 0 && lock(d);
  }
  const last = (d) => d.extra > 0 || d.round + 1 >= d.set.n;
  function next(d) {
    if (d.phase !== 'reveal') return false;
    if (last(d)) d.phase = 'end';
    else {
      d.round++;
      ask(d);
    }
    return true;
  }
  function leaders(d) {
    const top = Math.max.apply(null, d.players.map((p) => p.points).concat(0));
    return d.players.filter((p) => p.points === top);
  }
  const tied = (d) => d.phase === 'end' && leaders(d).filter((p) => !p.away).length > 1;
  // Shoot-out: one more question for the leaders only, until one of them is ahead.
  function tie(d, extra) {
    if (!tied(d) || !extra) return false;
    d.only = leaders(d).map((p) => p.id);
    d.deck.push(extra);
    d.round = d.deck.length - 1;
    d.extra++;
    ask(d);
    return true;
  }
  function lobby(d) {
    d.phase = 'lobby';
    d.round = d.extra = 0;
    d.only = null;
    d.deck = [];
    d.players = d.players.filter((p) => !p.away);
    d.players.forEach((p) => {
      p.points = 0;
      p.pick = -1;
    });
    captain(d);
  }
  // Phones get answers, never the correct one before the reveal.
  function snapshot(d, more) {
    const open = d.phase === 'reveal',
      q = item(d);
    const s = {
      v: 1,
      rev: d.rev,
      phase: d.phase,
      match: d.match,
      round: d.round,
      n: d.set.n,
      extra: d.extra,
      sec: d.set.sec,
      epoch: d.epoch || 0,
      left: Math.ceil(remaining(d)),
      grace: Math.ceil(d.grace),
      cap: d.cap,
      last: last(d),
      tied: tied(d),
      players: d.players.map((p) => {
        const v = {
          id: p.id,
          animal: p.animal,
          nick: p.nick,
          points: p.points,
          away: p.away,
          seq: p.seq,
          accepted: p.accepted || 0,
          voted: p.pick >= 0,
        };
        if (open) v.pick = p.pick;
        return v;
      }),
    };
    if (d.only) s.only = d.only;
    if (q && ['ask', 'lock', 'reveal'].includes(d.phase)) {
      s.cat = q.cat;
      s.question = q.q;
      s.opts = q.opts;
      if (q.es) s.es = q.es;
    }
    if (open) s.ok = q.ok;
    return Object.assign(s, more);
  }
  return {
    MAX,
    LENGTHS,
    LIMITS,
    create,
    find,
    item,
    voter,
    join,
    claim,
    remove,
    away,
    start,
    vote,
    allIn,
    syncGrace,
    remaining,
    lock,
    tick,
    next,
    last,
    leaders,
    tied,
    tie,
    lobby,
    snapshot,
  };
})();
