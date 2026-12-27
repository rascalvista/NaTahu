'use strict';
// Rules for the room on the host phone. One revision per accepted action.
const Party = (() => {
  const MAX = 10;
  const validId = (id) => typeof id === 'string' && /^[a-f0-9]{24}$/.test(id);
  const index = (n, max) => Number.isInteger(n) && n >= 0 && n < max;
  const nickname = (s) =>
    typeof s === 'string'
      ? Array.from(
          s
            .normalize('NFC')
            .replace(/[\x00-\x1F\x7F-\x9F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
            .trim()
            .replace(/\s+/g, ' ')
        )
          .slice(0, 14)
          .join('')
      : '';
  const publicKey = (k) => typeof k === 'string' && /^B[A-Za-z0-9+/]{86}=$/.test(k);
  const person = (id, animal, nick, key, pic) => ({
    id,
    animal,
    nick: nickname(nick),
    key,
    pic: !!pic,
    points: 0,
    pick: -1,
    ready: false,
    away: false,
  });
  const create = (id, animal, nick, t, n, key, pic, level = 0) => ({
    level,
    rev: 1,
    match: 0,
    round: 0,
    phase: 'lobby',
    t,
    n,
    item: null,
    players: [person(id, animal, nick, key, pic)],
  });
  const find = (d, id) => d?.players.find((p) => p.id === id);
  const joined = (d, id, animal, nick, key, pic) => {
    if (!publicKey(key) || !validId(id) || !index(animal, MAX)) return 'invalid';
    if (find(d, id)) return 'again';
    if (d.phase !== 'lobby') return 'started';
    if (d.players.length >= MAX) return 'full';
    if (d.players.some((p) => p.animal === animal)) return 'taken';
    d.players.push(person(id, animal, nick, key, pic));
    d.rev++;
    return 'ok';
  };
  function question(d, deck) {
    d.phase = 'ask';
    d.item = deck[d.round];
    d.players.forEach((p) => {
      p.pick = -1;
      p.ready = false;
    });
  }
  function start(d, deck) {
    if (d.phase !== 'lobby' || d.players.length < 2 || d.players.some((p) => p.away) || deck.length !== d.n)
      return false;
    d.players.forEach((p) => (p.points = 0));
    d.match++;
    d.round = 0;
    d.pair = d.players.length === 2;
    question(d, deck);
    d.rev++;
    return true;
  }
  function score(d) {
    if (d.phase !== 'ask') return;
    for (const p of d.players) if (p.pick >= 0 && d.item[1][p.pick] === 0) p.points++;
    d.phase = 'reveal';
  }
  function advance(d, deck) {
    if (d.round + 1 === d.n) {
      d.phase = 'end';
      d.players.forEach((p) => (p.ready = false));
    } else {
      d.round++;
      question(d, deck);
    }
  }
  function lobby(d) {
    d.phase = 'lobby';
    d.item = null;
    d.round = 0;
    d.players.forEach((p) => {
      p.points = 0;
      p.pick = -1;
      p.ready = false;
    });
  }
  function remove(d, id) {
    const at = d.players.findIndex((p) => p.id === id);
    if (at < 1) return false;
    d.players.splice(at, 1);
    if (d.players.length < 2 && d.phase !== 'end') lobby(d);
    else if (d.phase === 'ask' && d.players.every((p) => p.pick !== -1)) score(d);
    d.rev++;
    return true;
  }
  // Repeated or late packets can only apply in their original round and phase.
  function apply(d, id, m, deck) {
    const p = find(d, id),
      host = d.players[0].id === id;
    if (!p || !m || m.phase !== d.phase || m.match !== d.match || m.round !== d.round) return false;
    if (m.kind === 'pick' && d.phase === 'ask' && p.pick === -1 && index(m.value, 4)) {
      p.pick = m.value;
      if (d.players.every((v) => v.pick !== -1)) score(d);
    } else if (m.kind === 'close' && host && d.phase === 'ask' && p.pick !== -1) {
      score(d);
    } else if (m.kind === 'next' && d.phase === 'reveal' && !p.ready && (host || d.pair)) {
      p.ready = true;
      if (!d.pair || d.players.every((v) => v.ready)) advance(d, deck);
    } else if (m.kind === 'force' && d.phase === 'reveal' && host && d.pair) {
      advance(d, deck);
    } else if (m.kind === 'rematch' && d.phase === 'end' && host) lobby(d);
    else return false;
    d.rev++;
    return true;
  }
  function snapshot(d) {
    return {
      ...d,
      players: d.players.map((p) => ({ ...p, pick: d.phase === 'ask' && p.pick !== -1 ? -2 : p.pick })),
    };
  }
  function valid(d, topics, questions) {
    if (
      !d ||
      !index(d.t, topics) ||
      !Difficulty.valid(d.level) ||
      (d.t === 1 && d.level !== 0) ||
      ![3, 5, 10, 15].includes(d.n) ||
      !index(d.round, d.n) ||
      !Number.isSafeInteger(d.rev) ||
      d.rev < 1 ||
      !Number.isSafeInteger(d.match) ||
      d.match < 0 ||
      !['lobby', 'ask', 'reveal', 'end'].includes(d.phase)
    )
      return false;
    const list = d.players;
    if (
      !Array.isArray(list) ||
      !list.length ||
      list.length > MAX ||
      !list.every(
        (p) =>
          p &&
          validId(p.id) &&
          publicKey(p.key) &&
          typeof p.pic === 'boolean' &&
          index(p.animal, MAX) &&
          typeof p.nick === 'string' &&
          p.nick === nickname(p.nick) &&
          index(p.points, d.n + 1) &&
          typeof p.ready === 'boolean' &&
          typeof p.away === 'boolean' &&
          (p.pick === -1 || (d.phase === 'ask' ? p.pick === -2 : index(p.pick, 4)))
      )
    )
      return false;
    if (['animal', 'id'].some((k) => new Set(list.map((p) => p[k])).size !== list.length)) return false;
    if (d.phase === 'lobby') return true;
    const seq = d.item?.[1];
    return (
      typeof d.pair === 'boolean' &&
      index(d.item?.[0], questions) &&
      Array.isArray(seq) &&
      seq.length === 4 &&
      seq.every((x) => index(x, 4)) &&
      new Set(seq).size === 4
    );
  }
  return { MAX, validId, nickname, create, find, joined, start, apply, remove, snapshot, valid };
})();
