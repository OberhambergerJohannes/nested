// The LAN server (server.py): it serves the game to the local network, keeps everything else private, and
// relays co-op messages between a host and up to five guests. Then two browsers play together through it.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../helpers/sim.mjs';
import { startLan, python, skipUnless, connect, next } from '../helpers/servers.mjs';
import { skipWithoutBrowser, launchBrowser, openGame, until, sleep, withShot, click } from '../helpers/browser.mjs';

describe('the LAN server (server.py)', { skip: skipUnless(python(), 'python3 not found') }, () => {
  let lan;
  before(async () => { lan = await startLan(); });
  after(async () => { if (lan) await lan.stop(); });
  const get = (p, opts) => fetch(lan.url + p, opts);

  test('serves the game and its files, each with the right type', async () => {
    for (const [p, type, contains] of [['/', 'text/html', '<canvas id="game"'], ['/index.html', 'text/html', 'js/main.js'],
      ['/js/main.js', 'text/javascript', 'new Game()'], ['/dist/nested.html', 'text/html', 'NESTED'], ['/assets/birds.png', 'image/png', null]]) {
      const r = await get(p);
      assert.equal(r.status, 200, p);
      assert.ok(r.headers.get('content-type').startsWith(type), p + ': ' + r.headers.get('content-type'));
      if (contains) assert.ok((await r.text()).includes(contains), p + ' lacks ' + contains);
      else await r.arrayBuffer();
    }
  });

  test('never serves secrets, developer tools, its own code or anything outside the game folder', async () => {
    for (const p of ['/tools/artsheets.html', '/tools/devtest.py', '/server.py', '/build.py', '/.gitignore', '/.git/config', '/.git/HEAD',
      '/cloud/.dev.vars', '/cloud/.wrangler/state/x.json', '/.devtmp/test-output/x.png', '/../../etc/passwd', '/%2e%2e/%2e%2e/etc/passwd',
      '/js/../../../etc/hosts', '/js/%2e%2e%2f%2e%2e%2fetc/hosts', '/nothing-here.html', '/tests/helpers/sim.mjs', '/tests/fixtures/x.json.gz']) {
      const r = await get(p);
      await r.arrayBuffer();
      assert.ok(r.status === 404, p + ' was served (' + r.status + ')');
    }
    // a file the server would serve anywhere else (.json), inside a hidden folder
    const dir = path.join(ROOT, '.devtmp', 'lan-test');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'secret.json'), '{"secret": true}');
    try {
      const r = await get('/.devtmp/lan-test/secret.json');
      await r.arrayBuffer();
      assert.equal(r.status, 404, 'a file in a hidden folder was served');
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });

  test('answers nothing but GET', async () => {
    for (const method of ['POST', 'PUT', 'DELETE']) {
      const r = await get('/index.html', { method, body: method === 'DELETE' ? undefined : 'x' });
      await r.arrayBuffer();
      assert.equal(r.status, 405, method);
    }
  });

  test('co-op: a host opens a room, guests join, messages go both ways, everyone hears who leaves', async () => {
    const W = lan.ws;
    const h = await connect(W + '?role=host&room=FINK&name=Ann&valley=Fernvale');
    assert.equal(await next(h, '@ok|FINK'), '@ok|FINK');
    assert.ok(await next(await connect(W + '?role=host&room=fink'), '@taken'), 'a room code is used once');
    assert.ok(await next(await connect(W + '?role=host&room=AB1'), '@bad'), 'codes are four letters');
    assert.ok(await next(await connect(W + '?role=guest&room=ZZZZ'), '@noroom'));
    const rooms = await (await get('/rooms')).json();
    assert.deepEqual(rooms, [{ code: 'FINK', host: 'Ann', valley: 'Fernvale', players: 0 }]);

    const g = await connect(W + '?role=guest&room=FINK');
    assert.ok(await next(h, '@join|1'), 'the host hears of the guest');
    g.send('{"t":"hello"}');
    assert.ok(await next(h, '1|{"t":"hello"}'), 'guest -> host, marked with the guest');
    h.send('1|{"t":"welcome"}');
    assert.ok(await next(g, '{"t":"welcome"}'), 'host -> that guest');
    const g2 = await connect(W + '?role=guest&room=FINK');
    assert.ok(await next(h, '@join|2'));
    h.send('*|{"t":"ev"}');
    assert.ok(await next(g, '{"t":"ev"}') && await next(g2, '{"t":"ev"}'), 'host -> everyone');
    const big = 'x'.repeat(300 * 1024);
    h.send('2|' + big);
    assert.ok(await next(g2, (m) => m.length === big.length, 6000), 'a big message (a valley snapshot) arrives whole');
    assert.equal((await (await get('/rooms')).json())[0].players, 2);

    g.close();
    assert.ok(await next(h, '@leave|1'), 'the host hears the guest left');
    h.close();
    assert.ok(await next(g2, '@hostleft'), 'guests hear the host left');
    await sleep(200);
    assert.deepEqual(await (await get('/rooms')).json(), []);
    assert.ok(await next(await connect(W + '?role=host&room=FINK'), '@ok|FINK'), 'the code is free again');
  });

  test('a room holds five guests', async () => {
    const W = lan.ws;
    const h = await connect(W + '?role=host&room=FULL');
    await next(h, '@ok|FULL');
    const guests = [];
    for (let i = 1; i <= 5; i++) { guests.push(await connect(W + '?role=guest&room=FULL')); assert.ok(await next(h, '@join|' + i)); }
    const sixth = await connect(W + '?role=guest&room=FULL');
    assert.ok(await next(sixth, '@full'), 'a sixth guest is turned away');
    h.close();
    for (const g of guests) assert.ok(await next(g, '@hostleft'));
  });

  describe('two browsers playing together', { skip: skipWithoutBrowser() }, () => {
    let b1, b2, h, g, errors;
    before(async () => {
      [b1, b2] = await Promise.all([launchBrowser(), launchBrowser()]); // two computers
      const [x, y] = await Promise.all([openGame(b1, lan.url + '/'), openGame(b2, lan.url + '/')]);
      h = x.page; g = y.page;
      errors = { get list() { return [...x.errors.map((e) => 'host: ' + e), ...y.errors.map((e) => 'guest: ' + e)]; } };
    });
    after(async () => { await Promise.all([b1 && b1.close(), b2 && b2.close()]); });
    const t = (name, fn) => test(name, withShot(() => g, 'lan ' + name, fn));

    t('both find the server; the host opens a valley and the guest joins it', async () => {
      assert.ok(await until(h, () => G.server === true) && await until(g, () => G.server === true), 'co-op not offered');
      await h.evaluate(() => { Profile.set({ name: 'Ann', look: { hair: 1 } }); G.startHosting('host', 1, 'Lanvalley'); });
      const code = await until(h, () => G.roomCode, null, 15000, 'a room code');
      assert.match(code, /^[A-Z]{4}$/);
      // the guest joins through the menus: Join Co-op, the room in the list, a name, and off
      await g.evaluate(() => Profile.set({ name: 'Mia', look: { hair: 3 } }));
      const token = await g.evaluate(() => Profile.token());
      await click(g, 't:join');
      await click(g, 'jn:' + code);
      await click(g, 'cr:go');
      await until(g, () => G.mode === 'play' && G.state && G.state.players.size === 2 && !G.loading, null, 25000, 'the guest to join');
      await until(h, () => G.state.players.size === 2, null, 10000, 'the host to see the guest');
      const recs = await h.evaluate(() => [...G.link.world.players.values()].map((p) => [p.name, p.token]));
      assert.ok(recs.some(([n, tk]) => n === 'Mia' && tk === token), 'the guest keeps the token of their own browser: ' + JSON.stringify(recs));
    });

    t('the guest walks and the host sees it; chat goes across', async () => {
      await g.evaluate(() => G.closeAll());
      await g.bringToFront();
      const pos = () => h.evaluate(() => { const p = [...G.state.players.values()].find((q) => q.name === 'Mia'); return [Math.round(p.x), Math.round(p.y)]; });
      const before = await pos();
      await g.keyboard.down('KeyD'); await sleep(900); await g.keyboard.up('KeyD');
      await until(h, (b) => { const p = [...G.state.players.values()].find((q) => q.name === 'Mia'); return Math.round(p.x) !== b[0] || Math.round(p.y) !== b[1]; }, before, 5000, 'the guest\'s steps at the host');
      await g.evaluate(() => G.send({ t: 'act', a: 'chat', text: 'hello across the valley' }));
      await until(h, () => G.chatLog.some((c) => c.text === 'hello across the valley'), null, 5000, 'the chat message');
    });

    t('the guest\'s sightings of males and females count for the whole valley', async () => {
      await h.evaluate(() => { const w = G.link.world; w.visitors.push({ sp: 'blackbird', role: 'res' }); w.journal.blackbird.h = 1; w.flush(); });
      await g.evaluate(() => { G.send({ t: 'act', a: 'obs', sp: 'blackbird', sx: 'f' }); G.send({ t: 'act', a: 'sexobs', sp: 'sparrow', sx: 'm' }); G.send({ t: 'act', a: 'sexobs', sp: 'chaffinch', sx: 'm' }); });
      const host = await until(h, () => { const s = G.link.world.stats.sexes; return s && s.blackbird === 2 && s.sparrow === 1 ? s : null; }, null, 8000, 'the host to record the sightings');
      assert.ok(!host.chaffinch, 'the Chaffinch has its own journal page: its sex is only recorded when it is watched');
      await until(g, () => { const s = G.state.stats.sexes; return s && s.blackbird === 2 && s.sparrow === 1; }, null, 8000, 'the record to come back to the guest');
    });

    t('when the host leaves, the guest is taken back to the title screen', async () => {
      await h.evaluate(() => G.quitToTitle());
      await until(g, () => G.mode === 'title', null, 8000, 'the guest at the title screen');
      await sleep(300);
      assert.deepEqual(errors.list, []);
    });
  });
});
