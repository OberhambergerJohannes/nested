// Saved valleys from earlier versions of the game (tests/fixtures, made by tests/make-fixture.mjs) must load in
// this version, keep everything they had, give the returning player their things back, and play on.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { loadSim, plain, ROOT } from '../helpers/sim.mjs';
import { makeBot } from '../helpers/bot.mjs';
import { worldProblems, saveFormat } from '../helpers/check.mjs';

const DIR = path.join(ROOT, 'tests/fixtures');
const FIXTURES = fs.readdirSync(DIR).filter((f) => f.endsWith('.json.gz')).sort();
const readFixture = (f) => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(DIR, f))));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// What loading an old save may change: the save time, the day's featured birds and visitors (picked again when
// an old save has none that fit), the next free object id (new buildings get added)
const MAY_CHANGE = new Set(['savedAt', 'featured', 'visitors', 'nextId', 'objs', 'journal']);

test('there are saved valleys to test with', () => {
  assert.ok(FIXTURES.length >= 3, 'tests/fixtures has ' + FIXTURES.length + ' saves');
});

for (const f of FIXTURES) {
  describe('a valley saved by ' + f.replace('.json.gz', ''), () => {
    const fx = readFixture(f), old = fx.save;
    const sim = loadSim({ seed: 9 });
    const World = sim.get('World');
    let w;

    test('loads without errors', () => {
      w = World.fromSave(sim.parse(JSON.stringify(old)));
      assert.deepEqual(sim.errors, []);
      assert.deepEqual(worldProblems(sim, w), []);
    });

    test('keeps everything it had', () => {
      const now = plain(w.serialize());
      const lost = Object.keys(old).filter((k) => !(k in now));
      assert.deepEqual(lost, [], 'parts of the save are gone');
      for (const k of Object.keys(old)) if (!MAY_CHANGE.has(k)) assert.ok(same(old[k], now[k]), `"${k}" changed:\n  was ${JSON.stringify(old[k]).slice(0, 300)}\n  now ${JSON.stringify(now[k]).slice(0, 300)}`);
      // every object is still there, unchanged (new buildings may have been added)
      const byId = new Map(now.objs.map((o) => [o.id, o]));
      const changed = old.objs.filter((o) => !same(o, byId.get(o.id)));
      assert.deepEqual(changed.map((o) => o.type + ' ' + o.kind + ' #' + o.id), [], 'objects changed or gone');
      assert.ok(now.nextId >= old.nextId);
      // every journal page is unchanged; birds added since then get a fresh page
      for (const [id, j] of Object.entries(old.journal)) assert.ok(same(j, now.journal[id]), 'journal page of ' + id + ' changed');
    });

    test('the player who saved it gets their bag, place and rank back', () => {
      const rec = old.players[fx.made.player.token];
      assert.ok(rec, 'the fixture has no saved player');
      w.out = { send() {}, broadcast() {} };
      const p = w.join('L', sim.parse(JSON.stringify({ t: 'hello', token: fx.made.player.token, name: fx.made.player.name, look: {} })));
      for (const k of ['inv', 'x', 'y', 'lvl', 'xp']) if (k in rec) assert.ok(same(p[k], rec[k]), `${k}: saved ${JSON.stringify(rec[k])}, got ${JSON.stringify(p[k])}`);
      w.leave('L');
      assert.deepEqual(sim.errors, []);
    });

    test('plays on for a week, and saves and loads again unchanged', () => {
      const bot = makeBot(sim, w, { token: fx.made.player.token, name: fx.made.player.name, seed: 3 });
      const start = plain(w.time);
      for (let d = 0; d < 7; d++) {
        bot.day();
        assert.deepEqual(sim.errors, [], 'errors on day ' + (d + 1));
        assert.deepEqual(worldProblems(sim, w), [], 'inconsistent after day ' + (d + 1));
      }
      assert.notDeepEqual(plain(w.time), start, 'the days did not pass');
      const save = JSON.stringify(Object.assign(w.serialize(), { savedAt: 0 }));
      const again = World.fromSave(sim.parse(save));
      assert.equal(JSON.stringify(Object.assign(again.serialize(), { savedAt: 0 })), save);
      assert.deepEqual(sim.errors, []);
    });
  });
}

// A reminder rather than a failure: when the way saves are written changes, keep a save of the new format
test('there is a saved valley in the current save format', (t) => {
  const current = saveFormat(fs.readFileSync(path.join(ROOT, 'js/sim/world.js'), 'utf8'));
  assert.ok(current, 'World.serialize() not found');
  if (!FIXTURES.some((f) => readFixture(f).made.format === current)) {
    t.skip('the save format changed (World.serialize): after committing, add a save of it with  node tests/make-fixture.mjs --rich --days 14');
  }
});
