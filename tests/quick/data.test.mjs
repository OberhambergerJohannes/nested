// The game's data fits together: every bird, item, plant, quest, villager, badge and festival only refers to
// things that exist, and has what the game needs to show it. Most "I added a bird and something broke" mistakes
// show up here first.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadSim, ROOT } from '../helpers/sim.mjs';

const sim = loadSim({ art: true });
const D = (name) => sim.get(name);
const SPECIES = D('SPECIES'), AMBIENT = D('AMBIENT'), RARE = D('RARE');
const ALL_BIRDS = [...SPECIES, ...AMBIENT, ...RARE];
const MAP_W = D('MAP_W'), MAP_H = D('MAP_H');
const MATS = D('MATS'), ITEMS = D('ITEMS'), FLORA = D('FLORA'), STRUCTS = D('STRUCTS'), SITES = D('SITES');
const NPCS = D('NPCS'), SEXES = D('SEXES');
const SEASONS = [0, 1, 2, 3];
const HEX = /^#[0-9a-f]{6}$/i;
const PAL_LETTERS = 'ocnfmEibtrszykwxpaulgh';

// Collect every problem, then fail once with the whole list
function problems(fn) {
  const out = [];
  fn((ok, msg) => { if (!ok) out.push(msg); });
  return out;
}
const none = (list, what) => assert.deepEqual(list, [], what + ':\n  ' + list.join('\n  '));
const isInt = (v) => Number.isInteger(v);
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const inMap = ([x, y]) => x >= 0 && y >= 0 && x < MAP_W && y < MAP_H;

// The song patterns in js/client/audio.js: the case labels of Audio2.song()
function songPatterns() {
  const src = fs.readFileSync(path.join(ROOT, 'js/client/audio.js'), 'utf8');
  const start = src.indexOf('  song(spId');
  assert.ok(start > 0, 'Audio2.song() not found in js/client/audio.js');
  const end = src.indexOf('\n  },', start);
  return new Set([...src.slice(start, end).matchAll(/case '([A-Za-z0-9_]+)'/g)].map((m) => m[1]));
}

