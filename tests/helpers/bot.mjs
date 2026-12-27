// A player that plays the game through its messages, the way a person would: reads the letters, talks to the
// villagers, follows the tutorial, gathers, builds and lines nests, plants, shops, crafts, watches the birds
// and goes to bed. It stands next to whatever it uses (the host checks reach) but skips the walking.
//
// It only uses the message protocol and rules helpers that every version of the game has had (quickOp,
// tileOp, npcPos, sitesOf, evalNest, hostCenter, canPlace), so tests/make-fixture.mjs can let it play an old
// version of the game and keep the save.
//
//   cheat: true   also hands out materials, coins and blueprints, to reach a rich late-game valley quickly
import { attach } from './sim.mjs';

const TS = 16;

function rng(seed) {
  let s = seed >>> 0;
  const r = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.int = (n) => Math.floor(r() * n);
  r.pick = (a) => a[Math.floor(r() * a.length)];
  r.shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  return r;
}

export function makeBot(sim, w, { pid = 'L', token = 'bot-' + pid, name = 'Bot', seed = 7, cheat = false } = {}) {
  const R = rng(seed);
  const S = attach(sim, w, { pid, token, playerName: name });
  const has = (n) => sim.run(`typeof ${n} !== 'undefined'`);
  const G = (n) => sim.get(n);
  const [quickOp, tileOp, npcPos, sitesOf, evalNest, hostCenter, canPlace, footprint] =
    ['quickOp', 'tileOp', 'npcPos', 'sitesOf', 'evalNest', 'hostCenter', 'canPlace', 'footprint'].map(G);
  const MAP_W = G('MAP_W'), MAP_H = G('MAP_H');
  const SPECIES = [...G('SPECIES')], ITEMS = G('ITEMS'), NPCS = G('NPCS'), RECIPES = [...G('RECIPES')];
  const TUTORIAL = has('TUTORIAL') ? [...G('TUTORIAL')] : [];
  const SHOP = has('SHOP_STOCK') ? [...G('SHOP_STOCK')] : Object.keys(ITEMS).filter((k) => ITEMS[k].price > 0);
  const canSex = has('canSex') ? G('canSex') : () => false;
  const mpm = () => w.msPerMin || G('MS_PER_MIN');
  const me = () => w.players.get(pid);
  let cursor = S.events.length;
  const done = { talks: 0, built: 0, planted: 0, bought: 0, crafted: 0, observed: 0, gathered: 0 };

  const act = (a, fields) => S.act(a, fields);
  const objs = () => [...w.objs.values()];
  const building = (kind) => objs().find((o) => o.type === 'building' && o.kind === kind);
  const step = () => (TUTORIAL[w.quest] || {}).id;
  const clock = () => w.time.min;
  // stand just below an object (inside its reach)
  const near = (o) => { const [fw, fh] = footprint(o); const p = me(); p.x = (o.x + fw / 2) * TS; p.y = Math.min(MAP_H * TS - 6, (o.y + fh) * TS + 6); };
  const nearTile = (x, y) => { const p = me(); p.x = x * TS + 8; p.y = Math.min(MAP_H * TS - 6, (y + 1) * TS + 10); };
  const nearNpc = (id) => { const n = npcPos(id, w.clockMin ? w.clockMin() : clock()); if (n.away) return false; const p = me(); p.x = n.x * TS; p.y = n.y * TS + 18; return true; };
  const enough = (req) => Object.keys(req || {}).every((k) => (w.mats[k] || 0) >= req[k]);
  const newEvents = () => { const out = []; for (let i = cursor; i < S.events.length; i++) { const { to, msg } = S.events[i]; if ((to === pid || to === '*') && msg.t === 'ev') out.push(...msg.e); } cursor = S.events.length; return out; };
  const until = (min) => { while (clock() < min && clock() < 1430) w.tick(mpm()); };

  function readMail() {
    for (const l of [...w.mail]) if (!l.read) act('mail', { id: l.id });
  }

  // talk to a villager and go through what they offer: quests first, then leads, facts, progress
  function talk(id) {
    if (!nearNpc(id)) return;
    newEvents();
    act('talk', { npc: id });
    done.talks++;
    for (let round = 0; round < 4; round++) {
      const dlg = newEvents().filter((e) => e[0] === 'dlg').pop();
      const opts = dlg && dlg[1].opts ? dlg[1].opts.map((o) => o.id).filter((o) => o !== 'bye') : [];
      if (!opts.length) return;
      const o = ['qc', 'qa', 'q', 'lead', 'progress', 'fact'].find((x) => opts.includes(x)) || R.pick(opts);
      if (o === 'shop') return;
      act('opt', { npc: id, o });
    }
  }

  function gather(n) {
    const all = R.shuffle(objs());
    let left = n;
    for (const o of all) {
      if (left <= 0) break;
      const q = quickOp(w, o, pid);
      if (!q || q.op === 'look') continue;
      near(o);
      act('use', { id: o.id, op: q.op });
      left--; done.gathered++;
    }
    for (let i = 0; i < n * 3 && left > -n; i++) {
      const x = 1 + R.int(MAP_W - 2), y = 1 + R.int(MAP_H - 2);
      const q = tileOp(w, x, y);
      if (!q) continue;
      nearTile(x, y);
      act('tile', { x, y, op: q.op });
      left--; done.gathered++;
    }
  }

  // the tutorial's own errand: twigs from trees, grass from the meadow, mud from the pond edge
  function gatherFor(req) {
    for (let tries = 0; tries < 400 && !enough(req); tries++) {
      const missing = Object.keys(req).filter((k) => (w.mats[k] || 0) < req[k]);
      const k = R.pick(missing);
      if (k === 'grass' || k === 'mud' || k === 'sand' || k === 'clay') {
        const op = k === 'grass' ? 'cut' : k;
        for (let i = 0; i < 300; i++) {
          const x = 1 + R.int(MAP_W - 2), y = 1 + R.int(MAP_H - 2), q = tileOp(w, x, y);
          if (q && q.op === op) { nearTile(x, y); act('tile', { x, y, op }); break; }
        }
      } else {
        const o = R.shuffle(objs()).find((x) => { const q = quickOp(w, x, pid); return q && q.op !== 'look'; });
        if (!o) return;
        near(o); act('use', { id: o.id, op: quickOp(w, o, pid).op });
      }
    }
  }

  // a spot where this species would nest: a host object, or a patch of ground
  function nestSpot(sp) {
    const hosts = R.shuffle(objs().filter((o) => o.type !== 'nest' && sitesOf(w, o).includes(sp.site)));
    for (const h of hosts.slice(0, 60)) { const c = hostCenter(h); if (evalNest(w, sp, c[0], c[1], 0).ok) return { host: h }; }
    for (let i = 0; i < 250; i++) {
      const x = 1 + R.int(MAP_W - 2), y = 1 + R.int(MAP_H - 2);
      if (sitesOf(w, { tile: [x, y] }).includes(sp.site) && evalNest(w, sp, x, y, 0).ok) return { tile: [x, y] };
    }
    return cheat && hosts.length ? { host: hosts[0] } : null;
  }

  function buildNests(max) {
    const nests = objs().filter((o) => o.type === 'nest');
    const learned = R.shuffle(SPECIES.filter((sp) => w.journal[sp.id] && w.journal[sp.id].h >= 3 && !nests.some((n) => n.kind === sp.id)));
    if (step() === 'build') learned.unshift(SPECIES.find((s) => s.id === 'blackbird'));
    for (const sp of learned.slice(0, max)) {
      if (cheat) for (const k of Object.keys(sp.mats || {})) w.mats[k] = Math.max(w.mats[k] || 0, sp.mats[k] + 2);
      if (!enough(sp.mats)) continue;
      const spot = nestSpot(sp);
      if (!spot) continue;
      const before = w.objs.size;
      if (spot.host) { near(spot.host); act('nest', { sp: sp.id, host: spot.host.id }); }
      else { nearTile(spot.tile[0], spot.tile[1]); act('nest', { sp: sp.id, x: spot.tile[0], y: spot.tile[1] }); }
      if (w.objs.size > before) done.built++;
    }
  }

  function tendNests() {
    for (const n of objs().filter((o) => o.type === 'nest')) {
      const sp = SPECIES.find((s) => s.id === n.kind);
      if (n.st === 'lining' && sp && sp.lining) {
        if (cheat) for (const k of Object.keys(sp.lining)) w.mats[k] = Math.max(w.mats[k] || 0, sp.lining[k]);
        if (enough(sp.lining)) { near(n); act('line', { id: n.id }); }
      } else if (n.st === 'old') { near(n); act('nclear', { id: n.id }); }
    }
  }

  function plant(max) {
    const p = me();
    let left = max;
    for (let slot = 0; slot < p.inv.length && left > 0; slot++) {
      const s = p.inv[slot], it = s && ITEMS[s.k];
      if (!it || !['seed', 'tree', 'shrub', 'struct'].includes(it.cat)) continue;
      const players = [...w.players.values()];
      for (let i = 0; i < 80; i++) {
        const x = 2 + R.int(MAP_W - 4), y = 2 + R.int(MAP_H - 4);
        if (!canPlace(w, s.k, x, y, players).ok) continue;
        nearTile(x, y);
        const n = s.n;
        act('place', { slot, x, y });
        if (!p.inv[slot] || p.inv[slot].n < n) { done.planted++; left--; }
        break;
      }
    }
  }

  function shop() {
    if (!nearNpc('basil')) return;
    for (let i = 0; i < 1 + R.int(3); i++) {
      const k = R.pick(SHOP), it = ITEMS[k];
      if (!it || !(w.coins >= it.price)) continue;
      const c = w.coins;
      act('buy', { k, n: 1 });
      if (w.coins < c) done.bought++;
    }
    if (R() < 0.3) act('sellforage');
    if (R() < 0.2) { const p = me(); const slot = p.inv.findIndex((s) => s && ITEMS[s.k] && ITEMS[s.k].cat === 'forage'); if (slot >= 0) act('sell', { slot, n: 1 }); }
  }

  function craft() {
    const at = building('bench');
    if (at) near(at);
    const want = step() === 'craft' ? RECIPES.filter((r) => r.id === 'box_small') : R.shuffle(RECIPES.slice()).slice(0, 2);
    for (const r of want) {
      if (cheat) for (const k of Object.keys(r.mats || {})) w.mats[k] = Math.max(w.mats[k] || 0, r.mats[k]);
      if (!enough(r.mats) || (r.coins && w.coins < r.coins)) continue;
      act('craft', { r: r.id });
      done.crafted++;
    }
  }

  function watchBirds() {
    for (const v of [...(w.visitors || [])]) {
      const sx = canSex(v.sp) ? R.pick(['m', 'f']) : undefined;
      act('obs', { sp: v.sp, sx });
      done.observed++;
    }
    if (w.rare) act('obs', { sp: w.rare });
  }

  function giveGift() {
    const p = me(), id = R.pick(Object.keys(NPCS));
    const slot = p.inv.findIndex((s) => s && ITEMS[s.k] && ITEMS[s.k].cat === 'forage');
    if (slot >= 0 && nearNpc(id)) act('gift', { npc: id, slot });
  }

  function goToBed() {
    const c = building('cottage');
    const day = w.time.day + w.time.season * 100 + w.time.year * 1000;
    if (c) { near(c); act('sleep', { v: true }); }
    // with other players awake (or an old version that ends the day another way) the day is ended here
    const now = w.time.day + w.time.season * 100 + w.time.year * 1000;
    if (now === day && w.players.size === 1) { w.newDay(); w.flush(); }
  }

  // one whole day, from the morning to bedtime
  function day({ bed = true } = {}) {
    if (cheat) {
      w.coins = Math.max(w.coins, 400);
      for (const k of Object.keys(w.mats)) w.mats[k] = Math.max(w.mats[k], 6);
      const learn = SPECIES.filter((sp) => w.journal[sp.id] && w.journal[sp.id].h < 3);
      for (const sp of learn.slice(0, 3)) w.journal[sp.id].h = 3;
    }
    readMail();
    if (step() === 'ada' || step() === 'mail') talk('ada');
    if (step() === 'gather') gatherFor({ twig: 2, grass: 3, mud: 2 });
    for (const id of R.shuffle(Object.keys(NPCS)).slice(0, 4)) talk(id);
    gather(20);
    until(9 * 60);
    buildNests(cheat ? 6 : 2);
    tendNests();
    plant(3);
    until(12 * 60);
    shop();
    craft();
    if (R() < 0.3) giveGift();
    readMail();
    until(16 * 60);
    watchBirds();
    gather(10);
    talk('ada');
    until(21 * 60 + 30);
    watchBirds();
    if (bed) goToBed();
  }

  return { S, day, done, talk, gather, buildNests, watchBirds, goToBed, readMail, player: me };
}
