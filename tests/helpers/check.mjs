import crypto from 'node:crypto';

// A fingerprint of how the game writes a save (World.serialize), to notice when the save format changes
export function saveFormat(worldSource) {
  const m = worldSource.match(/\n {2}serialize\(\) \{[\s\S]*?\n {2}\}\n/);
  return m ? crypto.createHash('sha256').update(m[0].replace(/\s+/g, ' ')).digest('hex').slice(0, 12) : null;
}

// Things that must always be true of a valley, whatever happened in it. Returns a list of problems (empty = fine).
const TS = 16;

export function worldProblems(sim, w) {
  const G = (n) => sim.get(n);
  const MAP_W = G('MAP_W'), MAP_H = G('MAP_H'), BAG = G('BAG_SIZE'), STACK = G('STACK_MAX');
  const ITEMS = G('ITEMS'), MATS = G('MATS'), STAGES = G('NEST_STAGE_LABEL'), SPECIES = [...G('SPECIES')];
  const BIRDS = new Set([...SPECIES, ...G('AMBIENT'), ...G('RARE')].map((b) => b.id));
  const bad = [];
  const num = (x, what) => { if (!Number.isFinite(x)) bad.push(what + ' is ' + x); };

  num(w.coins, 'coins'); if (w.coins < 0) bad.push('negative coins ' + w.coins);
  for (const k of Object.keys(MATS)) { num(w.mats[k], 'mats.' + k); if (w.mats[k] < 0) bad.push('negative ' + k); }
  for (const p of w.players.values()) {
    num(p.x, p.name + '.x'); num(p.y, p.name + '.y');
    if (p.x < 0 || p.y < 0 || p.x > MAP_W * TS || p.y > MAP_H * TS) bad.push(p.name + ' is off the map');
    if (!Array.isArray(p.inv) || p.inv.length !== BAG) bad.push(p.name + ' has a bag of ' + (p.inv && p.inv.length));
    for (const s of p.inv || []) if (s && (!(s.k in ITEMS) || !Number.isInteger(s.n) || s.n < 1 || s.n > STACK)) bad.push(p.name + ' has a bad stack ' + JSON.stringify(s));
    if (typeof p.name !== 'string' || /[<>]/.test(p.name)) bad.push('bad name ' + JSON.stringify(p.name));
    num(p.xp, p.name + '.xp'); num(p.lvl, p.name + '.lvl');
  }
  const ids = new Set();
  for (const o of w.objs.values()) {
    if (!Number.isInteger(o.id) || ids.has(o.id)) bad.push('bad or repeated object id ' + o.id);
    ids.add(o.id);
    if (o.id >= w.nextId) bad.push('object id ' + o.id + ' is not below nextId ' + w.nextId);
    if (!Number.isInteger(o.x) || !Number.isInteger(o.y) || o.x < 0 || o.y < 0 || o.x >= MAP_W || o.y >= MAP_H) bad.push('object off the map ' + JSON.stringify(o).slice(0, 120));
    if (o.type === 'nest') {
      if (!BIRDS.has(o.kind) || !(o.st in STAGES)) bad.push('bad nest ' + JSON.stringify(o).slice(0, 120));
      if (o.host && !w.objs.has(o.host)) bad.push('nest ' + o.id + ' sits on a host that is gone (' + o.host + ')');
    }
  }
  const t = w.time;
  if (!(t.min >= 0 && t.min <= 1440 && t.day >= 1 && t.day <= G('DAYS_PER_SEASON') && t.season >= 0 && t.season <= 3 && t.year >= 1)) bad.push('bad time ' + JSON.stringify(t));
  for (const sp of SPECIES) {
    const j = w.journal[sp.id];
    if (!j) { bad.push('no journal entry for ' + sp.id); continue; }
    if (!(j.h >= 0 && j.h <= 3 && j.n >= 0)) bad.push('bad journal entry ' + sp.id + ' ' + JSON.stringify(j));
  }
  if (!(w.tiles && w.tiles.length === MAP_W * MAP_H)) bad.push('the map has ' + (w.tiles && w.tiles.length) + ' tiles');
  return bad;
}