describe('birds', () => {
  test('every bird has a unique id and name', () => {
    none(problems((ok) => {
      const ids = new Set(), names = new Set();
      for (const b of ALL_BIRDS) {
        ok(/^[a-z][a-z0-9]*$/.test(b.id), `bad id "${b.id}"`);
        ok(!ids.has(b.id), `id "${b.id}" is used twice`);
        ok(!names.has(b.name), `name "${b.name}" is used twice`);
        ids.add(b.id); names.add(b.name);
        ok(D('SPECIES_BY_ID')[b.id] === b, `SPECIES_BY_ID.${b.id} is missing`);
      }
    }), 'bird ids');
  });

  test('every nesting species has complete, consistent data', () => {
    const habKinds = D('HAB_KINDS'), zones = D('ZONES_LABEL'), tiers = D('TIER_UNLOCK').length;
    none(problems((ok) => {
      for (const sp of SPECIES) {
        const at = sp.id + ': ';
        for (const k of ['name', 'latin', 'site', 'nest', 'body', 'song', 'zone']) ok(isStr(sp[k]), at + 'missing ' + k);
        ok(isInt(sp.tier) && sp.tier >= 0 && sp.tier < tiers, at + 'tier ' + sp.tier + ' has no unlock step');
        ok(sp.zone in zones, at + 'unknown zone ' + sp.zone);
        ok(Array.isArray(sp.present) && sp.present.length && sp.present.every((s) => SEASONS.includes(s)), at + 'bad present seasons');
        ok(Array.isArray(sp.breed) && sp.breed.length && sp.breed.every((s) => SEASONS.includes(s)), at + 'bad breeding seasons');
        ok(sp.breed.every((s) => sp.present.includes(s)), at + 'breeds in a season it is not present');
        ok(sp.site in SITES, at + 'unknown nest site ' + sp.site);
        // cavity nesters, owls, falcons and the nightjar really bring no material: mats can be empty
        ok(sp.mats && typeof sp.mats === 'object', at + 'no nest materials object');
        for (const [k, n] of Object.entries(sp.mats || {})) ok(k in MATS && isInt(n) && n > 0, at + 'bad material ' + k + ':' + n);
        for (const [k, n] of Object.entries(sp.lining || {})) ok(k in MATS && isInt(n) && n > 0, at + 'bad lining ' + k + ':' + n);
        ok(Array.isArray(sp.hab), at + 'no habitat list');
        // n = 0 means "none of these around" (e.g. open ground: no trees within r tiles)
        for (const h of sp.hab || []) ok(h.k in habKinds && h.n >= 0 && h.r > 0 && isStr(h.why), at + 'bad habitat need ' + JSON.stringify(h));
        ok(Array.isArray(sp.clutch) && sp.clutch.length === 2 && sp.clutch[0] >= 1 && sp.clutch[0] <= sp.clutch[1], at + 'bad clutch');
        ok(isInt(sp.incub) && sp.incub >= 1 && isInt(sp.nestling) && sp.nestling >= 1, at + 'bad incubation/nestling days');
        ok(sp.real && isStr(sp.real.clutch) && isStr(sp.real.incub) && isStr(sp.real.fledge), at + 'missing real-life clutch/incubation/fledging text');
        ok(Array.isArray(sp.hints) && sp.hints.length === 3 && sp.hints.every(isStr), at + 'needs exactly 3 clues');
        // the world picks facts[0..3] (world.js: facts[Math.floor(Math.random() * 4)])
        ok(Array.isArray(sp.facts) && sp.facts.length >= 4 && sp.facts.every(isStr), at + 'needs at least 4 facts');
        ok(sp.egg && HEX.test(sp.egg.c) && HEX.test(sp.egg.s) && isStr(sp.egg.p), at + 'bad egg colours');
        if (sp.host) ok(D('SPECIES_BY_ID')[sp.host], at + 'unknown host species ' + sp.host);
      }
    }), 'species data');
  });

  test('common and rare birds have what the game needs', () => {
    const zones = D('ZONES_LABEL');
    none(problems((ok) => {
      for (const b of [...AMBIENT, ...RARE]) {
        const at = b.id + ': ';
        for (const k of ['name', 'latin', 'body', 'song']) ok(isStr(b[k]), at + 'missing ' + k);
        ok(AMBIENT.includes(b) ? b.ambient === true : b.rare === true, at + 'missing ambient/rare flag');
        ok(Array.isArray(b.facts) && b.facts.length >= 1 && b.facts.every(isStr), at + 'needs facts');
        ok(Array.isArray(b.present) && b.present.every((s) => SEASONS.includes(s)), at + 'bad present seasons');
        for (const z of b.zones || [b.zone]) ok(z in zones, at + 'unknown zone ' + z);
      }
    }), 'common/rare birds');
  });

  test('every bird can be drawn: body template, beak, crest and colours exist', () => {
    const BIRD_T = D('BIRD_T'), BEAKS = D('BEAKS'), CRESTS = D('CRESTS');
    none(problems((ok) => {
      for (const b of ALL_BIRDS) {
        const at = b.id + ': ';
        ok(b.body in BIRD_T, at + 'unknown body template ' + b.body);
        if (b.beak) ok(b.beak in BEAKS, at + 'unknown beak ' + b.beak);
        if (b.crest) ok(b.crest in CRESTS, at + 'unknown crest ' + b.crest);
        for (const mod of b.mods || []) ok(mod in D('BIRD_MODS'), at + 'unknown art change ' + mod);
        ok(b.col && typeof b.col === 'object', at + 'no colours');
        for (const [k, v] of Object.entries(b.col || {})) ok(PAL_LETTERS.includes(k) && HEX.test(v), at + 'bad colour ' + k + ':' + v);
      }
    }), 'bird art');
  });

  test('every bird has its own song pattern (and the migrating flocks too)', () => {
    const songs = songPatterns();
    none(problems((ok) => {
      for (const b of ALL_BIRDS) ok(songs.has(b.song), `${b.id}: no "case '${b.song}'" in Audio2.song() (js/client/audio.js)`);
      for (const s of Object.values(SEXES)) if (s.fsong) ok(songs.has(s.fsong), `the female call "${s.fsong}" has no pattern in Audio2.song()`);
      for (const list of Object.values(D('MIGRANTS'))) for (const f of list) if (f.song) ok(songs.has(f.song), `migrants "${f.name}": no song pattern "${f.song}"`);
    }), 'songs');
  });
});

