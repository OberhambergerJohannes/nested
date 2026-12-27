// A "monkey": random keys and random clicks on whatever is on screen, for a while, in a running game — menus,
// windows, chat, the pause menu and back. Nothing may go wrong, and the game must still be running at the end.
//
// Repeat a run with   MONKEY_SEED=<seed> npm run test:browser
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { skipWithoutBrowser, launchBrowser, openGame, fileUrl, startSolo, until, sleep, screenshot, inGame } from '../helpers/browser.mjs';

const SEED = +(process.env.MONKEY_SEED || Date.now() % 100000);
const SECONDS = +(process.env.MONKEY_SECONDS || 25);
// buttons that would open a file dialog or download a file on this computer
const AVOID = /^sl:(exp|imp)/;
const KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyE', 'Space', 'KeyF', 'Enter',
  'Escape', 'Tab', 'KeyJ', 'KeyI', 'KeyB', 'KeyM', 'KeyT', 'KeyQ', 'KeyR', 'Digit1', 'Digit2', 'Digit5', 'Backspace', 'KeyX', 'KeyH'];

function rng(seed) {
  let s = seed >>> 0;
  const r = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.pick = (a) => a[Math.floor(r() * a.length)];
  return r;
}

describe('a monkey at the keyboard (seed ' + SEED + ')', { skip: skipWithoutBrowser() }, () => {
  let browser, page, errors;
  before(async () => {
    browser = await launchBrowser();
    ({ page, errors } = await openGame(browser, fileUrl('index.html')));
    await startSolo(page, { valley: 'Monkeyvalley' });
  });
  after(async () => { if (browser) await browser.close(); });

  test(`${SECONDS} seconds of random keys and clicks`, async () => {
    const R = rng(SEED);
    const log = [], visited = new Set();
    const end = Date.now() + SECONDS * 1000;
    try {
      while (Date.now() < end && !errors.length) {
        const roll = R();
        if (roll < 0.45) {
          const key = R.pick(KEYS), hold = 30 + Math.floor(R() * 400);
          log.push('key ' + key + ' ' + hold + 'ms');
          await page.keyboard.down(key); await sleep(hold); await page.keyboard.up(key);
        } else if (roll < 0.85) {
          // a widget on screen, or anywhere on the canvas
          const target = await page.evaluate((avoid, r1, r2) => {
            const c = document.getElementById('game'), b = c.getBoundingClientRect();
            const ws = G.ui.prev.filter((w) => !new RegExp(avoid).test(w.id));
            const w = ws.length && r1 < 0.8 ? ws[Math.floor(r2 * ws.length)] : null;
            const [x, y] = w ? [w.x + w.w / 2, w.y + w.h / 2] : [r2 * c.width, r1 * c.height];
            return { id: w ? w.id : 'canvas', x: b.left + x / c.width * b.width, y: b.top + y / c.height * b.height };
          }, AVOID.source, R(), R());
          log.push('click ' + target.id);
          await page.mouse.click(target.x, target.y, { delay: 20 + Math.floor(R() * 60) });
        } else if (roll < 0.92) {
          const text = R() < 0.5 ? 'hello' : 'ÄÖü 🐦 <b>';
          log.push('type ' + text);
          await page.keyboard.type(text, { delay: 10 });
        } else if (roll < 0.94) {
          log.push('a night passes');
          await page.evaluate(() => { if (G.link && G.link.world) { G.link.world.newDay(); G.link.world.flush(); } });
        } else {
          log.push('wait');
          await sleep(200 + Math.floor(R() * 600));
        }
        await sleep(20);
        visited.add(await page.evaluate(() => G.mode + (G.modal ? ' ' + G.modal.constructor.name : '')).catch(() => '?'));
      }
      assert.deepEqual(errors, [], 'went wrong after: ' + log.slice(-10).join(' | '));
      assert.ok(visited.size >= 4, 'the monkey hardly got around: ' + [...visited].join(', '));
      if (process.env.MONKEY_SEED) console.log('visited: ' + [...visited].join(', '));
      // afterwards the game still works: back to a running valley
      await page.evaluate(() => { G.closeAll(); if (G.mode !== 'play') G.startHosting('solo', 3, 'Aftervalley'); });
      await inGame(page);
      const t0 = await page.evaluate(() => G.state.clock());
      await until(page, (t0) => G.state.clock() !== t0, t0, 10000, 'the game clock to run after the monkey');
      assert.deepEqual(errors, []);
    } catch (e) {
      const shot = await screenshot(page, 'monkey-' + SEED);
      e.message += `\n  seed ${SEED} (repeat with MONKEY_SEED=${SEED}); last actions: ${log.slice(-15).join(' | ')}` + (shot ? '\n  screenshot: ' + shot : '');
      throw e;
    }
  });
});
