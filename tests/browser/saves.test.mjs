// Saved valleys from earlier versions (tests/fixtures) continue in the real game: put into the browser's
// storage as a save slot, chosen from the menu, played for a while and saved again.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { ROOT } from '../helpers/sim.mjs';
import { skipWithoutBrowser, launchBrowser, openGame, fileUrl, until, click, press, inGame, withShot, sleep, titleScreen } from '../helpers/browser.mjs';

const DIR = path.join(ROOT, 'tests/fixtures');
const FIXTURES = fs.readdirSync(DIR).filter((f) => f.endsWith('.json.gz')).sort();
// the oldest and the newest save, and the biggest one
const pick = [...new Set([FIXTURES[0], FIXTURES[FIXTURES.length - 1], FIXTURES.find((f) => f.includes('-28d')) || FIXTURES[0]])];

describe('old saves in the browser', { skip: skipWithoutBrowser() }, () => {
  let browser, page, errors;
  before(async () => {
    browser = await launchBrowser();
    ({ page, errors } = await openGame(browser, fileUrl('index.html')));
  });
  after(async () => { if (browser) await browser.close(); });

  for (const f of pick) {
    test('continues the valley saved by ' + f.replace('.json.gz', ''), withShot(() => page, 'save ' + f, async () => {
      const fx = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(DIR, f))));
      // this browser is the one that made the save: same player token and profile, the save in slot 2
      await page.evaluate((fx) => {
        if (G.mode !== 'title') G.quitToTitle();
        localStorage.clear();
        localStorage.setItem('nested.token', fx.made.player.token);
        localStorage.setItem('nested.profile', JSON.stringify({ name: fx.made.player.name, look: { hair: 2 } }));
        localStorage.setItem('nested.save.2', JSON.stringify(fx.save));
      }, fx);
      await page.reload();
      await titleScreen(page);
      await click(page, 't:solo');
      await click(page, 'sl:play1');
      await inGame(page);
      const rec = fx.save.players[fx.made.player.token];
      const got = await page.evaluate(() => ({ valley: G.state.name, coins: G.state.coins, nests: [...G.state.objs.values()].filter((o) => o.type === 'nest').length, inv: G.state.inv, lvl: G.state.prog.lvl }));
      assert.equal(got.valley, fx.save.name);
      assert.equal(got.coins, fx.save.coins);
      assert.equal(got.nests, fx.save.objs.filter((o) => o.type === 'nest').length);
      assert.deepEqual(got.inv, rec.inv, 'the bag is not what was saved');
      if (rec.lvl) assert.equal(got.lvl, rec.lvl);
      // play a little: walk, open the journal, let the birds and the clock run
      await page.evaluate(() => G.closeAll()); // the morning's letters and clue cards
      await press(page, 'KeyS', 400);
      await press(page, 'Tab');
      await until(page, () => G.modal instanceof JournalScreen, null, 5000, 'the journal');
      await press(page, 'Escape');
      await until(page, () => !G.modal, null, 5000, 'the journal to close');
      const t0 = await page.evaluate(() => G.state.clock());
      await until(page, (t0) => G.state.clock() > t0, t0, 10000, 'the clock to run');
      // save and quit, and the slot holds the continued valley
      await press(page, 'Escape');
      await until(page, () => G.modal instanceof PauseScreen, null, 5000, 'the pause menu');
      await click(page, 'ps:quit');
      await until(page, () => G.mode === 'title', null, 5000);
      const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('nested.save.2')));
      assert.equal(saved.name, fx.save.name);
      assert.ok(saved.savedAt > fx.save.savedAt, 'not saved again');
      assert.deepEqual(errors, []);
    }));
  }
});