describe('males and females', () => {
  test('every bird has an entry in js/data/sexes.js, and only those', () => {
    const ids = ALL_BIRDS.map((b) => b.id);
    assert.deepEqual(ids.filter((id) => !SEXES[id]), [], 'birds without an entry in SEXES');
    assert.deepEqual(Object.keys(SEXES).filter((id) => !ids.includes(id)), [], 'entries in SEXES for unknown birds');
  });

  test('entries are valid', () => {
    const MODS = D('BIRD_MODS'), CRESTS = D('CRESTS');
    none(problems((ok) => {
      for (const [id, s] of Object.entries(SEXES)) {
        const at = id + ': ';
        ok(['clear', 'subtle', 'alike'].includes(s.look), at + 'look must be clear, subtle or alike');
        if (s.same != null) ok(s.look === 'alike' && isStr(s.same), at + '"same" is a note for look-alikes');
        if (s.look !== 'alike') ok(isStr(s.m) && isStr(s.f), at + 'needs the male (m) and female (f) descriptions');
        if (s.look === 'alike') ok(!s.fem && !s.mal && !s.mods && !s.fcrest, at + 'looks alike but has male/female art');
        else ok(s.fem || s.mal || s.mods || s.fcrest, at + 'looks different but has no male/female art');
        if (s.incub) ok(['f', 'fm', 'both', 'one'].includes(s.incub), at + 'bad incub ' + s.incub);
        if (s.feed) ok(['both', 'f', 'mf', 'one', 'self'].includes(s.feed), at + 'bad feed ' + s.feed);
        if (s.sing) ok(['m', 'f', 'both'].includes(s.sing), at + 'bad sing ' + s.sing);
        if (s.night) ok(['m', 'f'].includes(s.night), at + 'bad night ' + s.night);
        if (s.care) ok(s.care === 'f', at + 'bad care ' + s.care);
        if (s.fcrest) ok(s.fcrest in CRESTS, at + 'unknown crest ' + s.fcrest);
        for (const sex of ['m', 'f']) for (const mod of (s.mods && s.mods[sex]) || []) ok(mod in MODS, at + 'unknown art change ' + mod);
        for (const k of ['fem', 'mal', 'juv']) for (const [r, c] of Object.entries(s[k] || {})) ok(PAL_LETTERS.includes(r) && HEX.test(c), at + `bad colour ${k}.${r}: ${c}`);
        if (s.eclipse) for (const [r, c] of Object.entries(s.eclipse.col || {})) ok(PAL_LETTERS.includes(r) && HEX.test(c), at + `bad eclipse colour ${r}: ${c}`);
        if (s.mshift) ok(s.mshift.every(([a, b]) => a >= 0 && a < b && b <= 1440), at + 'bad mshift windows');
      }
      for (const sp of SPECIES) ok(SEXES[sp.id].incub, sp.id + ': nesting species need "incub" (who sits on the eggs)');
    }), 'SEXES entries');
  });

  test('males and females are drawn differently exactly where they look different', () => {
    const build = sim.get('buildBirdSprites'), variant = sim.get('sexVariant'), canSex = sim.get('canSex');
    const frames = ['perch', 'fly1', 'fly2', 'peck', 'hop'];
    const same = (A, B) => frames.every((f) => A[f].w === B[f].w && A[f].h === B[f].h && A[f].p.every((c, i) => c === B[f].p[i]));
    none(problems((ok) => {
      for (const b of ALL_BIRDS) {
        const m = build(b, variant(b.id, 'm')), f = build(b, variant(b.id, 'f'));
        ok(same(m, f) !== canSex(b.id), b.id + (canSex(b.id) ? ': the male and female sprites are identical' : ': looks alike, but the sprites differ'));
        for (const fr of frames) ok(m[fr].p.some((c) => c !== 0), b.id + ': empty ' + fr + ' frame');
      }
    }), 'male/female sprites');
  });
});

