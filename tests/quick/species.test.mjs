// Every species can be nested, start to finish (built > pair > eggs > chicks > fledged), and the males and females
// share the work the way the real birds do.
//
// The nesting run is tools/speciestest.html (the developer page), run here without a browser: it prepares the
// right habitat for each species on the standard map, builds the nest and sleeps until the young fledge.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadSim, ROOT, scriptList } from '../helpers/sim.mjs';

const page = fs.readFileSync(path.join(ROOT, 'tools/speciestest.html'), 'utf8');
const inline = page.slice(page.lastIndexOf('<script>') + '<script>'.length, page.lastIndexOf('</script>'));

function nestEverySpecies(seed) {
  const scripts = scriptList('tools/speciestest.html').map((s) => path.posix.normalize(path.posix.join('tools', s)));
  const sim = loadSim({ scripts, globals: { location: { hash: '#' + seed } } });
  sim.run('var window = globalThis;');
  sim.run(inline);
  return { R: sim.get('RESULT'), errors: sim.errors };
}

describe('every species can be nested', () => {
  for (const seed of [1, 2, 3]) {
    test('random seed ' + seed, () => {
      const { R, errors } = nestEverySpecies(seed);
      assert.equal(R.error, undefined, 'the run crashed: ' + R.error);
      const failed = Object.entries(R.results).filter(([, r]) => !(r.nested > 0))
        .map(([id, r]) => id + ': ' + (r.err || 'never fledged') + (r.why ? ' (' + r.why.join('; ') + ')' : '') + (r.steps ? ' [' + r.steps.join(' > ') + ']' : ''));
      assert.deepEqual(failed, [], 'species that did not nest');
      assert.equal(Object.keys(R.results).length, loadSim().get('SPECIES').length, 'not every species was tried');
      assert.deepEqual(errors, [], 'the world logged errors');
    });
  }
});

describe('males and females at the nest', () => {
  const sim = loadSim();
  const G = (n) => sim.get(n);
  const sitter = G('sitterSex'), song = G('songFor'), variant = G('sexVariant'), SEXES = G('SEXES');
  const day = (id, nest = 5) => { const out = new Set(); for (let m = 0; m < 1440; m += 15) out.add(sitter(id, m, nest)); return [...out].sort().join(''); };

  test('only the female incubates where that is true (Blackbird, Robin, Wren…)', () => {
    for (const [id, s] of Object.entries(SEXES)) if (s.incub === 'f' && !s.mshift) assert.equal(day(id), 'f', id);
  });

  test('pairs that share take turns, and the right one sits through the night', () => {
    // Great Spotted Woodpecker: the male sits at night; Kingfisher: the female
    assert.equal(day('woodpecker'), 'fm');
    assert.equal(sitter('woodpecker', 23 * 60, 5), 'm');
    assert.equal(sitter('woodpecker', 3 * 60, 5), 'm');
    assert.equal(sitter('kingfisher', 23 * 60, 5), 'f');
    for (const [id, s] of Object.entries(SEXES)) if (s.incub === 'both') assert.equal(day(id), 'fm', id + ' should share');
  });

  test('the Nightjar father takes over at dawn and dusk only', () => {
    const sx = SEXES.nightjar;
    for (const [a, b] of sx.mshift) assert.equal(sitter('nightjar', Math.round((a + b) / 2), 5), 'm');
    assert.equal(sitter('nightjar', 12 * 60, 5), 'f');
  });

  test('a Penduline Tit nest has one parent, the same all day', () => {
    for (let nest = 1; nest < 40; nest++) assert.equal(day('penduline', nest).length, 1, 'nest ' + nest);
    const parents = new Set(); for (let nest = 1; nest < 40; nest++) parents.add(sitter('penduline', 600, nest));
    assert.deepEqual([...parents].sort(), ['f', 'm'], 'sometimes the male, sometimes the female');
  });

  test('only the sex that sings sings', () => {
    assert.equal(song('blackbird', 'm'), 'blackbird');
    assert.equal(song('blackbird', 'f'), null);
    assert.equal(song('mallard', 'm'), null, 'the loud quack is the female\'s');
    assert.equal(song('mallard', 'f'), 'mallard');
    assert.equal(song('cuckoo', 'f'), 'cuckooF', 'the female cuckoo bubbles');
    assert.equal(song('tawny', 'f'), 'tawnyF', 'the female tawny calls "ke-wick"');
    assert.equal(song('robin', 'f'), 'robin', 'both robins sing');
    for (const id of Object.keys(SEXES)) assert.equal(song(id, 'j'), null, 'young birds do not sing: ' + id);
  });

  test('looks: the female has her own plumage where it differs; the drake has an eclipse plumage in summer', () => {
    for (const [id, s] of Object.entries(SEXES)) {
      if (s.look === 'alike') assert.equal(variant(id, 'f'), '', id);
      else assert.ok(variant(id, 'f') !== variant(id, 'm'), id);
    }
    assert.equal(variant('mallard', 'm', G('SPRING')), 'm');
    assert.equal(variant('mallard', 'm', 1), 'e');
  });

  test('the nest screen describes every species\' family life', () => {
    for (const sp of G('SPECIES')) {
      for (const f of ['eggsLine', 'chicksLine']) {
        const t = G(f)(sp.id);
        assert.ok(typeof t === 'string' && t.length > 10 && /[.!]$/.test(t), sp.id + ' ' + f + ': ' + t);
      }
    }
  });
});
