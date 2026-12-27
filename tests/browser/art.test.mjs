// All of Nested's art is generated in code: every sprite sheet must draw (tools/artsheets.html), and every
// choice in the wardrobe must make a picture.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { skipWithoutBrowser, launchBrowser, fileUrl, until, watch, withShot, sleep } from '../helpers/browser.mjs';

describe('the art', { skip: skipWithoutBrowser() }, () => {
  let browser, page, errors;
  const t = (name, fn) => test(name, withShot(() => page, 'art ' + name, fn));
  before(async () => {
    browser = await launchBrowser();
    page = await browser.newPage();
    errors = watch(page);
    await page.goto(fileUrl('tools/artsheets.html'));
    await until(page, () => window.SHEETS && Object.keys(window.SHEETS).length > 0, null, 30000, 'the art sheets');
  });
  after(async () => { if (browser) await browser.close(); });

  t('every sprite sheet draws, and none is empty', async () => {
    const sheets = await page.evaluate(async () => {
      const out = {};
      for (const [name, url] of Object.entries(window.SHEETS)) {
        const img = new Image();
        img.src = url;
        await img.decode();
        const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
        const g = c.getContext('2d'); g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height).data, seen = new Set();
        for (let i = 0; i < d.length; i += 4) if (d[i + 3]) seen.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
        out[name] = { w: img.width, h: img.height, colours: seen.size };
      }
      return out;
    });
    assert.ok(Object.keys(sheets).length >= 8, 'only ' + Object.keys(sheets).length + ' sheets: ' + Object.keys(sheets).join(', '));
    const blank = Object.entries(sheets).filter(([, s]) => s.colours < 2).map(([k]) => k);
    assert.deepEqual(blank, [], 'blank sheets');
  });

  t('every wardrobe choice draws a birder, in every direction and step', async () => {
    const bad = await page.evaluate(() => {
      const out = [];
      const options = {
        skin: SKIN_COLORS, hair: HAIR_COLORS, style: HAIR_STYLES, eyes: EYE_COLORS, top: TOP_STYLES, shirt: SHIRT_COLORS,
        bottom: BOTTOM_STYLES, pants: PANTS_COLORS, shoes: SHOE_COLORS, hat: HAT_STYLES, hatc: SHIRT_COLORS,
        eyewear: EYEWEAR, acc: ACCESSORIES, face: FACE_EXTRAS, eyeshape: EYE_SHAPES,
      };
      for (const [k, list] of Object.entries(options)) {
        for (let i = 0; i < list.length; i++) {
          const look = cleanLook(Object.assign({ v: 2, hat: k === 'hatc' ? 1 : 0 }, { [k]: i }));
          for (const d of [0, 1, 2, 3]) for (const f of [0, 1, 2]) {
            try {
              const s = SPR.player(look, d, f, false);
              if (!s || !s.img || !(s.img.width > 0)) out.push(k + '=' + i + ' dir ' + d + ' step ' + f + ': no picture');
            } catch (e) { out.push(k + '=' + i + ': ' + e.message); }
          }
        }
      }
      return out;
    });
    assert.deepEqual(bad, []);
  });

  t('nothing went wrong on the page', async () => {
    await sleep(200);
    assert.deepEqual(errors, []);
  });
});