describe('items, materials and plants', () => {
  test('materials', () => {
    const order = D('MAT_ORDER');
    assert.deepEqual([...order].sort(), Object.keys(MATS).sort(), 'MAT_ORDER must list every material once');
    none(problems((ok) => { for (const [k, m] of Object.entries(MATS)) ok(isStr(m.name) && isStr(m.where) && isStr(m.info), k + ': needs name, where and info'); }), 'materials');
  });

  test('items', () => {
    const sell = sim.get('itemSellPrice');
    none(problems((ok) => {
      for (const [k, it] of Object.entries(ITEMS)) {
        const at = k + ': ';
        ok(isStr(it.name) && isStr(it.desc), at + 'needs name and desc');
        ok(['seed', 'tree', 'shrub', 'struct', 'forage'].includes(it.cat), at + 'unknown category ' + it.cat);
        if (['seed', 'tree', 'shrub'].includes(it.cat)) ok(it.plant in FLORA, at + 'plants unknown ' + it.plant);
        // a snag (a dead tree) and a pond patch are placed specially by World.actPlace
        if (it.cat === 'struct') ok(it.struct in STRUCTS || ['snag', 'pondpatch'].includes(it.struct), at + 'unknown structure ' + it.struct);
        if (it.price != null) ok(isInt(it.price) && it.price > 0, at + 'bad price');
        const p = sell(k);
        ok(Number.isFinite(p) && p >= 0, at + 'bad sell price ' + p);
      }
      for (const k of D('SHOP_STOCK')) ok(k.startsWith('mat:') ? k.slice(4) in MATS : k in ITEMS && ITEMS[k].price > 0, 'shop sells unknown or unpriced ' + k);
      for (const k of D('BIRD_FOOD')) ok(k in ITEMS, 'bird food: unknown item ' + k);
    }), 'items');
  });

  test('crafting recipes', () => {
    none(problems((ok) => {
      const ids = new Set();
      for (const r of D('RECIPES')) {
        ok(!ids.has(r.id), 'recipe listed twice: ' + r.id); ids.add(r.id);
        ok(r.id in ITEMS, 'recipe makes an unknown item: ' + r.id);
        ok(Object.keys(r.mats).length > 0, r.id + ': free recipe');
        for (const [k, n] of Object.entries(r.mats)) ok(k in MATS && isInt(n) && n > 0, r.id + ': bad material ' + k);
      }
    }), 'recipes');
  });

  test('plants, structures and nest sites', () => {
    none(problems((ok) => {
      for (const [k, f] of Object.entries(FLORA)) {
        ok(['tree', 'shrub', 'plant'].includes(f.type) && isStr(f.name), k + ': bad plant');
        if (f.fruit) ok(f.fruit.item in ITEMS && f.fruit.seasons.every((s) => SEASONS.includes(s)), k + ': bad fruit');
        if (f.harvest) ok(f.harvest.mat in MATS && f.harvest.seasons.every((s) => SEASONS.includes(s)), k + ': bad harvest ' + JSON.stringify(f.harvest));
      }
      for (const [k, s] of Object.entries(STRUCTS)) {
        ok(isStr(s.name), k + ': structure needs a name');
        if (s.site) ok(s.site in SITES, k + ': unknown nest site ' + s.site);
      }
      for (const [k, s] of Object.entries(SITES)) ok(isStr(s.label) && isStr(s.detail), 'site ' + k + ' needs label and detail');
      const used = new Set(SPECIES.map((sp) => sp.site));
      for (const k of Object.keys(SITES)) ok(used.has(k), 'nest site "' + k + '" is not used by any species');
    }), 'plants and sites');
  });
});

