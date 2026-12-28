// Old nests in the running game: the action key cleans out a nest box, and the site screen lets you build
// a new nest straight away (the old one is cleaned out first).
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { skipWithoutBrowser, launchBrowser, openGame, fileUrl, startSolo, withShot, until, press, click } from '../helpers/browser.mjs';

describe('old nests in the game', { skip: skipWithoutBrowser() }, () => {
  let browser, page, errors;
  const t = (name, fn) => test(name, withShot(() => page, 'nests ' + name, fn));
  before(async () => {
    browser = await launchBrowser();
    ({ page, errors } = await openGame(browser, fileUrl('index.html')));
    await startSolo(page, { valley: 'Featherbrook' });
  });
  after(async () => { if (browser) await browser.close(); });

  // A nest box holding an old Blue Tit nest, and the player right below it, facing it
  const oldNestBox = () => page.evaluate(() => {
    G.closeAll();
    const w = G.link.world, me = w.players.get(G.link.pid);
    const free = (x, y) => inBounds(x, y) && w.tiles[tIdx(x, y)] === T.GRASS && !w.occ[tIdx(x, y)];
    let spot = null;
    for (let r = 2; r < 14 && !spot; r++) {
      for (let dx = -r; dx <= r && !spot; dx++) {
        const x = Math.floor(me.x / TS) + dx, y = Math.floor(me.y / TS) - r;
        if (free(x, y) && free(x, y + 1)) spot = [x, y];
      }
    }
    // nothing else to pick up close by (the day's twigs and Field Notes lie about at random)
    for (const o of [...w.objs.values()]) {
      if (['forage', 'puddle', 'web', 'qitem'].includes(o.type) && Math.abs(o.x - spot[0]) <= 3 && Math.abs(o.y - spot[1]) <= 3) w.removeObj(o);
    }
    const box = w.addObj({ type: 'struct', kind: 'box_small', x: spot[0], y: spot[1], pl: 1 });
    const nest = w.addObj({ type: 'nest', kind: 'bluetit', x: spot[0], y: spot[1], host: box.id, slot: 0, st: 'old', t: 0, eggs: 0, ch: 0, cl: 0, arr: 0, by: 'Wren', d: 0 });
    w.flush();
    const x = spot[0] * TS + 8, y = (spot[1] + 1) * TS + 12;
    me.x = x; me.y = y; G.me.x = x; G.me.y = y; G.me.d = 3; me.d = 3;
    G.selSlot = -1;
    return { box: box.id, nest: nest.id };
  });

  t('the action key cleans out an old nest box', async () => {
    const { nest } = await oldNestBox();
    // (for a frame or two the game may not know about the new box yet, and offers something else)
    await until(page, () => G.target && G.target.label === 'Clean out the old nest', null, 5000).catch(() => {});
    assert.equal(await page.evaluate(() => G.target && G.target.label), 'Clean out the old nest');
    await press(page, 'KeyE');
    await until(page, (id) => !G.state.objs.has(id) && !G.link.world.objs.has(id), nest, 5000, 'the old nest to be cleaned out');
    assert.ok(await page.evaluate(() => G.toasts.some((x) => /cleaned out/.test(x.text))), 'no toast');
  });

  t('a new nest can be built over an old one from the site screen', async () => {
    const { nest } = await oldNestBox();
    await page.evaluate(() => {
      const w = G.link.world;
      w.journal.bluetit.h = 3;
      Object.assign(w.mats, { moss: 10, feather: 10, wool: 10, herbs: 10 });
      w.ev('mats', w.mats); w.ev('jr', 'bluetit', w.journal.bluetit); w.flush();
    });
    await until(page, () => G.target && G.target.alt === 'Nest site', null, 5000, 'the nest site on the alt key');
    await press(page, 'KeyF');
    await until(page, () => G.modal instanceof SiteScreen, null, 5000, 'the nest site screen');
    await until(page, () => G.ui.prev.some((w) => w.id === 'si:build'), null, 5000, 'the build button');
    await click(page, 'si:build');
    await until(page, (id) => !G.link.world.objs.has(id) && [...G.link.world.objs.values()].some((o) => o.type === 'nest' && o.kind === 'bluetit' && o.st === 'built'), nest, 5000, 'the new nest in place of the old one');
  });

  t('nothing went wrong on the page', async () => {
    assert.deepEqual(errors, []);
  });
});
