// The game as a player starts it: opened as a file (index.html, and the one-file build dist/nested.html),
// through the real menus with mouse and keyboard, playing a little, saving, and continuing after a reload.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { skipWithoutBrowser, launchBrowser, openGame, fileUrl, until, click, press, sleep, canvasColours, withShot, inGame, titleScreen } from '../helpers/browser.mjs';

// click a text field and wait until it takes the typing
async function editField(page, id) {
  await click(page, id);
  await until(page, (id) => G.ui.editing === id, id, 3000, 'the field ' + id + ' to take typing');
}

for (const file of ['index.html', 'dist/nested.html']) {
  describe('the game from ' + file, { skip: skipWithoutBrowser() }, () => {
    let browser, page, errors;
    const t = (name, fn) => test(name, withShot(() => page, file + ' ' + name, fn));
    before(async () => {
      browser = await launchBrowser();
      ({ page, errors } = await openGame(browser, fileUrl(file)));
    });
    after(async () => { if (browser) await browser.close(); });

    t('shows the title screen', async () => {
      assert.equal(await page.evaluate(() => G.mode), 'title');
      for (const id of ['t:solo', 't:help', 't:set']) assert.ok(await page.evaluate((id) => G.ui.prev.some((w) => w.id === id), id), 'no ' + id + ' button');
      assert.ok(await canvasColours(page, 9) > 8, 'the title screen looks blank');
      assert.equal(await page.evaluate(() => G.server), false, 'opened as a file: no co-op server');
    });

    t('makes a new valley through the menus', async () => {
      await click(page, 't:solo');
      await click(page, 'sl:new0');
      await editField(page, 'cr:name');
      await page.keyboard.type('Robn', { delay: 30 });
      // a quick correction: Backspace and the next letters within one frame must stay in order
      await page.keyboard.press('Backspace');
      await page.keyboard.type('in');
      await until(page, () => G.modal.name === 'Robin', null, 3000, 'the name "Robin"').catch(async (e) => { throw new Error(e.message + ', got "' + await page.evaluate(() => G.modal.name) + '"'); });
      await editField(page, 'cr:valley');
      for (let i = 0; i < 14; i++) await page.keyboard.press('Backspace');
      await page.keyboard.type('Hazelbrook', { delay: 30 });
      await until(page, () => G.modal.valley === 'Hazelbrook', null, 3000, 'the valley name').catch(async (e) => { throw new Error(e.message + ', got "' + await page.evaluate(() => G.modal.valley) + '"'); });
      await page.keyboard.press('Enter'); // leaves the text field
      await until(page, () => !G.ui.editing, null, 3000, 'the field to close');
      await click(page, 'cr:go');
      await inGame(page);
      const s = await page.evaluate(() => ({ valley: G.state.name, me: G.me.name, slot: G.slot }));
      assert.deepEqual(s, { valley: 'Hazelbrook', me: 'Robin', slot: 1 });
      assert.ok(await canvasColours(page, 31) > 30, 'the valley looks blank');
    });

    t('the clock runs and the player walks with the keyboard', async () => {
      const t0 = await page.evaluate(() => G.state.clock());
      const x0 = await page.evaluate(() => G.me.x);
      await press(page, 'KeyD', 700);
      await press(page, 'ArrowLeft', 200);
      const x1 = await page.evaluate(() => G.me.x);
      assert.ok(x1 > x0 + 8, `did not walk right (${x0} -> ${x1})`);
      await until(page, (t0) => G.state.clock() > t0, t0, 10000, 'the game clock to move');
    });

    t('the journal, bag, map and pause menu open with their keys and close again', async () => {
      for (const [key, screen] of [['Tab', 'JournalScreen'], ['KeyI', 'BagScreen'], ['KeyM', 'MapScreen'], ['Escape', 'PauseScreen']]) {
        await press(page, key);
        await until(page, (s) => G.modal && G.modal.constructor.name === s, screen, 3000, screen);
        await sleep(200);
        if (screen === 'PauseScreen') await click(page, 'ps:res'); else await press(page, 'Escape');
        await until(page, () => !G.modal, null, 3000, screen + ' to close');
      }
    });

    t('reads the welcome letter at the mailbox', async () => {
      await page.evaluate(() => { const m = firstObj(G.state, 'building', 'mailbox'); G.me.x = m.x * TS + 8; G.me.y = (m.y + 1) * TS + 8; });
      await sleep(300);
      await press(page, 'KeyE');
      await until(page, () => G.modal && G.modal.constructor.name === 'MailScreen', null, 3000, 'the letters');
      await sleep(300);
      await until(page, () => G.state.mail.every((l) => l.read), null, 3000, 'the letter to be read');
      await press(page, 'Escape');
      await until(page, () => !G.modal, null, 3000);
    });

    t('saves when quitting and continues after a reload', async () => {
      const before = await page.evaluate(() => ({ coins: G.state.coins, day: G.state.time.day, mail: G.state.mail.length, x: Math.round(G.me.x) }));
      await press(page, 'Escape');
      await until(page, () => G.modal instanceof PauseScreen, null, 5000, 'the pause menu');
      await click(page, 'ps:quit');
      await until(page, () => G.mode === 'title', null, 5000, 'the title screen');
      await page.reload();
      await titleScreen(page);
      await click(page, 't:solo');
      await click(page, 'sl:play0');
      await inGame(page);
      const now = await page.evaluate(() => ({ coins: G.state.coins, day: G.state.time.day, mail: G.state.mail.length, x: Math.round(G.me.x), valley: G.state.name, read: G.state.mail.every((l) => l.read) }));
      assert.equal(now.valley, 'Hazelbrook');
      assert.deepEqual({ coins: now.coins, day: now.day, mail: now.mail }, { coins: before.coins, day: before.day, mail: before.mail });
      assert.ok(Math.abs(now.x - before.x) < 4, 'not back where they were');
      assert.ok(now.read, 'the letter is unread again');
    });

    t('nothing went wrong on the page', async () => {
      await sleep(500);
      assert.deepEqual(errors, []);
    });
  });
}