describe('villagers, quests and progress', () => {
  test('villagers and their daily routes stay on the map', () => {
    none(problems((ok) => {
      for (const [id, n] of Object.entries(NPCS)) {
        ok(isStr(n.name) && isStr(n.role), id + ': needs name and role');
        ok((!n.start || inMap(n.start)) && inMap(n.home), id + ': start/home outside the map');
        let last = -1;
        for (const [t, path] of n.sched || []) {
          // night owls (Luna) carry on past midnight
          ok(t > last && t < 2880, id + ': schedule times must increase (' + t + ')');
          last = t;
          for (const pt of path) ok(inMap(pt), id + ': route point outside the map ' + JSON.stringify(pt));
        }
      }
      for (const id of Object.keys(D('NPC_LINES'))) ok(id in NPCS, 'NPC_LINES for unknown villager ' + id);
      for (const id of Object.keys(D('HEART_STORIES'))) ok(id in NPCS, 'HEART_STORIES for unknown villager ' + id);
      for (const [id, g] of Object.entries(D('NPC_GIFTS'))) {
        ok(id in NPCS, 'NPC_GIFTS for unknown villager ' + id);
        for (const k of [...(g.love || []), ...(g.like || [])]) ok(k in ITEMS, id + ' likes an unknown item ' + k);
      }
      for (const t of D('BOARD_TASKS')) ok(t.npc in NPCS && t.mat in MATS && t.n > 0 && isStr(t.text), 'bad board task ' + JSON.stringify(t));
    }), 'villagers');
  });

  test('side quests refer to things that exist', () => {
    const Q = D('QUESTS'), QI = D('QITEMS'), BY = D('QUESTS_BY_ID'), LM = D('LANDMARKS');
    none(problems((ok) => {
      const ids = new Set();
      for (const q of Q) {
        const at = q.id + ': ';
        ok(!ids.has(q.id), 'quest id used twice: ' + q.id); ids.add(q.id);
        ok(BY[q.id] === q, at + 'missing from QUESTS_BY_ID');
        ok(q.npc in NPCS, at + 'unknown villager ' + q.npc);
        ok(isStr(q.title) && Array.isArray(q.ask) && Array.isArray(q.thanks) && isStr(q.hint), at + 'needs title, ask, thanks and hint');
        ok(['find', 'bring', 'plant', 'visit', 'observe', 'deliver', 'fledge', 'place', 'nest', 'trip'].includes(q.kind), at + 'unknown kind ' + q.kind);
        if (q.kind === 'find') ok(q.item in QI, at + 'unknown quest item ' + q.item);
        if (q.mat) ok(q.mat in MATS, at + 'unknown material ' + q.mat);
        const list = (v) => (Array.isArray(v) ? v : [v]);
        if (q.plant) for (const k of list(q.plant)) ok(k in FLORA, at + 'unknown plant ' + k);
        if (q.struct) for (const k of list(q.struct)) ok(k in STRUCTS || k in ITEMS, at + 'unknown structure ' + k);
        if (q.sp) for (const k of list(q.sp)) ok(D('SPECIES_BY_ID')[k], at + 'unknown species ' + k);
        if (q.to) ok(q.to in NPCS, at + 'unknown villager ' + q.to);
        if (q.lm) ok(q.lm in LM, at + 'unknown landmark ' + q.lm);
        if (q.after) ok(BY[q.after], at + 'comes after unknown quest ' + q.after);
        if (q.area) ok(inMap([q.area[0], q.area[1]]) && inMap([q.area[2], q.area[3]]) && q.area[0] <= q.area[2] && q.area[1] <= q.area[3], at + 'search area outside the map');
        const r = q.reward || {};
        for (const k of Object.keys(r.items || {})) ok(k in ITEMS, at + 'rewards unknown item ' + k);
        for (const k of Object.keys(r.mats || {})) ok(k in MATS, at + 'rewards unknown material ' + k);
      }
      for (const [k, l] of Object.entries(LM)) ok(isStr(l.name) && isStr(l.lore) && inMap(l.at), 'landmark ' + k + ': needs name, lore and a spot on the map');
    }), 'quests');
  });

  test('tutorial, letters, ranks, rewards and badges', () => {
    none(problems((ok) => {
      const steps = D('TUTORIAL').map((t) => t.id);
      ok(new Set(steps).size === steps.length, 'tutorial step ids must be unique');
      for (const [k, l] of Object.entries(D('LETTERS'))) ok(isStr(l.from) && isStr(l.title) && isStr(l.body), 'letter ' + k + ' needs from, title and body');
      const max = D('MAX_LEVEL');
      ok(D('RANKS').length >= max, 'every rank needs a name');
      const recipes = D('RECIPES').map((r) => r.id), perks = D('PERK_TEXT');
      for (const [lvl, r] of Object.entries(D('LEVEL_REWARDS'))) {
        ok(+lvl >= 2 && +lvl <= max, 'reward for a rank that does not exist: ' + lvl);
        for (const k of Object.keys(r.items || {})) ok(k in ITEMS, 'rank ' + lvl + ' rewards unknown item ' + k);
        for (const k of Object.keys(r.mats || {})) ok(k in MATS, 'rank ' + lvl + ' rewards unknown material ' + k);
        if (r.recipe) ok(recipes.includes(r.recipe), 'rank ' + lvl + ' unlocks unknown recipe ' + r.recipe);
        if (r.perk) ok(r.perk in perks, 'rank ' + lvl + ' gives unknown perk ' + r.perk);
      }
      // every badge counts something the world tracks
      const w = sim.get('World').create('Badges', 1);
      const ids = new Set();
      for (const b of D('BADGES')) {
        ok(!ids.has(b.id), 'badge id used twice: ' + b.id); ids.add(b.id);
        ok(isStr(b.name) && isStr(b.desc) && sim.get('badgeGoal')(b) > 0, 'badge ' + b.id + ' needs name, desc and a goal');
        ok(Number.isFinite(w.statValue(b.s)), 'badge ' + b.id + ' counts an unknown stat ' + b.s);
      }
    }), 'progress');
  });

  test('festivals: one per season, hosted by villagers', () => {
    const F = D('FESTIVALS');
    assert.deepEqual([...F.map((f) => f.season)].sort(), [0, 1, 2, 3], 'one festival per season');
    none(problems((ok) => {
      for (const f of F) {
        ok(f.host in NPCS, f.id + ': unknown host ' + f.host);
        ok(Array.isArray(f.goal) && f.goal.length === 3 && f.goal[0] < f.goal[1] && f.goal[1] < f.goal[2], f.id + ': bronze < silver < gold');
        ok(f.from < f.until, f.id + ': ends before it starts');
        ok(isStr(f.name) && isStr(f.task) && isStr(f.invite), f.id + ': needs name, task and invite');
        if (f.keep) ok(f.keep in ITEMS || f.keep in STRUCTS, f.id + ': unknown keepsake ' + f.keep);
      }
      for (const id of D('FEST_ORDER')) ok(id in NPCS, 'FEST_ORDER: unknown villager ' + id);
    }), 'festivals');
  });
});

