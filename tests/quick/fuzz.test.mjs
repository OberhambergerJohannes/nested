// Random players send thousands of random — and deliberately broken — messages over several game days, with
// saves and reloads in between. The host must never throw, everything it sends must be valid JSON, and the
// world must stay consistent. In co-op any guest can send anything, so this protects every host.
//
// A failure prints its seed; repeat it with   FUZZ_SEED=<seed> node --test tests/quick/fuzz.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSim } from '../helpers/sim.mjs';
import { worldProblems } from '../helpers/check.mjs';

const SEEDS = process.env.FUZZ_SEED ? [+process.env.FUZZ_SEED] : [1, 2, 3, 4];
const STEPS = +(process.env.FUZZ_STEPS || 3000);
const TS = 16;

// the test's own random numbers (the world keeps its own)
function rng(seed) {
  let s = seed >>> 0;
  const r = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.int = (n) => Math.floor(r() * n);
  r.pick = (a) => a[Math.floor(r() * a.length)];
  r.chance = (p) => r() < p;
  return r;
}

// Values that have broken servers before: wrong types, prototype keys, objects that cannot become strings
const JUNK = [null, -1, 0, 1.5, 1e12, -1e12, '', 'x', '0', '__proto__', 'constructor', 'toString', 'hasOwnProperty',
  [], [1, 2], {}, { toString: null }, { toString: 1, valueOf: 2 }, { __proto__: null, k: 'apple' }, true, false, 'a'.repeat(5000)];

