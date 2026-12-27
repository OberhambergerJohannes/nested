// Drives the real game in a headless browser (Firefox or Chrome, through puppeteer-core).
//
// The browser is found on this computer: set BROWSER=firefox|chrome to choose, or BROWSER_PATH to point at one.
// Without one, the browser tests are skipped locally and fail on CI (CI=true), so nothing passes by accident.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { ROOT } from './sim.mjs';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const fileUrl = (rel) => pathToFileURL(path.join(ROOT, rel)).href;
export const OUTPUT = path.join(ROOT, '.devtmp', 'test-output');

const CANDIDATES = {
  firefox: ['firefox', '/usr/bin/firefox', '/Applications/Firefox.app/Contents/MacOS/firefox', 'C:\\Program Files\\Mozilla Firefox\\firefox.exe'],
  chrome: ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'],
};

function lookup(cmd) {
  if (cmd.includes('/') || cmd.includes('\\')) return fs.existsSync(cmd) ? cmd : null;
  if (process.platform === 'win32') return null;
  try { return execFileSync('which', [cmd], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null; } catch (e) { return null; }
}

let found;
export function findBrowser() {
  if (found !== undefined) return found;
  const want = (process.env.BROWSER || '').toLowerCase();
  if (process.env.BROWSER_PATH) return (found = { product: want || (/firefox/i.test(process.env.BROWSER_PATH) ? 'firefox' : 'chrome'), path: process.env.BROWSER_PATH });
  for (const product of want ? [want] : ['firefox', 'chrome']) {
    for (const c of CANDIDATES[product] || []) { const p = lookup(c); if (p) return (found = { product, path: p }); }
  }
  return (found = null);
}

const hasPuppeteer = () => { try { createRequire(import.meta.url).resolve('puppeteer-core'); return true; } catch (e) { return false; } };

// for describe(): skip locally when there is no browser (or the test tools are not installed); on CI, run and fail loudly
export const skipWithoutBrowser = () => {
  if (process.env.CI) return false;
  if (!hasPuppeteer()) return 'the browser test tools are not installed: run  npm install';
  return findBrowser() ? false : 'no Firefox or Chrome found (set BROWSER_PATH to run the browser tests)';
};

export async function launchBrowser() {
  const b = findBrowser();
  if (!b) throw new Error('No browser found: install Firefox or Chrome, or set BROWSER_PATH');
  const { default: puppeteer } = await import('puppeteer-core');
  const opts = { browser: b.product, executablePath: b.path, headless: true };
  if (b.product === 'firefox') {
    // let the game's audio start without a click
    opts.extraPrefsFirefox = { 'media.autoplay.default': 0, 'media.autoplay.blocking_policy': 0, 'media.autoplay.block-webaudio': false };
  } else {
    opts.args = ['--autoplay-policy=no-user-gesture-required', '--allow-file-access-from-files'];
    if (process.env.CI) opts.args.push('--no-sandbox'); // GitHub's runners do not allow Chrome's sandbox
  }
  return puppeteer.launch(opts);
}

// Collect everything that goes wrong on a page: uncaught exceptions and console.error
export function watch(page, who = '', ignore = []) {
  const errors = [];
  const skip = (t) => ignore.some((re) => re.test(t));
  page.on('pageerror', (e) => { const t = (e && e.message) || String(e); if (!skip(t)) errors.push(who + t); });
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    // a request the browser could not load: say which
    const where = m.location && m.location() && m.location().url;
    const text = m.text() + (where && /Failed to load/.test(m.text()) ? ' (' + where + ')' : '');
    if (skip(text)) return;
    // an Error object logged with console.error arrives as a handle: fetch its message and stack
    const first = who + 'console.error: ' + text;
    errors.push(first);
    Promise.all(m.args().map((a) => a.evaluate((v) => (v instanceof Error ? v.stack || v.message : typeof v === 'object' ? JSON.stringify(v) : String(v))).catch(() => '?')))
      .then((parts) => {
        if (!parts.length || /Failed to load/.test(m.text())) return;
        const full = parts.join(' '), at = errors.indexOf(first);
        if (at < 0) return;
        if (skip(full)) errors.splice(at, 1); // the full message is one to ignore
        else errors[at] = who + 'console.error: ' + full;
      }, () => {});
  });
  return errors;
}

