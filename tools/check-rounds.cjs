// Run with node tools/check-rounds.cjs. No broker or packages required.
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const context = vm.createContext({});
for (const name of ['obtiznost', 'pravidla', 'tvhra', 'odpocet']) {
  vm.runInContext(readFileSync(join(__dirname, '..', name + '.js'), 'utf8'), context);
}
const [tv, party] = vm.runInContext('[TvHra,Party]', context);
const id = n => String(n).padStart(24, '0');
const key = 'B' + 'x'.repeat(86) + '=';
const seat = animal => ({ key, animal, nick: 'Test ' + animal });
const timer = vm.runInContext('Odpocet', context);
const ask = { phase: 'ask', match: 1, round: 2, sec: 20, left: 14000 };
assert.equal(timer.deadline(ask, ask, 15000, 1260), 15000); // delayed duplicate
assert.equal(timer.deadline(ask, { ...ask, grace: 3000, left: 3000 }, 15000, 2200), 5200);
assert.equal(timer.deadline({ ...ask, paused: true }, ask, 15000, 8000), 22000);
assert.equal(timer.deadline(ask, { ...ask, round: 3 }, 15000, 18000), 32000);
const question = { q: 'Která možnost?', opts: ['A', 'B', 'C', 'D'], ok: 1 };

for (const sec of tv.LIMITS) {
  for (let size = 2; size <= 10; size++) {
    const d = tv.create({ n: 5, sec });
    for (let i = 0; i < size; i++) assert.equal(tv.join(d, id(i), seat(i)), 'ok');
    assert(tv.start(d, Array(5).fill(question)));
    for (const p of d.players) assert(tv.vote(d, p.id, 0));
    tv.syncGrace(d);
    assert.equal(tv.snapshot(d).left, 3000);
    assert.equal(tv.snapshot(d).question, question.q);
    tv.tick(d, 2150);
    assert(tv.vote(d, id(0), 1));
    tv.syncGrace(d);
    assert.equal(tv.snapshot(d).left, 850);
    tv.tick(d, 850);
    assert.equal(d.phase, 'lock');
    assert.equal(tv.snapshot(d).ok, undefined);
    assert(!tv.vote(d, id(0), 2));
    tv.tick(d, 2700);
    assert.equal(tv.snapshot(d).ok, 1);
    assert.equal(d.players[0].points, 1);
    tv.next(d);
    tv.away(d, id(0), true);
    assert.equal(d.cap, id(1));
    for (const p of d.players.slice(1)) tv.vote(d, p.id, 1);
    assert(tv.allIn(d));
    tv.tick(d, 400);
    assert.equal(tv.claim(d, id(20), seat(0)), 'ok');
    tv.syncGrace(d);
    assert.equal(d.grace, 2600);
    assert.equal(tv.find(d, id(20)).points, 1);
    tv.vote(d, id(20), 0);
    tv.syncGrace(d);
    assert.equal(tv.remaining(d), 2600);
    tv.tick(d, 2600);
    tv.tick(d, 2700);
    tv.next(d);
    if (sec) tv.tick(d, d.left - 580);
    for (const p of d.players.slice(1)) tv.vote(d, p.id, 0);
    tv.vote(d, id(20), 0);
    tv.syncGrace(d);
    assert.equal(tv.remaining(d), sec ? 580 : 3000);
    while (d.phase !== 'end') {
      tv.lock(d);
      tv.tick(d, 2700);
      tv.next(d);
    }
    assert(tv.tie(d, question));
    tv.vote(d, id(1), 1);
    tv.lock(d);
    tv.tick(d, 2700);
    tv.next(d);
    assert.equal(tv.leaders(d).length, 1);
    assert.equal(tv.leaders(d)[0].id, id(1));
  }
}

// The guest goes offline after the host has already pressed Next.
const d = party.create(id(0), 0, 'Host', 0, 3, key, false);
party.joined(d, id(1), 1, 'Guest', key, false);
const deck = [0, 1, 2].map(i => [i, [0, 1, 2, 3]]);
assert(party.start(d, deck));
const action = (kind, who) => party.apply(d, id(who),
  { kind, match: d.match, phase: d.phase, round: d.round, value: 0 }, deck);
assert(action('pick', 0));
assert(action('pick', 1));
assert(action('next', 0));
d.players[1].away = true;
party.settle(d, deck);
assert.equal(d.round, 1);
assert(action('pick', 0));
assert.equal(d.phase, 'reveal');
console.log('OK: 36 TV configurations and mobile disconnect.');
