// Runs the game's simulation without a browser.
//
// The simulation (js/core, js/data, js/sim) uses no browser features, so it can run in a Node "vm" context.
// The scripts are loaded in the same order as index.html loads them, so a new script is picked up automatically.
// Each loadSim() call gets its own context: independent worlds, and its own seeded Math.random.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// The <script src> list of an HTML page, in order
export function scriptList(page = 'index.html', read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8')) {
  const html = read(page);
  return [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]);
}

// Reads files as they were in an earlier commit (for saves made by an older version of the game)
export function gitReader(rev) {
  const cache = new Map();
  return (f) => {
    if (!cache.has(f)) cache.set(f, execFileSync('git', ['show', rev + ':' + f], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }));
    return cache.get(f);
  };
}
export const isSimScript = (src) => /^js\/(core|data|sim)\//.test(src);
// The art code also runs without a browser, up to the point where a sprite is turned into a canvas
export const isArtScript = (src) => /^js\/(core|data|sim|art)\//.test(src);

// The game's own seeded random generator, so runs are repeatable
const SEEDED_RANDOM = `(() => {
  let s = SEED >>> 0;
  Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
})();`;

/**
 * Load the simulation scripts into a fresh context.
 *   seed     seeds Math.random (default 1)
 *   scripts  which scripts to load (default: the simulation scripts of index.html)
 *   rev      a git commit: load the game as it was then (see tests/make-fixture.mjs)
 *   read     (src) => source code, to load the game from somewhere else
 *   globals  extra globals for the context (e.g. a fake `location`)
 *   art      also load js/art (sprite data and pixel grids; no canvases)
 * Returns { run(code), get(name), errors, logs, ... }. Everything the game logs with console.error ends up in
 * `errors` (World.handle catches exceptions and logs them), so a test can check that nothing went wrong.
 */
export function loadSim({ seed = 1, scripts, read, rev, globals, art = false } = {}) {
  if (rev) { read = gitReader(rev); scripts = scripts || scriptList('index.html', read).filter(art ? isArtScript : isSimScript); }
  const errors = [], logs = [];
  const fmt = (args) => args.map((a) => (a && a.stack) || (a && typeof a === 'object' ? safeJSON(a) : String(a))).join(' ');
  const console = {
    log: (...a) => logs.push(fmt(a)), info: (...a) => logs.push(fmt(a)), debug: () => {},
    warn: (...a) => logs.push('warn: ' + fmt(a)), error: (...a) => errors.push(fmt(a)),
  };
  // what the browser offers and the simulation uses (saves are base64-encoded)
  const ctx = vm.createContext(Object.assign({ console, btoa, atob }, globals || {}));
  vm.runInContext(SEEDED_RANDOM.replace('SEED', String(seed >>> 0)), ctx);
  const list = scripts || scriptList().filter(art ? isArtScript : isSimScript);
  for (const src of list) {
    const code = read ? read(src) : fs.readFileSync(path.join(ROOT, src), 'utf8');
    vm.runInContext(code, ctx, { filename: path.join(ROOT, src) });
  }
  const run = (code) => vm.runInContext(code, ctx);
  return {
    ctx, errors, logs, scripts: list,
    run,
    get: (name) => run(name),
    // JSON text -> an object of the game's own realm, the way messages arrive over the network
    parse: (text) => run('JSON').parse(text),
  };
}

function safeJSON(o) { try { return JSON.stringify(o); } catch (e) { return String(o); } }

// A deep copy that belongs to this (the test's) realm, for assert.deepStrictEqual
export const plain = (o) => JSON.parse(JSON.stringify(o));

/**
 * A world with one player, the way solo play runs it.
 *   sim.world = the World, sim.player = the host's player record, events = what the world sent
 */
export function soloWorld({ seed = 1, worldSeed = 4242, name = 'Testvalley', sim } = {}) {
  sim = sim || loadSim({ seed });
  const World = sim.get('World');
  const w = World.create(name, worldSeed);
  return attach(sim, w);
}

// Connect a world to a recording "network" (once per world) and let a player join
const recorders = new WeakMap();
export function attach(sim, w, { pid = 'L', token = 'tester', playerName = 'Tester' } = {}) {
  let events = recorders.get(w);
  if (!events) {
    events = [];
    recorders.set(w, events);
    w.out = {
      send: (to, msg) => events.push({ to, msg: JSON.parse(JSON.stringify(msg)) }),
      broadcast: (msg) => events.push({ to: '*', msg: JSON.parse(JSON.stringify(msg)) }),
    };
  }
  const player = w.join(pid, sim.parse(JSON.stringify({ t: 'hello', token, name: playerName, look: {} })));
  w.flush(); // as the game's links do after a join
  const S = {
    sim, world: w, player, events, pid,
    // a player action, as the client sends it
    act(a, fields) { w.handle(pid, sim.parse(JSON.stringify(Object.assign({ t: 'act', a }, fields || {})))); },
    send(msg, from = pid) { w.handle(from, sim.parse(JSON.stringify(msg))); },
    // stand on a tile (centre of the tile, feet on its lower half)
    tp(tx, ty) { player.x = tx * 16 + 8; player.y = ty * 16 + 14; },
    // let game time pass: minutes of game time, in the steps the browser would use
    minutes(n) { const ms = w.msPerMin; for (let i = 0; i < n; i++) w.tick(ms); },
    // sleep through the night, as when everyone goes to bed
    nextDay() { w.newDay(); w.flush(); },
    // everything the world sent to this player (or to everyone), flattened into [name, ...args] events
    sent(name) {
      const out = [];
      for (const { to, msg } of events) if ((to === pid || to === '*') && msg.t === 'ev') for (const e of msg.e) if (!name || e[0] === name) out.push(e);
      return out;
    },
    toasts() { return this.sent('toast').map((e) => e[1]); },
    clearEvents() { events.length = 0; },
  };
  return S;
}
