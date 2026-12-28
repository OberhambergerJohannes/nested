// The birds in the running game: every look of every bird can be drawn, males and females look different
// exactly where the real birds do, the right parent does the right job at the nest, only the sex that sings
// sings, and watching a bird tells the host whether it was a male or a female.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { skipWithoutBrowser, launchBrowser, openGame, fileUrl, startSolo, withShot, sleep } from '../helpers/browser.mjs';

describe('birds in the game', { skip: skipWithoutBrowser() }, () => {
  let browser, page, errors, nests;
  const t = (name, fn) => test(name, withShot(() => page, 'birds ' + name, fn));
  before(async () => {
    browser = await launchBrowser();
    ({ page, errors } = await openGame(browser, fileUrl('index.html')));
    await startSolo(page, { valley: 'Featherbrook' });
  });
  after(async () => { if (browser) await browser.close(); });

  t('every look of every bird can be drawn; males and females differ exactly where they should', async () => {
    const art = await page.evaluate(() => {
      const ids = SPECIES.concat(AMBIENT, RARE).map((s) => s.id), wrong = [], empty = [];
      let built = 0;
      for (const id of ids) {
        for (const v of new Set(['', sexVariant(id, 'm'), sexVariant(id, 'f'), sexVariant(id, 'm', SUMMER), sexVariant(id, 'j')])) {
          const b = SPR.bird(id, v);
          built++;
          for (const f of ['perch', 'fly1', 'fly2', 'peck']) if (!b.px[f] || !b.px[f].p.some((c) => c !== 0)) empty.push(id + '/' + v + '/' + f);
        }
        const A = SPR.bird(id, sexVariant(id, 'm')).px, B = SPR.bird(id, sexVariant(id, 'f')).px;
        const same = ['perch', 'fly1', 'fly2', 'peck'].every((f) => A[f].p.every((c, i) => c === B[f].p[i]));
        if (canSex(id) === same) wrong.push(id);
      }
      return { built, birds: ids.length, wrong, empty, eclipse: sexVariant('mallard', 'm', SUMMER), spring: sexVariant('mallard', 'm', SPRING), swanKid: sexVariant('swan', 'j'), bbKid: sexVariant('blackbird', 'j') };
    });
    assert.ok(art.built > art.birds, 'only ' + art.built + ' looks');
    assert.deepEqual(art.empty, [], 'empty sprites');
    assert.deepEqual(art.wrong, [], 'males and females look alike where they should differ, or the other way round');
    assert.deepEqual([art.spring, art.eclipse], ['m', 'e'], 'the mallard drake: curled tail in spring, eclipse plumage in summer');
    assert.deepEqual([art.swanKid, art.bbKid], ['j', 'f'], 'young birds: their own look, or like the female');
  });

  t('at the nest, each parent does what the real birds do', async () => {
    nests = await page.evaluate(async () => {
      const w = G.link.world, me = G.me;
      const tx0 = Math.floor(me.x / TS), ty0 = Math.floor(me.y / TS);
      let k = 0;
      const mk = (kind, st, extra) => {
        const n = Object.assign({ type: 'nest', kind, x: tx0 - 12 + (k % 12) * 2, y: ty0 + 8 + Math.floor(k / 12) * 3, host: 0, slot: 0, st, t: 1, eggs: 4, ch: 4, cl: 0, arr: 0, by: 'T', d: 0 }, extra || {});
        k++;
        return w.addObj(n).id;
      };
      const ids = {
        blackbird_eggs: mk('blackbird', 'eggs'), robin_chicks: mk('robin', 'chicks', { t: 5 }), wren_cock: mk('wren', 'cock'),
        wren_lining: mk('wren', 'lining'), mallard_eggs: mk('mallard', 'eggs'), mallard_chicks: mk('mallard', 'chicks'),
        kestrel_young: mk('kestrel', 'chicks', { t: 0 }), kestrel_old: mk('kestrel', 'chicks', { t: 20 }), penduline_eggs: mk('penduline', 'eggs'),
        lapwing_chicks: mk('lapwing', 'chicks'), corncrake_chicks: mk('corncrake', 'chicks'), wren_chicks: mk('wren', 'chicks', { t: 3 }),
        blackbird_fledged: mk('blackbird', 'fledged'), mallard_fledged: mk('mallard', 'fledged'), woodpecker_eggs: mk('woodpecker', 'eggs'),
        swallow_pair: mk('swallow', 'pair'),
      };
      w.flush();
      // wait until the birds have come to every nest (a slow computer takes longer)
      for (let i = 0; i < 100 && !Object.values(ids).every((id) => G.birds.agents.some((a) => a.nest === id)); i++) await new Promise((r) => setTimeout(r, 100));
      await new Promise((r) => setTimeout(r, 300));
      const jobs = {};
      for (const key in ids) jobs[key] = G.birds.agents.filter((a) => a.nest === ids[key]).map((a) => a.job + ':' + a.sex).sort().join(' ');
      return { ids, jobs };
    });
    const want = {
      blackbird_eggs: 'guard:m sit:f', robin_chicks: 'feed:f feed:m', wren_cock: 'sing:m', wren_lining: 'court:f court:m',
      mallard_eggs: 'sit:f', mallard_chicks: 'duckling:j duckling:j duckling:j duckling:j mother:f',
      kestrel_young: 'brood:f feed:m', kestrel_old: 'feed:f feed:m', lapwing_chicks: 'guard:f guard:m', corncrake_chicks: 'guard:f',
      wren_chicks: 'feed:f guard:m', blackbird_fledged: 'family:f family:j family:j family:j family:m', mallard_fledged: 'family:f family:j family:j family:j',
      swallow_pair: 'court:f court:m',
    };
    const got = Object.fromEntries(Object.keys(want).map((k) => [k, nests.jobs[k]]));
    assert.deepEqual(got, want);
    assert.match(nests.jobs.penduline_eggs, /^sit:[mf]$/, 'a Penduline Tit nest has one parent');
    assert.match(nests.jobs.woodpecker_eggs, /^guard:([mf]) sit:(?!\1)[mf]$/, 'woodpeckers: one sits, its mate keeps watch');
  });

  t('when it is his turn, the male woodpecker flies in and takes over the eggs', async () => {
    const shift = await page.evaluate(async (id) => {
      const orig = window.sitterSex;
      const before = G.birds.agents.find((a) => a.nest === id && a.job === 'sit').sex;
      const other = before === 'm' ? 'f' : 'm';
      window.sitterSex = () => other;
      let after;
      for (let i = 0; i < 100; i++) { await new Promise((r) => setTimeout(r, 100)); after = G.birds.agents.find((a) => a.nest === id && a.job === 'sit'); if (after && after.sex === other) break; }
      const guard = G.birds.agents.find((a) => a.nest === id && a.job === 'guard');
      window.sitterSex = orig;
      return { before, after: after && after.sex, state: after && after.state, guard: guard && guard.sex };
    }, nests.ids.woodpecker_eggs);
    assert.notEqual(shift.after, shift.before, 'no change of shift: ' + JSON.stringify(shift));
    assert.equal(shift.state, 'sit');
    assert.equal(shift.guard, shift.before, 'the one relieved keeps watch');
  });

  t('only the sex that sings sings', async () => {
    const songs = await page.evaluate(() => {
      const got = [];
      const orig = Audio2.song;
      Audio2.song = (k) => got.push(k);
      try {
        for (const [sp, sex] of [['blackbird', 'm'], ['blackbird', 'f'], ['mallard', 'm'], ['mallard', 'f'], ['cuckoo', 'm'], ['cuckoo', 'f'], ['tawny', 'f'], ['robin', 'f']]) {
          const a = new BirdAgent(sp, 'res', sex);
          a.x = G.me.x + 10; a.y = G.me.y; a.state = 'idle'; a.songT = 0;
          G.birds._sing(a, 1, 1);
          got.push('|');
        }
      } finally { Audio2.song = orig; }
      return got.join(' ');
    });
    assert.equal(songs, 'blackbird | | | mallard | cuckoo | cuckooF | tawnyF | robin |');
  });

  t('watching a bird tells the host its sex, and the journal shows the pair', async () => {
    const obs = await page.evaluate(async () => {
      const w = G.link.world;
      const sent = [];
      const send = G.send.bind(G);
      G.send = (m) => { sent.push(m); send(m); };
      try {
        w.visitors.push({ sp: 'blackbird', role: 'res' });
        w.journal.blackbird.h = Math.max(1, w.journal.blackbird.h);
        w.flush();
        const a = new BirdAgent('blackbird', 'res', 'f');
        a.x = G.me.x + 20; a.y = G.me.y; a.z = 0; a.state = 'idle'; a.zone = 'garden'; a.perch = { kind: 'ground', x: a.x, y: a.y, z: 0, sortY: a.y };
        G.birds.agents.push(a);
        G.startObserve(a); G.observe.t = 1e9; G.updateObserve(16);
        for (let i = 0; i < 50 && !(((G.state.stats.sexes || {}).blackbird || 0) & 2); i++) await new Promise((r) => setTimeout(r, 100));
      } finally { G.send = send; }
      return {
        msg: sent.find((m) => m.a === 'obs'),
        toast: G.toasts.some((t) => t.text.startsWith('Eurasian Blackbird (female)')),
        host: (w.stats.sexes || {}).blackbird, client: (G.state.stats.sexes || {}).blackbird,
      };
    });
    assert.deepEqual({ sp: obs.msg && obs.msg.sp, sx: obs.msg && obs.msg.sx }, { sp: 'blackbird', sx: 'f' }, 'the client did not report the sex');
    assert.ok(obs.toast, 'no toast naming the female');
    assert.equal(obs.host & 2, 2, 'the host did not record the female');
    assert.equal(obs.client & 2, 2, 'the player\'s journal did not get it');
  });

  t('the nest cam shows every one of those nests', async () => {
    const bad = await page.evaluate(async (ids) => {
      const out = [];
      for (const [k, id] of Object.entries(ids)) {
        G.frameErr = false;
        G.openModal(new NestScreen(id));
        await new Promise((r) => setTimeout(r, 150));
        G.closeAll();
        if (G.frameErr) out.push(k);
      }
      return out;
    }, nests.ids);
    assert.deepEqual(bad, []);
  });

  t('the nest cam can show every species\' nest, with eggs and with chicks', async () => {
    const bad = await page.evaluate(async () => {
      const w = G.link.world, me = G.me, out = [];
      const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const tx = Math.floor(me.x / TS), ty = Math.floor(me.y / TS) + 6;
      for (const sp of SPECIES) {
        for (const st of ['eggs', 'chicks']) {
          const n = w.addObj({ type: 'nest', kind: sp.id, x: tx, y: ty, host: 0, slot: 0, st, t: 1, eggs: 4, ch: 3, cl: 0, arr: 0, by: 'T', d: 0 });
          w.flush();
          G.frameErr = false;
          G.openModal(new NestScreen(n.id));
          await frame();
          G.closeAll();
          w.removeObj(n); w.flush();
          if (G.frameErr) out.push(sp.id + ' ' + st);
        }
      }
      return out;
    });
    assert.deepEqual(bad, []);
  });

  t('the journal\'s pair page has room for every bird\'s description', async () => {
    // after the portraits and the male and female descriptions, at least one line of "Family life" must fit
    const cramped = await page.evaluate(async () => {
      const w = G.link.world;
      for (const sp of SPECIES) { w.journal[sp.id].h = 3; w.ev('jr', sp.id, w.journal[sp.id]); }
      w.flush();
      const js = new JournalScreen(0, SPECIES[0].id);
      G.closeAll(); G.openModal(js);
      const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const drawPair = JournalScreen.prototype.drawPair, wrap = G.ui.wrap, out = [];
      let lifeY, bottom;
      JournalScreen.prototype.drawPair = function (ui, sp, x, y, pw, b) { bottom = b; return drawPair.apply(this, arguments); };
      G.ui.wrap = function (text, x, y) { if (String(text).startsWith('Family life: ')) lifeY = y; return wrap.apply(this, arguments); };
      try {
        for (const sp of SPECIES) {
          js.sel = sp.id; js.sub = 3; lifeY = null;
          await frame();
          if (lifeY == null || bottom - lifeY < 9) out.push(sp.id);
        }
      } finally { JournalScreen.prototype.drawPair = drawPair; G.ui.wrap = wrap; G.closeAll(); }
      return out;
    });
    assert.deepEqual(cramped, [], 'the pair page overflows');
  });

  t('Fieldfares and Redwings come for the autumn and the winter, and leave in spring', async () => {
    const thrushes = await page.evaluate(async () => {
      const w = G.link.world, out = {};
      for (const season of [AUTUMN, WINTER, SPRING, SUMMER]) {
        // the last night of the season before
        w.time.season = (season + 3) % 4; w.time.day = DAYS_PER_SEASON;
        w.newDay(); w.startDay(); w.flush();
        await new Promise((r) => setTimeout(r, 300));
        out[SEASON_NAMES[season]] = G.birds.agents.filter((a) => a.sp === 'fieldfare' || a.sp === 'redwing').length;
      }
      return out;
    });
    assert.ok(thrushes.Autumn > 0 && thrushes.Winter > 0, JSON.stringify(thrushes));
    assert.equal(thrushes.Spring, 0);
    assert.equal(thrushes.Summer, 0);
  });

  t('nothing went wrong on the page', async () => {
    await sleep(300);
    assert.deepEqual(errors, []);
  });
});