function fuzz(seed) {
  const R = rng(seed);
  const sim = loadSim({ seed });
  const G = (n) => sim.get(n);
  const World = G('World');
  let w = World.create('Fuzzvalley', 1000 + seed);
  const MAP_W = G('MAP_W'), MAP_H = G('MAP_H'), BAG = G('BAG_SIZE');
  const ITEMS = G('ITEMS'), MATS = G('MATS');
  const BIRDS = [...G('SPECIES'), ...G('AMBIENT'), ...G('RARE')].map((b) => b.id);
  const NPC_IDS = Object.keys(G('NPCS'));
  const ITEM_IDS = Object.keys(ITEMS), RECIPE_IDS = [...G('RECIPES').map((r) => r.id)], SHOP = [...G('SHOP_STOCK')];
  const OPS = ['shake', 'pick', 'harvest', 'moss', 'look', 'bark', 'lichen', 'rot', 'collect', 'cut', 'mud', 'sand', 'clay', 'gravel'];
  const OPTS = ['q', 'lead', 'fact', 'progress', 'bye', 'shop', 'yes', 'no', 'accept', 'later', 'done'];
  const ACTS = ['use', 'tile', 'place', 'nest', 'line', 'nclear', 'pickup', 'craft', 'buy', 'sell', 'obs', 'sexobs', 'flock', 'talk', 'opt',
    'mail', 'swap', 'trash', 'sleep', 'chat', 'look', 'pause', 'brush', 'gift', 'board', 'rest', 'travel', 'sort', 'sellforage'];
  const log = [];
  let badJSON = null;

  // everything the host sends must survive JSON (NaN and Infinity would turn into null on the way)
  const check = (msg) => {
    JSON.stringify(msg, (k, v) => { if (typeof v === 'number' && !Number.isFinite(v) && !badJSON) badJSON = 'non-finite number in "' + k + '" of ' + JSON.stringify(msg).slice(0, 200); return v; });
  };
  const connect = () => { w.out = { send: (to, msg) => check(msg), broadcast: (msg) => check(msg) }; };
  connect();
  const pids = new Set();
  const join = (pid) => { w.join(pid, sim.parse(JSON.stringify({ t: 'hello', token: 'tok-' + pid, name: 'Bot ' + pid, look: { hair: R.int(20) } }))); pids.add(pid); w.flush(); };
  join('L');

  // pick a value for a field: usually sensible, sometimes junk
  const v = (good) => (R.chance(0.15) ? R.pick(JUNK) : good());
  const someObj = () => { const all = [...w.objs.values()]; return all[R.int(all.length)]; };
  const nearTile = (p) => [Math.floor(p.x / TS) + R.int(7) - 3, Math.floor(p.y / TS) + R.int(7) - 3];

  function message(p) {
    if (R.chance(0.1)) return { t: 'pos', x: v(() => p.x + R.int(60) - 30), y: v(() => p.y + R.int(60) - 30), d: v(() => R.int(4)), m: v(() => R.int(2)), a: v(() => 'walk') };
    const a = R.chance(0.03) ? R.pick(JUNK) : R.pick(ACTS);
    const o = someObj(), [tx, ty] = nearTile(p);
    const m = { t: 'act', a };
    switch (a) {
      case 'use': m.id = v(() => o.id); m.op = v(() => R.pick(OPS)); break;
      case 'tile': m.x = v(() => tx); m.y = v(() => ty); m.op = v(() => R.pick(OPS)); break;
      case 'place': m.slot = v(() => R.int(BAG)); m.x = v(() => tx); m.y = v(() => ty); break;
      case 'nest': m.sp = v(() => R.pick(BIRDS)); if (R.chance(0.5)) m.host = v(() => o.id); else { m.x = v(() => tx); m.y = v(() => ty); } break;
      case 'line': case 'nclear': case 'pickup': case 'brush': case 'flock': m.id = v(() => o.id); break;
      case 'craft': m.r = v(() => R.pick(RECIPE_IDS)); break;
      case 'buy': m.k = v(() => R.pick(SHOP)); m.n = v(() => 1 + R.int(25)); break;
      case 'sell': m.slot = v(() => R.int(BAG)); m.n = v(() => 1 + R.int(10)); break;
      case 'obs': case 'sexobs': m.sp = v(() => R.pick(BIRDS)); m.sx = v(() => R.pick(['m', 'f', 'j'])); break;
      case 'talk': m.npc = v(() => R.pick(NPC_IDS)); m.push = v(() => R.chance(0.5)); break;
      case 'opt': m.npc = v(() => R.pick(NPC_IDS)); m.o = v(() => R.pick(OPTS)); break;
      case 'mail': m.id = v(() => 1 + R.int(w.mailSeq + 1)); break;
      case 'swap': m.i = v(() => R.int(BAG)); m.j = v(() => R.int(BAG)); break;
      case 'trash': m.i = v(() => R.int(BAG)); break;
      case 'sleep': case 'pause': m.v = v(() => R.chance(0.5)); break;
      case 'chat': m.text = v(() => 'hello ' + R.int(100)); break;
      case 'look': m.name = v(() => 'Bot' + R.int(9)); m.look = v(() => ({ hair: R.int(30), skin: R.int(12), hat: R.int(12) })); break;
      case 'gift': m.npc = v(() => R.pick(NPC_IDS)); m.slot = v(() => R.int(BAG)); break;
      case 'board': m.i = v(() => R.int(4)); break;
      case 'travel': m.k = v(() => R.pick(['cottage', 'station', 'farmhouse', 'pin', 'oak', 'mill'])); break;
      default: break;
    }
    return m;
  }

  const invariants = (where) => assert.deepEqual(worldProblems(sim, w), [], `seed ${seed}, ${where}: the world is inconsistent`);

  const fail = (what) => assert.fail(`seed ${seed}: ${what}\nlast messages:\n  ${log.slice(-12).join('\n  ')}\n(repeat with FUZZ_SEED=${seed})`);

  for (let step = 0; step < STEPS; step++) {
    // players come and go
    if (R.chance(0.004) && pids.size < 4) join('G' + step);
    if (R.chance(0.003) && pids.size > 1) { const pid = R.pick([...pids].filter((x) => x !== 'L')); w.leave(pid); pids.delete(pid); w.flush(); }
    const pid = R.pick([...pids]), p = w.players.get(pid);
    // stand next to something now and then, so actions are in reach (the host checks reach itself)
    if (R.chance(0.3)) { const o = someObj(); p.x = Math.min(MAP_W * TS - 8, o.x * TS + 8 + R.int(40) - 20); p.y = Math.min(MAP_H * TS - 8, (o.y + 1) * TS + R.int(30)); }
    if (R.chance(0.05)) { const n = G('npcPos')(R.pick(NPC_IDS), w.clockMin()); p.x = n.x * TS; p.y = n.y * TS + 18; }
    // give the bots something to work with
    if (R.chance(0.01)) { w.coins += 200; for (const k of Object.keys(MATS)) w.mats[k] += 3; w.journal[R.pick([...G('SPECIES')]).id].h = 3; }
    if (R.chance(0.01)) { const i = R.int(BAG); if (!p.inv[i]) p.inv[i] = sim.parse(JSON.stringify({ k: R.pick(ITEM_IDS), n: 1 + R.int(3) })); }
    const m = message(p);
    const text = JSON.stringify(m);
    log.push(pid + ' ' + text.slice(0, 160));
    w.handle(pid, sim.parse(text));
    if (sim.errors.length) fail('the world threw an error:\n' + sim.errors[0]);
    if (badJSON) fail(badJSON);
    // time passes; sometimes a whole night
    if (R.chance(0.05)) { for (let i = 0; i < 1 + R.int(30); i++) w.tick(w.msPerMin); }
    if (R.chance(0.004)) { w.newDay(); w.flush(); }
    // save and reload the valley now and then (everyone rejoins)
    if (R.chance(0.001)) {
      const save = JSON.stringify(w.serialize());
      w = World.fromSave(sim.parse(save));
      connect();
      const again = [...pids]; pids.clear();
      for (const id of again) join(id);
      log.push('-- saved and reloaded --');
    }
    if (step % 250 === 0) invariants('step ' + step);
    if (sim.errors.length) fail('the world threw an error:\n' + sim.errors[0]);
  }
  invariants('the end');
  if (process.env.FUZZ_STATS) console.log('seed', seed, JSON.stringify(w.stats), 'objs', w.objs.size, 'coins', w.coins, 'nests', [...w.objs.values()].filter((o) => o.type === 'nest').map((o) => o.kind + ':' + o.st).join(' '));
  const end = JSON.stringify(w.serialize());
  World.fromSave(sim.parse(end));
  if (sim.errors.length) fail('loading the final save threw:\n' + sim.errors[0]);
}

for (const seed of SEEDS) {
  test(`${STEPS} random messages from random players (seed ${seed})`, () => fuzz(seed));
}