describe('text', () => {
  // The pixel font draws "?" for any character it has no glyph for
  test('every text in the game can be drawn by the pixel font', () => {
    const glyphs = new Set([...Object.keys(D('GLYPHS')), ' ', '\n']);
    const bad = new Map();
    const note = (ch, where, text) => { const k = JSON.stringify(ch) + ' (U+' + ch.codePointAt(0).toString(16).toUpperCase() + ')'; if (!bad.has(k)) bad.set(k, where + ': "' + text.slice(0, 70) + '"'); };
    const walk = (v, where, seen) => {
      if (typeof v === 'string') { const t = v.replace(/\{[a-z]+\}/g, ''); for (const ch of t) if (!glyphs.has(ch)) note(ch, where, v); return; }
      if (!v || typeof v !== 'object' || seen.has(v)) return;
      seen.add(v);
      for (const [k, x] of Object.entries(v)) walk(x, where + '.' + k, seen);
    };
    for (const name of ['SPECIES', 'AMBIENT', 'RARE', 'SEXES', 'SEX_LOOK_LABEL', 'ZONES_LABEL', 'MATS', 'ITEMS', 'FLORA', 'STRUCTS', 'SITES',
      'NPCS', 'NPC_LINES', 'ADA_WELCOME', 'ADA_TIPS', 'ADA_GREETINGS', 'ADA_ALL_DONE', 'BIRD_FACTS', 'TUTORIAL', 'LETTERS', 'QITEMS', 'QUESTS',
      'LANDMARKS', 'RANKS', 'PERK_TEXT', 'BADGES', 'GIFT_LINES', 'HEART_STORIES', 'BOARD_TASKS', 'FESTIVALS', 'FEEDER_THANKS', 'MIGRANTS',
      'HAB_KINDS', 'NEST_STAGE_LABEL', 'HARVEST_LABEL', 'FORAGE_NAMES', 'LOOK_LABELS', 'SEASON_NAMES', 'RIBBONS']) walk(D(name), name, new Set());
    // texts written straight into the client code (only characters beyond plain ASCII, to skip code-like strings)
    for (const dir of ['js/client', 'js/net']) for (const f of fs.readdirSync(path.join(ROOT, dir))) {
      const src = fs.readFileSync(path.join(ROOT, dir, f), 'utf8');
      for (const m of src.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)) for (const ch of m[1]) if (ch.codePointAt(0) > 127 && !glyphs.has(ch)) note(ch, dir + '/' + f, m[1]);
    }
    assert.deepEqual([...bad].map(([ch, where]) => ch + ' in ' + where), [], 'characters without a glyph in js/art/font.js (they would show as "?")');
  });
});