// Wait until fn (run in the page) returns something truthy; returns it
export async function until(page, fn, arg, ms = 15000, what) {
  const end = Date.now() + ms;
  let v, err;
  while (Date.now() < end) {
    try { v = await page.evaluate(fn, arg); err = null; if (v) return v; } catch (e) { err = e; }
    await sleep(80);
  }
  throw new Error('Timed out waiting for ' + (what || String(fn).slice(0, 120)) + (err ? ' (' + err.message + ')' : ''));
}

export async function openGame(browser, url, { ignore = [], width = 1280, height = 720 } = {}) {
  const page = await browser.newPage();
  await page.setViewport({ width, height });
  const errors = watch(page, '', ignore);
  await page.goto(url);
  await titleScreen(page);
  return { page, errors };
}

// Wait for the title screen, drawn (its buttons exist once a frame has been drawn)
export async function titleScreen(page) {
  await until(page, () => typeof G !== 'undefined' && G.mode === 'title' && !G.modal && G.ui.prev.some((w) => w.id === 't:solo'), null, 20000, 'the title screen');
}

// Where a widget (button, field, tab...) of the canvas UI is, in page coordinates
export async function widgetAt(page, id, ms = 5000) {
  return until(page, (id) => {
    const w = G.ui.prev.find((x) => x.id === id);
    if (!w) return null;
    const c = document.getElementById('game'), r = c.getBoundingClientRect();
    return { x: r.left + (w.x + w.w / 2) / c.width * r.width, y: r.top + (w.y + w.h / 2) / c.height * r.height };
  }, id, ms, 'the widget "' + id + '"').catch(async (e) => {
    const ids = await page.evaluate(() => G.ui.prev.map((x) => x.id)).catch(() => []);
    throw new Error(e.message + '. On screen: ' + ids.join(', '));
  });
}

// Click a widget with the mouse, like a player
export async function click(page, id) {
  const p = await widgetAt(page, id);
  await page.mouse.move(p.x, p.y);
  await sleep(40);
  await page.mouse.down();
  await sleep(40);
  await page.mouse.up();
  await sleep(120);
}

// Hold a key for a while (the game reads the keyboard once per frame)
export async function press(page, key, ms = 80) {
  await page.keyboard.down(key);
  await sleep(ms);
  await page.keyboard.up(key);
  await sleep(100);
}

export async function screenshot(page, name) {
  try {
    fs.mkdirSync(OUTPUT, { recursive: true });
    const file = path.join(OUTPUT, name.replace(/[^a-z0-9._-]+/gi, '_').slice(0, 80) + '.png');
    await page.screenshot({ path: file });
    return file;
  } catch (e) { return null; }
}

// Run a test body; on failure keep a screenshot of the page in .devtmp/test-output (CI uploads that folder)
export function withShot(getPage, name, fn) {
  return async (t) => {
    try { await fn(t); } catch (e) {
      const page = getPage();
      const file = page && await screenshot(page, name);
      if (file) e.message += '\n  screenshot: ' + path.relative(ROOT, file);
      throw e;
    }
  };
}

// Is something drawn? Waits until the game canvas shows at least `min` colours (a blank or single-colour
// canvas means the game did not render); returns how many it found
export async function canvasColours(page, min = 2, ms = 5000) {
  const count = () => page.evaluate(() => {
    const c = document.getElementById('game');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const seen = new Set();
    for (let i = 0; i < d.length; i += 4 * 97) seen.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
    return seen.size;
  });
  const end = Date.now() + ms;
  let n = await count();
  while (n < min && Date.now() < end) { await sleep(100); n = await count(); }
  return n;
}

// Start a solo game directly (for tests about what happens inside a game, not about the menus)
export async function startSolo(page, { slot = 1, valley = 'Testvalley', name = 'Tester' } = {}) {
  await page.evaluate(({ slot, valley, name }) => { Profile.set({ name, look: { hair: 1 } }); G.startHosting('solo', slot, valley); }, { slot, valley, name });
  await inGame(page);
}

// Wait until a game is running and its first view is painted (the loading screen is gone)
export async function inGame(page) {
  await until(page, () => G.mode === 'play' && !!G.me && !!G.state && !G.loading, null, 25000, 'the game to start');
}
