// Whole games, played by a bot through the same messages the game client sends (see tests/helpers/bot.mjs).
// If a change breaks the tutorial, the nesting cycle, the days, co-op bedtime or the world's bookkeeping,
// a bot that plays honestly stops getting anywhere and these tests notice.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSim, plain } from '../helpers/sim.mjs';
import { makeBot } from '../helpers/bot.mjs';
import { worldProblems } from '../helpers/check.mjs';

function valley(seed = 1, worldSeed = 99) {
  const sim = loadSim({ seed });
  return { sim, w: sim.get('World').create('Botvalley', worldSeed) };
}
const daily = (sim, w, d) => {
  assert.deepEqual(sim.errors, [], 'errors on day ' + d);
  assert.deepEqual(worldProblems(sim, w), [], 'inconsistent after day ' + d);
};

describe('a new player, playing honestly', () => {
  for (const [seed, worldSeed] of [[1, 99], [2, 4242], [3, 7]]) {
    test(`finishes the tutorial and raises a first brood (valley ${worldSeed})`, () => {
      const { sim, w } = valley(seed, worldSeed);
      const bot = makeBot(sim, w, { seed });
      const TUTORIAL = sim.get('TUTORIAL');
      let tutorialDay = 0, broodDay = 0;
      for (let d = 1; d <= 12 && !(tutorialDay && broodDay); d++) {
        bot.day();
        daily(sim, w, d);
        if (!tutorialDay && w.quest >= TUTORIAL.length) tutorialDay = d;
        if (!broodDay && w.journal.blackbird.n > 0) broodDay = d;
      }
      assert.ok(tutorialDay, 'the tutorial was not finished in 12 days (stuck at "' + (TUTORIAL[w.quest] || {}).id + '")');
      assert.ok(broodDay, 'no blackbird chicks fledged in 12 days');
      assert.ok(w.stats.fledged >= 1);
    });
  }

  test('plays a whole year: every season, new birds, more nests, a better rank', () => {
    const { sim, w } = valley(4, 1234);
    const bot = makeBot(sim, w, { seed: 4 });
    const seasons = new Set();
    for (let d = 1; d <= 28; d++) { bot.day(); daily(sim, w, d); seasons.add(w.time.season); }
    assert.deepEqual(plain(w.time), { min: sim.get('DAY_START'), day: 1, season: 0, year: 2 });
    assert.equal(seasons.size, 4);
    const nested = Object.values(w.journal).filter((j) => j.n > 0).length;
    const learned = Object.values(w.journal).filter((j) => j.h >= 3).length;
    assert.ok(nested >= 2, 'only ' + nested + ' species nested in a year');
    assert.ok(learned >= 5, 'only ' + learned + ' nests learned in a year');
    assert.ok(bot.player().lvl >= 5, 'still at rank ' + bot.player().lvl);
    assert.ok(w.mail.length >= 5, 'hardly any letters');
    assert.ok(w.coins > 0);
  });
});

describe('a valley full of nests', () => {
  test('a year with plenty of materials: many species raise their young, nothing goes wrong', () => {
    const { sim, w } = valley(5, 2024);
    const bot = makeBot(sim, w, { seed: 5, cheat: true });
    for (let d = 1; d <= 28; d++) { bot.day(); daily(sim, w, d); }
    const nested = Object.values(w.journal).filter((j) => j.n > 0).length;
    assert.ok(nested >= 10, 'only ' + nested + ' species nested');
    assert.ok(w.stats.fledged >= nested);
  });
});

describe('two players in one valley', () => {
  test('a week together: the day ends only when both are in bed', () => {
    const { sim, w } = valley(6, 31);
    const a = makeBot(sim, w, { pid: 'L', name: 'Ann', seed: 6 });
    const b = makeBot(sim, w, { pid: 'G1', name: 'Bea', seed: 16 });
    for (let d = 1; d <= 7; d++) {
      a.day({ bed: false });
      b.day({ bed: false });
      const day = w.time.day;
      a.goToBed();
      assert.equal(w.time.day, day, 'the day ended with Bea still up');
      b.goToBed();
      assert.notEqual(w.time.day, day, 'both in bed, but the day did not end');
      daily(sim, w, d);
      if (d === 3) { // Bea goes home for a day and comes back
        w.leave('G1');
        a.day();
        w.join('G1', sim.parse('{"t":"hello","token":"bot-G1","name":"Bea","look":{}}'));
        w.flush();
      }
    }
    assert.equal(w.players.size, 2);
    assert.ok(w.stats.days >= 9);
  });
});
