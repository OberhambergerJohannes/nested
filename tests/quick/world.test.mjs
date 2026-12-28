// The world simulation, through the same messages the game client sends: a new valley, time and days,
// gathering, the shop, crafting, planting, nests, watching birds, several players, and saving.
import { describe, test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { soloWorld, attach, loadSim, plain } from '../helpers/sim.mjs';

const TS = 16;
let S, w, p, G;
// a fresh solo world for every test (map generation takes ~0.3 s)
beforeEach(() => {
  S = soloWorld();
  w = S.world; p = S.player; G = S.sim.get.bind(S.sim);
});
const noErrors = () => assert.deepEqual(S.sim.errors, [], 'the world logged errors');
const objs = (type, kind) => [...w.objs.values()].filter((o) => o.type === type && (!kind || o.kind === kind));
const standBelow = (o) => { p.x = o.x * TS + 8; p.y = (o.y + 1) * TS + 10; };
const standNear = (x, y) => { p.x = x * TS + 8; p.y = (y + 2) * TS + 4; }; // two tiles below a tile, within reach
const setClock = (min) => { w.time.min = min; w.msAcc = 0; };
const nearNpc = (id) => { const n = G('npcPos')(id, w.clockMin()); p.x = n.x * TS; p.y = n.y * TS + 20; };
function tileWhere(test) {
  for (let i = 0; i < w.tiles.length; i++) { const x = i % G('MAP_W'), y = Math.floor(i / G('MAP_W')); if (test(x, y, i)) return [x, y]; }
  return null;
}

describe('a new valley', () => {
  test('the same seed always makes the same map, another seed a different one', () => {
    // (the day's loose twigs and feathers are random; the map itself must follow the seed, saves rely on it)
    const gen = G('generateMap'), enc = G('b64encode');
    const map = (seed) => { const m = gen(seed); return JSON.stringify([enc(m.tiles), enc(m.grass), m.objs.map((o) => [o.type, o.kind, o.x, o.y])]); };
    assert.equal(map(777), map(777));
    assert.notEqual(map(777), map(778));
  });

  test('starts in spring at dawn, with coins, wood, the starter kit and a welcome letter', () => {
    assert.deepEqual(plain(w.time), { min: G('DAY_START'), day: 1, season: 0, year: 1 });
    assert.equal(w.coins, 250);
    assert.equal(w.mats.wood, 5);
    assert.deepEqual(plain(p.inv), plain(G('starterInventory')()));
    assert.equal(w.mail.length, 1);
    assert.equal(w.mail[0].read, false);
    assert.equal(G('tutorialStep')(w), 'mail');
    assert.deepEqual(Object.keys(w.journal).sort(), plain(G('SPECIES').map((s) => s.id)).sort());
    assert.ok(!G('feetBlocked')(w, p.x, p.y), 'the player starts on free ground');
    noErrors();
  });

  test('every building of the village is there', () => {
    for (const k of Object.keys(G('BUILDINGS'))) assert.ok(G('firstObj')(w, 'building', k), 'missing building ' + k);
  });

  test('a new player gets everything in the welcome message', () => {
    const welcome = S.events.find((e) => e.msg.t === 'welcome');
    assert.ok(welcome, 'no welcome message');
    const snap = welcome.msg.snap;
    for (const k of ['tiles', 'grass', 'objs', 'time', 'coins', 'mats', 'journal', 'mail', 'players', 'inv', 'stats', 'badges']) assert.ok(k in snap, 'snapshot lacks ' + k);
    assert.equal(snap.you, 'L');
  });
});

describe('time and days', () => {
  test('the clock runs while someone plays', () => {
    const t0 = w.time.min;
    S.minutes(90);
    assert.equal(w.time.min, t0 + 90);
  });

  test('a solo player can pause the game (menus), a co-op game keeps running', () => {
    S.act('pause', { v: true });
    const t0 = w.time.min;
    S.minutes(30);
    assert.equal(w.time.min, t0, 'paused alone');
    w.join('G2', S.sim.parse('{"token":"friend","name":"Mia"}'));
    S.minutes(30);
    assert.equal(w.time.min, t0 + 30, 'a second player keeps the clock going');
  });

  test('a season lasts ' + 7 + ' days and a year four seasons; each season sends a letter', () => {
    const days = G('DAYS_PER_SEASON');
    const letters = () => w.mail.map((l) => l.title);
    for (let i = 0; i < days; i++) S.nextDay();
    assert.deepEqual(plain(w.time), { min: G('DAY_START'), day: 1, season: 1, year: 1 });
    assert.ok(letters().includes(G('LETTERS').summer.title), 'no summer letter');
    for (let i = 0; i < 3 * days; i++) S.nextDay();
    assert.deepEqual(plain(w.time), { min: G('DAY_START'), day: 1, season: 0, year: 2 });
    assert.equal(w.stats.days, 1 + 4 * days);
    noErrors();
  });

  test('the day ends when everyone has gone to bed', () => {
    const cottage = G('firstObj')(w, 'building', 'cottage');
    standBelow(cottage);
    const friend = attach(S.sim, w, { pid: 'G2', token: 'friend', playerName: 'Mia' }).player;
    friend.x = p.x; friend.y = p.y;
    S.act('sleep', { v: true });
    assert.equal(w.time.day, 1, 'one of two players asleep: the day goes on');
    S.send({ t: 'act', a: 'sleep', v: true }, 'G2');
    assert.equal(w.time.day, 2, 'everyone asleep: a new day');
    assert.equal(w.time.min, G('DAY_START'));
    assert.ok(!p.sleep && !friend.sleep, 'everyone wakes up');
    noErrors();
  });

  test('you can only go to bed at your cottage', () => {
    p.x = 20; p.y = 20;
    S.act('sleep', { v: true });
    assert.equal(p.sleep, false);
  });

  test('the world asks to be saved every new day', () => {
    let saves = 0;
    w.onSave = () => saves++;
    S.nextDay();
    assert.equal(saves, 1);
  });
});

describe('gathering', () => {
  test('shaking a tree gives twigs once a day', () => {
    const tree = objs('tree').find((o) => o.st >= 2 && o.kind === 'oak' && G('quickOp')(w, o)?.op === 'shake');
    standBelow(tree);
    const before = w.mats.twig;
    S.act('use', { id: tree.id, op: 'shake' });
    const after = w.mats.twig;
    assert.ok(after > before, 'no twigs');
    S.act('use', { id: tree.id, op: 'shake' });
    assert.equal(w.mats.twig, after, 'shaken twice on one day');
    S.nextDay();
    standBelow(tree);
    S.act('use', { id: tree.id, op: 'shake' });
    assert.ok(w.mats.twig > after, 'not again the next day');
    noErrors();
  });

  test('cutting long grass gives grass and leaves it short', () => {
    const [x, y] = tileWhere((x, y, i) => w.grass[i] === 2 && G('tileOp')(w, x, y)?.op === 'cut');
    standNear(x, y);
    S.act('tile', { x, y, op: 'cut' });
    assert.equal(w.mats.grass, 1);
    assert.equal(w.grass[G('tIdx')(x, y)], 0);
  });

  test('scooping mud works once per spot and day', () => {
    const [x, y] = tileWhere((x, y, i) => w.tiles[i] === G('T').MUD && G('tileOp')(w, x, y)?.op === 'mud');
    standNear(x, y);
    S.act('tile', { x, y, op: 'mud' });
    S.act('tile', { x, y, op: 'mud' });
    assert.equal(w.mats.mud, 1);
  });

  test('nothing can be gathered from out of reach', () => {
    const tree = objs('tree').find((o) => o.st >= 2 && G('quickOp')(w, o)?.op === 'shake');
    p.x = tree.x * TS + 300; p.y = tree.y * TS;
    S.act('use', { id: tree.id, op: 'shake' });
    assert.equal(w.mats.twig, 0);
  });
});

describe('the shop and the workbench', () => {
  test('Basil sells seeds for coins, and only when you are at his shop', () => {
    setClock(12 * 60);
    const seeds = G('ITEMS').seed_wildflower;
    p.x = 20; p.y = 20;
    S.act('buy', { k: 'seed_wildflower', n: 2 });
    assert.equal(w.coins, 250, 'bought from far away');
    nearNpc('basil');
    S.act('buy', { k: 'seed_wildflower', n: 2 });
    assert.equal(w.coins, 250 - 2 * seeds.price);
    assert.equal(p.inv[0].n, 7);
    noErrors();
  });

  test('you cannot spend coins you do not have', () => {
    setClock(12 * 60);
    nearNpc('basil');
    w.coins = 10;
    S.act('buy', { k: 'sap_apple', n: 1 });
    assert.equal(w.coins, 10);
    assert.ok(S.toasts().includes('Not enough coins.'));
  });

  test('selling pays the sell price', () => {
    setClock(12 * 60);
    nearNpc('basil');
    const price = G('itemSellPrice')('seed_wildflower');
    S.act('sell', { slot: 0, n: 2 });
    assert.equal(w.coins, 250 + 2 * price);
    assert.equal(p.inv[0].n, 3);
  });

  test('crafting a nest box uses wood', () => {
    const r = G('RECIPES').find((x) => x.id === 'box_small');
    S.act('craft', { r: 'box_small' });
    assert.equal(w.mats.wood, 5 - r.mats.wood);
    assert.ok(p.inv.some((s) => s && s.k === 'box_small'));
    w.mats.wood = 0;
    S.act('craft', { r: 'box_small' });
    assert.equal(p.inv.filter((s) => s && s.k === 'box_small').reduce((n, s) => n + s.n, 0), 1, 'crafted without wood');
    noErrors();
  });
});

describe('planting and placing', () => {
  test('a seed planted on free ground grows into a plant', () => {
    const players = [...w.players.values()];
    const [x, y] = tileWhere((x, y) => Math.abs(x * TS - p.x) < 200 && Math.abs(y * TS - p.y) < 200 && G('canPlace')(w, 'seed_wildflower', x, y, players).ok);
    standNear(x, y);
    S.act('place', { slot: 0, x, y });
    const plant = G('objsOnTile')(w, x, y).find((o) => o.type === 'plant');
    assert.ok(plant, 'nothing planted');
    assert.equal(plant.kind, 'wildflower');
    assert.equal(p.inv[0].n, 4);
    assert.equal(w.stats.planted, 1);
    for (let i = 0; i < 12; i++) S.nextDay();
    assert.equal(plant.st, 2, 'did not grow up');
    noErrors();
  });

  test('nothing can be placed on a building', () => {
    const cottage = G('firstObj')(w, 'building', 'cottage');
    standBelow(cottage);
    const n = w.objs.size;
    S.act('place', { slot: 0, x: cottage.x, y: cottage.y });
    assert.equal(w.objs.size, n);
    assert.equal(p.inv[0].n, 5);
  });
});

describe('nests', () => {
  // a shrub where a blackbird nest would work, like the "Where can it nest?" button finds
  const blackbirdShrub = () => objs('shrub').find((o) => {
    const c = G('hostCenter')(o);
    return G('sitesOf')(w, o).includes('shrub') && G('evalNest')(w, G('SPECIES_BY_ID').blackbird, c[0], c[1], 0).ok;
  });

  test('a blackbird nest goes from built to fledged, and the species counts as nested', () => {
    w.journal.blackbird.h = 3;
    Object.assign(w.mats, { twig: 10, grass: 10, mud: 10 });
    const shrub = blackbirdShrub();
    assert.ok(shrub, 'no shrub where a blackbird would nest');
    standBelow(shrub);
    S.act('nest', { host: shrub.id, sp: 'blackbird' });
    const nest = objs('nest', 'blackbird')[0];
    assert.ok(nest, 'no nest built');
    assert.ok(S.toasts().some((t) => t.includes('built a Eurasian Blackbird nest')));
    const coins = w.coins, seen = [nest.st];
    for (let d = 0; d < 10 && w.journal.blackbird.n === 0; d++) { S.nextDay(); if (seen.at(-1) !== nest.st) seen.push(nest.st); }
    assert.equal(w.journal.blackbird.n, 1, 'never fledged: ' + seen.join(' > '));
    for (const st of ['eggs', 'chicks']) assert.ok(seen.includes(st), 'skipped the ' + st + ' stage: ' + seen.join(' > '));
    assert.ok(w.coins > coins, 'no conservation grant');
    assert.equal(w.stats.fledged, 1);
    noErrors();
  });

  test('you cannot build a nest you have not learned, or without materials', () => {
    const shrub = blackbirdShrub();
    standBelow(shrub);
    S.act('nest', { host: shrub.id, sp: 'blackbird' });
    assert.equal(objs('nest').length, 0);
    assert.ok(S.toasts().some((t) => t.includes('learned this nest')));
    w.journal.blackbird.h = 3;
    S.act('nest', { host: shrub.id, sp: 'blackbird' });
    assert.equal(objs('nest').length, 0);
    assert.ok(S.toasts().includes('Not enough nest materials.'));
  });
});

describe('old nests', () => {
  // a row of free grass tiles to put things on, near the cottage
  const freeRow = (n) => tileWhere((x, y, i) => {
    for (let k = 0; k < n; k++) for (const dy of [0, 1]) { const j = i + k + dy * G('MAP_W'); if (w.tiles[j] !== G('T').GRASS || w.occ[j]) return false; }
    return x + n < G('MAP_W');
  });
  const put = (o) => w.addObj(Object.assign({ pl: 1 }, o));
  const oldNest = (kind, host, at) => w.addObj({ type: 'nest', kind, x: at ? at[0] : host.x, y: at ? at[1] : host.y, host: host ? host.id : 0, slot: 0,
    st: 'old', t: 0, eggs: 0, ch: 0, cl: 0, arr: 0, by: 'Wren', d: 0 });
  const nestIds = () => objs('nest').map((n) => n.id);
  // the lines of the day summaries (sent with the next morning's "welcome")
  const dayLines = () => S.events.filter((e) => e.msg.t === 'welcome' && e.msg.day).flatMap((e) => e.msg.day.lines.map((l) => l[1]));

  test('in a nest box an old nest stays until the box is cleaned out; anywhere else it falls apart by itself', () => {
    const [x, y] = freeRow(3);
    const box = put({ type: 'struct', kind: 'box_small', x, y });
    const owl = put({ type: 'struct', kind: 'owlbox', x: x + 1, y });
    const shrub = objs('shrub').find((o) => o.st >= 2);
    const inBox = oldNest('bluetit', box), reused = oldNest('tawny', owl), natural = oldNest('blackbird', shrub);
    for (let d = 0; d < G('OLD_NEST_DAYS'); d++) S.nextDay();
    assert.ok(w.objs.has(inBox.id), 'the old nest in the nest box went by itself');
    assert.ok(w.objs.has(reused.id), 'an owl nest, which owls come back to, went');
    assert.ok(!w.objs.has(natural.id), 'the old blackbird nest in the shrub is still there');
    assert.ok(dayLines().some((l) => l.includes('fell apart by itself')), 'the day summary does not say so');
    noErrors();
  });

  test('one press cleans out every old nest within reach, and nothing else', () => {
    const [x, y] = freeRow(4);
    const near = [put({ type: 'struct', kind: 'box_small', x, y }), put({ type: 'struct', kind: 'box_medium', x: x + 1, y })].map((b) => oldNest(b.kind === 'box_small' ? 'bluetit' : 'greattit', b));
    const owl = oldNest('tawny', put({ type: 'struct', kind: 'owlbox', x: x + 2, y }));      // owls come back to theirs
    const far = oldNest('bluetit', put({ type: 'struct', kind: 'box_small', x: x + 3, y: y + 1 }));
    const [fx, fy] = tileWhere((tx, ty, i) => w.tiles[i] === G('T').GRASS && !w.occ[i] && Math.abs(tx - x) > 12 && Math.abs(ty - y) < 30);
    far.x = fx; far.y = fy; w.objs.get(far.host).x = fx; w.objs.get(far.host).y = fy;
    standBelow(w.objs.get(near[0].host));
    const xp = p.xp + (p.lvl - 1) * 1000;
    S.act('cleanup');
    for (const n of near) assert.ok(!w.objs.has(n.id), 'an old nest within reach is still there');
    assert.ok(w.objs.has(owl.id), 'the old owl nest was cleaned out, though owls come back to it');
    assert.ok(w.objs.has(far.id), 'a nest out of reach was cleaned out');
    assert.ok(S.toasts().some((t) => t.includes('2 old nests cleaned out')), 'no toast: ' + S.toasts().join(' | '));
    assert.ok(p.xp + (p.lvl - 1) * 1000 > xp, 'no experience for cleaning');
    noErrors();
  });

  test('a new nest can go where an old one is: the old one is cleaned out first', () => {
    const [x, y] = freeRow(2);
    const box = put({ type: 'struct', kind: 'box_small', x, y });
    const old = oldNest('bluetit', box);
    w.journal.bluetit.h = 3;
    Object.assign(w.mats, { moss: 10, feather: 10, wool: 10, herbs: 10 });
    standBelow(box);
    S.act('nest', { host: box.id, sp: 'bluetit' });
    assert.ok(!w.objs.has(old.id), 'the old nest is still there');
    const fresh = objs('nest', 'bluetit');
    assert.equal(fresh.length, 1);
    assert.equal(fresh[0].st, 'built');
    assert.ok(S.toasts().some((t) => t.includes('cleaned out the old nest first')));
    noErrors();
  });

  test('the same on the ground: an old nest does not block its spot', () => {
    const at = tileWhere((x, y) => G('sitesOf')(w, { tile: [x, y] }).includes('ground'));
    assert.ok(at, 'no long grass by the water');
    const old = oldNest('mallard', null, at);
    assert.ok(G('sitesOf')(w, { tile: at }).includes('ground'), 'the old nest still blocks the site');
    w.journal.mallard.h = 3;
    Object.assign(w.mats, { grass: 10, feather: 10, leaves: 10, reedplume: 10 });
    standNear(at[0], at[1] - 1);
    S.act('nest', { x: at[0], y: at[1], sp: 'mallard' });
    assert.ok(!w.objs.has(old.id), 'the old nest is still there');
    assert.equal(objs('nest', 'mallard').length, 1, 'no new nest: ' + S.toasts().join(' | '));
    noErrors();
  });

  test('a nest in use is never cleaned out, and still takes up the spot', () => {
    const [x, y] = freeRow(2);
    const box = put({ type: 'struct', kind: 'box_small', x, y });
    const busy = oldNest('bluetit', box);
    busy.st = 'eggs';
    w.journal.bluetit.h = 3;
    Object.assign(w.mats, { moss: 10, feather: 10, wool: 10, herbs: 10 });
    standBelow(box);
    S.act('cleanup');
    S.act('nest', { host: box.id, sp: 'bluetit' });
    assert.deepEqual(nestIds(), [busy.id]);
    assert.ok(S.toasts().some((t) => t.includes('no room')));
    noErrors();
  });
});

describe('the tutorial', () => {
  test('reading the welcome letter and talking to Ada gives the first blueprint', () => {
    S.act('mail', { id: w.mail[0].id });
    assert.equal(G('tutorialStep')(w), 'ada');
    nearNpc('ada');
    S.act('talk', { npc: 'ada' });
    assert.equal(w.journal.blackbird.h, 3, 'Ada gives the three blackbird clues');
    assert.equal(G('tutorialStep')(w), 'gather');
    assert.ok(S.sent('dlg').length > 0, 'no dialogue opened');
    noErrors();
  });
});

describe('watching birds', () => {
  test('watching a visitor gives experience and marks it as seen', () => {
    const v = w.visitors.find((x) => !G('SPECIES_BY_ID')[x.sp].ambient);
    assert.ok(v, 'no visiting birds on day 1');
    const xp = p.xp;
    S.act('obs', { sp: v.sp });
    assert.ok(p.xp > xp || p.lvl > 1, 'no experience');
    assert.equal(w.journal[v.sp].seen, true);
    noErrors();
  });

  test('birds that are not visiting cannot be watched', () => {
    const away = G('SPECIES').find((sp) => !w.visitors.some((v) => v.sp === sp.id));
    const xp = p.xp;
    S.act('obs', { sp: away.id });
    assert.equal(p.xp, xp);
    assert.ok(!w.journal[away.id].seen);
  });

  test('seeing a male and a female: recorded once each, both give a toast and experience', () => {
    w.visitors.push({ sp: 'blackbird', role: 'res' });
    S.act('obs', { sp: 'blackbird', sx: 'f' });
    assert.equal(w.stats.sexes.blackbird, 2);
    const xp = p.xp + (p.lvl - 1) * 1e6;
    S.act('obs', { sp: 'blackbird', sx: 'm' });
    assert.equal(w.stats.sexes.blackbird, 3);
    assert.ok(S.toasts().some((t) => t.includes('both the male and the female Eurasian Blackbird')));
    assert.ok(p.xp + (p.lvl - 1) * 1e6 > xp);
    // look-alikes and nonsense are ignored; a common bird's sex is reported on its own
    w.visitors.push({ sp: 'robin', role: 'res' });
    S.act('obs', { sp: 'robin', sx: 'f' });
    S.act('obs', { sp: 'blackbird', sx: 'x' });
    S.act('sexobs', { sp: 'sparrow', sx: 'm' });
    S.act('sexobs', { sp: 'blackbird', sx: 'f' }); // only common birds this way
    assert.deepEqual(plain(w.stats.sexes), { blackbird: 3, sparrow: 1 });
    noErrors();
  });

  test('the "Telling Them Apart" badge comes with the 12th bird seen as both', () => {
    const dimorphic = [...G('SPECIES'), ...G('AMBIENT'), ...G('RARE')].filter((b) => G('canSex')(b.id)).map((b) => b.id);
    w.stats.sexes = {};
    for (const id of dimorphic.slice(0, 11)) w.stats.sexes[id] = 3;
    const sparrow = dimorphic.includes('sparrow') && !dimorphic.slice(0, 11).includes('sparrow');
    assert.ok(sparrow, 'test needs the House Sparrow to be the 12th');
    S.act('sexobs', { sp: 'sparrow', sx: 'm' });
    S.act('sexobs', { sp: 'sparrow', sx: 'f' });
    assert.ok(w.badges.pairs != null, 'badge not earned');
    noErrors();
  });
});

describe('several players', () => {
  test('players join and leave; a returning player gets their bag and place back', () => {
    const mia = attach(S.sim, w, { pid: 'G2', token: 'friend', playerName: 'Mia' });
    assert.equal(w.players.size, 2);
    assert.ok(S.toasts().some((t) => t.includes('Mia arrived')));
    const m = mia.player;
    m.inv[5] = S.sim.parse('{"k":"apple","n":3}');
    m.x = 900; m.y = 500;
    w.leave('G2');
    assert.equal(w.players.size, 1);
    const back = w.join('G3', S.sim.parse('{"token":"friend","name":"Mia"}'));
    assert.deepEqual([back.x, back.y], [900, 500]);
    assert.deepEqual(plain(back.inv[5]), { k: 'apple', n: 3 });
  });

  test('the same browser in two tabs gets two identities', () => {
    const second = w.join('G2', S.sim.parse('{"token":"tester","name":"Tester"}'));
    assert.notEqual(second.token, p.token);
  });

  test('chat messages are cleaned and kept short', () => {
    S.act('chat', { text: '  hello\u0007 there  ' });
    S.act('chat', { text: 'x'.repeat(500) });
    S.act('chat', { text: '   ' });
    const chats = S.sent('chat').filter((e) => e[1] === 'Tester').map((e) => e[2]);
    assert.deepEqual(chats, ['hello there', 'x'.repeat(120)]);
  });

  test('names are cleaned', () => {
    S.act('look', { name: '<b>Evil</b>' });
    assert.ok(!/[<>]/.test(p.name), p.name);
  });

  test('a player cannot jump across the map', () => {
    const [x, y] = [p.x, p.y];
    S.send({ t: 'pos', x: x + 1000, y, d: 0 });
    assert.deepEqual([p.x, p.y], [x, y]);
    assert.ok(S.sent('tp').length > 0, 'the client was not told to go back');
    S.send({ t: 'pos', x: x + 20, y: y + 5, d: 2, m: 1 });
    assert.deepEqual([p.x, p.y], [x + 20, y + 5]);
  });
});

describe('the host survives any message', () => {
  test('unknown, incomplete and nonsense messages change nothing and break nothing', () => {
    const before = JSON.stringify(Object.assign(w.serialize(), { savedAt: 0 }));
    const junk = [null, 42, 'x', [], {}, { t: 'act' }, { t: 'act', a: 'nope' }, { t: 'pos' }, { t: 'pos', x: 'a', y: null },
      { t: 'pos', x: Infinity, y: NaN }, { t: 'act', a: 'use', id: 'x' }, { t: 'act', a: 'use', id: 1e12, op: 'shake' },
      { t: 'act', a: 'buy', k: { toString: null }, n: -5 }, { t: 'act', a: 'sell', slot: -1 }, { t: 'act', a: 'sell', slot: 999 },
      { t: 'act', a: 'place', slot: 99, x: -5, y: 1e9 }, { t: 'act', a: 'craft', r: '__proto__' }, { t: 'act', a: 'nest', sp: 'constructor' },
      { t: 'act', a: 'swap', i: -1, j: 1e9 }, { t: 'act', a: 'trash', i: 999 }, { t: 'act', a: 'mail', id: [] }, { t: 'act', a: 'gift', npc: 'nobody', slot: 0 },
      { t: 'act', a: 'talk', npc: '__proto__' }, { t: 'act', a: 'opt', npc: 'ada', o: 'nothing' }, { t: 'act', a: 'travel', k: 'moon' },
      { t: 'act', a: 'board', i: 99 }, { t: 'act', a: 'flock', id: -1 }, { t: 'act', a: 'line', id: 0 }, { t: 'act', a: 'nclear', id: 0 },
      { t: 'act', a: 'obs', sp: 'dodo' }, { t: 'act', a: 'sexobs', sp: '__proto__', sx: 'm' }, { t: 'act', a: 'look', look: 'x' }];
    for (const m of junk) w.handle('L', m === null || typeof m !== 'object' ? m : S.sim.parse(JSON.stringify(m)));
    w.handle('nobody', S.sim.parse('{"t":"act","a":"chat","text":"hi"}'));
    noErrors();
    const after = JSON.stringify(Object.assign(w.serialize(), { savedAt: 0 }));
    assert.ok(after === before, 'the world changed');
  });

  test('keys that only raw network JSON can hold ("__proto__") are harmless', () => {
    for (const raw of ['{"t":"act","a":"buy","k":"seed_wildflower","n":1,"__proto__":null}', '{"__proto__":{"t":"act","a":"craft","r":"box_small"}}',
      '{"t":"act","a":"look","name":"x","look":{"__proto__":{"skin":3},"hair":{"toString":null}}}', '{"t":"pos","x":{"valueOf":null},"y":1}']) w.handle('L', S.sim.parse(raw));
    noErrors();
    assert.equal(w.mats.wood, 5, 'a hidden craft message was run');
    assert.ok(Object.values(p.look).every((v) => Number.isInteger(v)), JSON.stringify(p.look));
    assert.equal(Object.getPrototypeOf(p.look), Object.getPrototypeOf(w.mats), 'the look lost its prototype');
  });
});

describe('saving and loading', () => {
  const strip = (save) => JSON.stringify(Object.assign(save, { savedAt: 0 }));

  test('a saved valley loads back exactly as it was', () => {
    for (let i = 0; i < 3; i++) S.nextDay();
    const saved = strip(w.serialize());
    const again = S.sim.get('World').fromSave(S.sim.parse(saved));
    assert.equal(strip(again.serialize()), saved);
    noErrors();
  });

  test('a returning player finds their things after a reload', () => {
    p.inv[3] = S.sim.parse('{"k":"mushroom","n":2}');
    const loaded = S.sim.get('World').fromSave(S.sim.parse(JSON.stringify(w.serialize())));
    const back = attach(S.sim, loaded).player;
    assert.deepEqual(plain(back.inv[3]), { k: 'mushroom', n: 2 });
  });

  test('saves from before newer features still load (missing fields get their defaults)', () => {
    const save = plain(w.serialize());
    for (const k of ['side', 'found', 'badges', 'board', 'rareLog', 'rare', 'fest', 'festLog', 'featured', 'visitors', 'dug', 'stats', 'log', 'mail']) delete save[k];
    delete save.journal.blackbird;
    delete save.mats.wool;
    const old = S.sim.get('World').fromSave(S.sim.parse(JSON.stringify(save)));
    const s2 = attach(S.sim, old);
    s2.minutes(120);
    s2.nextDay();
    assert.ok(old.journal.blackbird, 'journal entry restored');
    assert.equal(old.mats.wool, 0);
    noErrors();
  });

  test('two separate simulations do not share anything', () => {
    const other = loadSim();
    const w2 = other.get('World').create('Other', 1);
    w2.coins = 1;
    assert.equal(w.coins, 250);
  });
});
