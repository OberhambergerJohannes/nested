// Every screen and window of the game is drawn for a few frames — every journal page of every bird, every
// help page, every nest stage, every villager's dialogue, a festival day — and nothing may go wrong.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { skipWithoutBrowser, launchBrowser, openGame, fileUrl, startSolo, withShot, sleep } from '../helpers/browser.mjs';

describe('every screen of the game', { skip: skipWithoutBrowser() }, () => {
  let browser, page, errors;
  const t = (name, fn) => test(name, withShot(() => page, 'screens ' + name, fn));

  before(async () => {
    browser = await launchBrowser();
    ({ page, errors } = await openGame(browser, fileUrl('index.html')));
    await startSolo(page);
    // in the page: open a screen, let it draw some frames, report it if a frame went wrong
    await page.evaluate(() => {
      window.__frames = (n) => new Promise((res) => { let k = 0; const f = () => (++k >= n ? res() : requestAnimationFrame(f)); requestAnimationFrame(f); });
      // stand somewhere: the browser's player and the host's record of it (the host checks reach on its own copy)
      window.__goto = (x, y) => { G.me.x = x; G.me.y = y; const p = G.link.world.players.get(G.link.pid); p.x = x; p.y = y; };
      window.__show = async (label, make, n = 5) => {
        G.frameErr = false;
        G.closeAll();
        const m = make();
        if (m) G.openModal(m);
        await __frames(n);
        const bad = G.frameErr ? label : null;
        G.closeAll();
        return bad;
      };
    });
  });
  after(async () => { if (browser) await browser.close(); });

  t('menus: slots, new valley, wardrobe, a question, every help page, settings, pause', async () => {
    const bad = await page.evaluate(async () => {
      const out = [];
      const s = async (l, f) => { const r = await __show(l, f); if (r) out.push(r); };
      await s('slots (solo)', () => new SlotScreen('solo'));
      await s('slots (co-op)', () => new SlotScreen('host'));
      await s('new valley', () => new CreateScreen({ newWorld: true, slot: 2, mode: 'solo' }));
      await s('your birder (joining)', () => new CreateScreen({ join: 'ABCD' }));
      await s('wardrobe', () => new LookScreen());
      // (joining a friend's valley needs the co-op server: tested in tests/servers/lan.test.mjs)
      await s('a question', () => new ConfirmScreen('Are you sure?', () => {}, 'Yes', 'No', true));
      for (let i = 0; i < HELP_PAGES.length; i++) await s('help page ' + i, () => { const h = new HelpScreen(); h.page = i; return h; });
      await s('settings', () => new SettingsScreen());
      await s('pause', () => new PauseScreen());
      await s('a cloud save conflict', () => new CloudConflictScreen(1, 'Testvalley'));
      return out;
    });
    assert.deepEqual(bad, []);
  });

  t('the journal: every tab, and every bird\'s pages, unknown and well known', async () => {
    const bad = await page.evaluate(async () => {
      const out = [];
      const S = G.state;
      for (let tab = 0; tab < 7; tab++) { const r = await __show('journal tab ' + tab, () => new JournalScreen(tab)); if (r) out.push(r); }
      const birds = async (stage, subs) => {
        const js = new JournalScreen(0, SPECIES[0].id);
        G.frameErr = false; G.closeAll(); G.openModal(js);
        for (const sp of SPECIES) {
          for (const sub of subs) {
            js.sel = sp.id; js.sub = sub;
            await __frames(1); // the game draws its frame before this resolves
            if (G.frameErr) { out.push(stage + ' ' + sp.id + ' page ' + sub); G.frameErr = false; }
          }
        }
        G.closeAll();
      };
      await birds('unknown', [-1, 0]);
      for (const sp of SPECIES) Object.assign(S.journal[sp.id], { h: 3, n: 2, seen: true, first: 'Spring 2, Year 1' });
      S.stats.sexes = Object.fromEntries(SPECIES.map((sp) => [sp.id, 3]));
      await birds('nested', [-1, 0, 1, 2, 3]);
      return out;
    });
    assert.deepEqual(bad, []);
  });

  t('bag, shop, workbench, notice board, letters, map, clue, level up, landmarks, sleep and the day summary', async () => {
    const bad = await page.evaluate(async () => {
      const out = [];
      const s = async (l, f, n) => { const r = await __show(l, f, n); if (r) out.push(r); };
      await s('bag', () => new BagScreen());
      const shop = new ShopScreen();
      for (let tab = 0; tab < 3; tab++) await s('shop tab ' + tab, () => { shop.tab = tab; return shop; });
      await s('workbench', () => new CraftScreen());
      await s('notice board', () => new BoardScreen());
      await s('letters', () => new MailScreen());
      await s('a letter', () => { const m = new MailScreen(); m.sel = G.state.mail[0].id; return m; });
      await s('map', () => new MapScreen(), 12);
      await s('a clue', () => new ClueScreen('robin', 0, 'obs'));
      await s('rank up', () => new LevelUpScreen(3, [{ k: 'seed_wildflower', n: 2 }]));
      for (const k of Object.keys(LANDMARKS)) await s('landmark ' + k, () => new LoreScreen(k, true));
      await s('going to bed', () => new SleepScreen());
      // a real night: the host ends the day and the morning summary opens
      G.frameErr = false;
      G.closeAll();
      G.link.world.newDay(); G.link.world.flush();
      await __frames(10);
      if (!(G.modal instanceof DayScreen)) out.push('no day summary after a night');
      if (G.frameErr) out.push('day summary');
      G.closeAll();
      return out;
    });
    assert.deepEqual(bad, []);
  });

  t('nest sites, and the nest cam at every stage of a nest', async () => {
    const bad = await page.evaluate(async () => {
      const out = [];
      const s = async (l, f, n) => { const r = await __show(l, f, n); if (r) out.push(r); };
      const w = G.link.world, me = G.me;
      const host = [...w.objs.values()].find((o) => o.type === 'shrub');
      await s('nest site in a shrub', () => new SiteScreen({ id: host.id }));
      await s('nest site on the ground', () => new SiteScreen({ tile: [Math.floor(me.x / TS), Math.floor(me.y / TS) + 3] }));
      const tx = Math.floor(me.x / TS), ty = Math.floor(me.y / TS);
      const stages = Object.keys(NEST_STAGE_LABEL);
      let k = 0;
      for (const sp of ['blackbird', 'wren', 'mallard', 'kestrel', 'swallow', 'penduline', 'cuckoo', 'barnowl']) {
        for (const st of stages.filter((x) => sp === 'wren' || (x !== 'cock' && x !== 'lining'))) { // only wrens build cock nests
          const n = w.addObj({ type: 'nest', kind: sp, x: tx - 10 + (k % 10) * 2, y: ty + 6 + Math.floor(k / 10) * 2, host: 0, slot: 0, st, t: 2, eggs: 4, ch: 3, cl: 0, arr: 0, by: 'T', d: 0 });
          k++;
          w.flush();
          await s(sp + ' nest: ' + st, () => new NestScreen(n.id), 8);
        }
      }
      return out;
    });
    assert.deepEqual(bad, []);
  });

  t('talking to every villager', async () => {
    const { bad, talked } = await page.evaluate(async () => {
      const out = [];
      let talked = 0;
      const w = G.link.world;
      for (const id of Object.keys(NPCS)) {
        const n = npcPos(id, w.clockMin());
        if (n.away) continue;
        G.closeAll(); G.frameErr = false;
        __goto(n.x * TS, n.y * TS + 18);
        G.send({ t: 'act', a: 'talk', npc: id });
        await __frames(6);
        if (!(G.modal instanceof DialogueScreen)) { out.push(id + ': no dialogue'); continue; }
        talked++;
        // go through the first option offered, if any
        const opt = (G.modal.d.opts || []).find((o) => o.id !== 'bye' && o.id !== 'shop');
        if (opt) { G.send({ t: 'act', a: 'opt', npc: id, o: opt.id }); await __frames(6); }
        if (G.frameErr) out.push(id);
      }
      G.closeAll();
      return { bad: out, talked };
    });
    assert.deepEqual(bad, []);
    assert.ok(talked >= 3, 'only ' + talked + ' villagers were about to talk to');
  });

  t('a festival day on the village green', async () => {
    const r = await page.evaluate(async () => {
      const w = G.link.world;
      for (let i = 0; i < 30 && !festivalOn(w.time); i++) { w.newDay(); w.flush(); }
      G.closeAll();
      G.frameErr = false;
      const f = festivalOn(w.time);
      if (!f) return { fest: null };
      // wait for the festival to begin, then stand next to its host on the green
      for (let i = 0; i < 600 && !festActive(w.time, w.clockMin()); i++) w.tick(w.msPerMin);
      const spot = npcFestRoute(f.host).spot;
      __goto(spot[0] * TS, spot[1] * TS + 24);
      await __frames(40);
      return { fest: f.id, active: !!festActive(w.time, w.clockMin()), err: G.frameErr };
    });
    assert.ok(r.fest, 'no festival within a year');
    assert.ok(r.active, 'the ' + r.fest + ' festival never began');
    assert.equal(r.err, false);
  });

  t('nothing went wrong on the page', async () => {
    await sleep(300);
    assert.deepEqual(errors, []);
  });
});
