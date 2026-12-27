// Every sound of the game is rendered (faster than real time, with the browser's OfflineAudioContext) and
// must make a sound, with no broken samples: every bird song, every sound effect, every piece of music and
// the ambience.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { skipWithoutBrowser, launchBrowser, openGame, fileUrl, startSolo, withShot, sleep } from '../helpers/browser.mjs';

describe('the sounds of the game', { skip: skipWithoutBrowser() }, () => {
  let browser, page, errors;
  const t = (name, fn) => test(name, withShot(() => page, 'audio ' + name, fn));
  before(async () => {
    browser = await launchBrowser();
    ({ page, errors } = await openGame(browser, fileUrl('index.html')));
    await startSolo(page);
    await page.evaluate(() => {
      // render what `play` schedules into an offline context, through the game's own mixer; returns the peak level
      window.__render = async (seconds, play) => {
        const off = new OfflineAudioContext(2, Math.ceil(22050 * seconds), 22050);
        const keep = {};
        for (const k of ['ctx', 'unlocked', 'master', 'sfxGain', 'musicGain', 'ambGain', 'noiseBuf', 'radio', 'amb']) keep[k] = Audio2[k];
        const AC = window.AudioContext;
        window.AudioContext = function () { return off; };
        try {
          Audio2.unlocked = false; Audio2.radio = null; Audio2.amb = null;
          Audio2.unlock();
          window.AudioContext = AC;
          play(off);
          const buf = await off.startRendering();
          let peak = 0, bad = 0;
          for (let c = 0; c < buf.numberOfChannels; c++) for (const v of buf.getChannelData(c)) { if (!Number.isFinite(v)) bad++; else if (Math.abs(v) > peak) peak = Math.abs(v); }
          return { peak, bad };
        } finally {
          window.AudioContext = AC;
          Object.assign(Audio2, keep);
        }
      };
    });
  });
  after(async () => { if (browser) await browser.close(); });

  const check = (results) => {
    const silent = Object.entries(results).filter(([, r]) => !(r.peak > 1e-4)).map(([k]) => k);
    const broken = Object.entries(results).filter(([, r]) => r.bad > 0).map(([k]) => k);
    assert.deepEqual(silent, [], 'no sound from these');
    assert.deepEqual(broken, [], 'broken samples (NaN) in these');
  };

  t('every bird song and call', async () => {
    const res = await page.evaluate(async () => {
      const keys = [...new Set([...Audio2.song.toString().matchAll(/case '([a-zA-Z]+)'/g)].map((m) => m[1]))];
      const out = {};
      for (const k of keys) out[k] = await __render(4, () => Audio2.song(k));
      return out;
    });
    assert.ok(Object.keys(res).length >= 80, 'only ' + Object.keys(res).length + ' songs found');
    check(res);
  });

  t('every sound effect', async () => {
    const res = await page.evaluate(async () => {
      const src = Audio2.sfx.toString();
      const keys = [...new Set([...src.matchAll(/case '([a-zA-Z]+)'/g)].map((m) => m[1]))];
      const out = {};
      for (const k of keys) out[k] = await __render(2, () => Audio2.sfx(k));
      return out;
    });
    assert.ok(Object.keys(res).length >= 30, 'only ' + Object.keys(res).length + ' sound effects found');
    check(res);
  });

  t('every piece of music', async () => {
    const res = await page.evaluate(async () => {
      const out = {};
      for (const song of LOFI_SONGS) {
        out[song.id] = await __render(10, (ctx) => {
          const r = new LofiRadio(ctx, Audio2.musicGain);
          r.start(0.05, song);
          for (let i = 0; i < 400; i++) r.warmUp(50);
          r.scheduleUntil(10);
        });
      }
      return out;
    });
    assert.ok(Object.keys(res).length >= 3, 'only ' + Object.keys(res).length + ' songs');
    check(res);
  });

  t('the ambience: by the water, winter wind, crickets on a summer night, rain', async () => {
    const res = await page.evaluate(async () => {
      const out = {};
      const S = G.state, keep = { time: { ...S.time }, weather: S.weather };
      // a spot with plenty of water around it (every valley has its pond and stream)
      let water = null, best = 0;
      for (let y = 6; y < MAP_H - 6; y += 2) for (let x = 6; x < MAP_W - 6; x += 2) {
        let n = 0;
        for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (isWaterT(S.tiles[tIdx(x + dx, y + dy)])) n++;
        if (n > best) { best = n; water = { x: x * TS + 8, y: y * TS + 8 }; }
      }
      const dry = { x: G.me.x, y: G.me.y };
      const cases = {
        'by the water': [water, { season: SPRING, min: 600 }],
        'winter wind': [dry, { season: WINTER, min: 600 }],
        'a summer night': [dry, { season: SUMMER, min: 23 * 60 }],
      };
      for (const [label, [at, time]] of Object.entries(cases)) {
        Object.assign(S.time, time); S.weather = 'sun';
        out[label] = await __render(4, () => { for (let i = 0; i < 60; i++) Audio2.updateAmbience(S, at, 50); });
      }
      Object.assign(S.time, keep.time);
      out.rain = await __render(3, () => Audio2.setRain(true));
      Audio2.setRain(false);
      S.weather = keep.weather;
      return out;
    });
    check(res);
  });

  t('nothing went wrong on the page', async () => {
    await sleep(300);
    assert.deepEqual(errors, []);
  });
});
