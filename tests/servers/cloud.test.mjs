// The online version (cloud/): the Cloudflare Worker, run locally with `wrangler dev` (no account, no
// internet), with the test sign-in DEV_LOGIN instead of Google. Its API (accounts, cloud saves), its sessions,
// the co-op relay, who may sign in, and then the whole game in browsers: signing in, saving to the account,
// a second device, and two accounts playing together.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { startCloud, hasWrangler, skipUnless, devLogin, connect, next, upgradeStatus } from '../helpers/servers.mjs';
import { skipWithoutBrowser, launchBrowser, until, sleep, watch, withShot } from '../helpers/browser.mjs';

const gz = (o) => gzipSync(Buffer.from(JSON.stringify(o)));
const unzip = async (r) => JSON.parse(gunzipSync(Buffer.from(await r.arrayBuffer())).toString());

describe('the online version (cloud/, run locally)', { skip: skipUnless(hasWrangler(), 'wrangler is not installed: npm install --prefix cloud') }, () => {
  let cloud, B;
  before(async () => { cloud = await startCloud(); B = cloud.url; });
  after(async () => { if (cloud) await cloud.stop(); });
  const H = (cookie, extra) => Object.assign({ cookie, origin: B }, extra || {});
  const me = async (cookie) => (await fetch(B + '/api/me', { headers: H(cookie) })).json();

  test('serves the online build of the game', async () => {
    const r = await fetch(B + '/');
    const html = await r.text();
    assert.equal(r.status, 200);
    assert.ok(html.includes('window.NESTED_CLOUD = true'), 'not the cloud build');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  });

  test('signed out: nothing but the page', async () => {
    assert.deepEqual(await (await fetch(B + '/api/me')).json(), { signedIn: false, configured: true });
    for (const p of ['/api/saves/1', '/rooms']) assert.equal((await fetch(B + p)).status, 401, p);
    const r = await fetch(B + '/auth/login', { redirect: 'manual' });
    assert.equal(r.status, 503, 'without Google keys the sign-in page explains the setup');
    await r.text();
  });

  test('signing in sets a safe session cookie', async () => {
    const a = await devLogin(B, 'alice@example.com', 'Alice');
    assert.equal(a.status, 302);
    assert.equal(a.location, B + '/');
    assert.match(a.raw, /HttpOnly/);
    assert.match(a.raw, /SameSite=Lax/);
    assert.match(a.raw, /; Path=\/;/);
    const j = await me(a.cookie);
    assert.equal(j.signedIn, true);
    assert.equal(j.email, 'alice@example.com');
    assert.ok(typeof j.token === 'string' && j.token.length >= 20, 'a player token for the account');
    assert.deepEqual(j.saves, []);
  });

  test('cloud saves: revisions guard against overwriting a newer save', async () => {
    const { cookie } = await devLogin(B, 'saver@example.com');
    const put = (rev, body, extra) => fetch(B + '/api/saves/1', { method: 'PUT', headers: H(cookie, Object.assign({ 'x-save-rev': String(rev) }, extra || {})), body });
    const save = { name: 'Testvalley', savedAt: 1, filler: 'y'.repeat(1000) };
    let r = await put(0, gz({ v: 1, save, diary: ['d1'] }));
    const rev1 = (await r.json()).rev;
    assert.equal(r.status, 200);
    r = await put(0, gz({ v: 1, save, diary: [] }));
    assert.equal(r.status, 409, 'a save made from an older revision is refused');
    assert.equal((await r.json()).rev, rev1);
    r = await put(rev1, gz({ v: 1, save: { ...save, savedAt: 2 }, diary: ['d2'] }));
    const rev2 = (await r.json()).rev;
    assert.ok(rev2 > rev1);
    r = await put('*', gz({ v: 1, save: { ...save, savedAt: 3 }, diary: ['d3'] }));
    const rev3 = (await r.json()).rev;
    assert.ok(rev3 > rev2, '"keep this game" overwrites whatever is there');
    r = await fetch(B + '/api/saves/1', { headers: H(cookie) });
    assert.equal(Number(r.headers.get('x-save-rev')), rev3);
    const back = await unzip(r);
    assert.deepEqual([back.save.savedAt, back.diary], [3, ['d3']]);
    assert.deepEqual((await me(cookie)).saves.map((s) => [s.slot, s.rev]), [[1, rev3]]);
    // refused: not gzip, from another site, too big, a slot that does not exist
    r = await put(rev3, Buffer.from('{"not":"gzip"}')); assert.equal(r.status, 400); await r.text();
    r = await put(rev3, gz({}), { origin: 'https://evil.example' }); assert.equal(r.status, 403); await r.text();
    r = await put(rev3, Buffer.alloc(1900001, 0x1f)); assert.equal(r.status, 413); await r.text();
    r = await fetch(B + '/api/saves/4', { headers: H(cookie) }); assert.equal(r.status, 404); await r.text();
    // deleting, and a device that still has the old revision cannot bring it back
    r = await fetch(B + '/api/saves/1', { method: 'DELETE', headers: H(cookie) }); assert.equal(r.status, 200); await r.text();
    r = await fetch(B + '/api/saves/1', { headers: H(cookie) }); assert.equal(r.status, 404); await r.text();
    r = await put(rev3, gz({ v: 1, save, diary: [] })); assert.equal(r.status, 409); await r.text();
  });

  test('every account sees only its own saves', async () => {
    const a = await devLogin(B, 'owner@example.com'), b = await devLogin(B, 'other@example.com');
    let r = await fetch(B + '/api/saves/2', { method: 'PUT', headers: H(a.cookie, { 'x-save-rev': '0' }), body: gz({ v: 1, save: { name: 'Mine' }, diary: [] }) });
    assert.equal(r.status, 200); await r.text();
    r = await fetch(B + '/api/saves/2', { headers: H(b.cookie) });
    assert.equal(r.status, 404); await r.text();
    const [ja, jb] = [await me(a.cookie), await me(b.cookie)];
    assert.deepEqual(jb.saves, []);
    assert.notEqual(ja.token, jb.token);
  });

  test('the birder profile is cleaned before it is stored', async () => {
    const { cookie } = await devLogin(B, 'profile@example.com');
    const r = await fetch(B + '/api/profile', { method: 'PUT', headers: H(cookie, { 'content-type': 'application/json' }), body: JSON.stringify({ name: 'Alice<script>', look: { hair: 3, skin: 1, bad: 'x', evil: -1 } }) });
    assert.equal(r.status, 200); await r.text();
    const { profile } = await me(cookie);
    assert.equal(profile.name, 'Alicescript');
    assert.equal(profile.look.hair, 3);
    assert.ok(!('bad' in profile.look) && !('evil' in profile.look));
  });

  test('sessions: forged or edited cookies are refused, old ones renewed, expired ones end', async () => {
    const a = await devLogin(B, 'session@example.com');
    const [body, sig] = a.cookie.split('=')[1].split('.');
    const flip = (s) => s.slice(0, -2) + (s.at(-2) === 'A' ? 'B' : 'A') + s.at(-1);
    assert.equal((await me('nested_session=' + body + '.' + flip(sig))).signedIn, false, 'forged signature');
    const edited = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url')), email: 'mallory@example.com' })).toString('base64url');
    assert.equal((await me('nested_session=' + edited + '.' + sig)).signedIn, false, 'edited contents');
    const sign = (data) => { const b = Buffer.from(JSON.stringify(data)).toString('base64url'); return 'nested_session=' + b + '.' + crypto.createHmac('sha256', cloud.settings.SESSION_SECRET).update(b).digest('base64url'); };
    const who = { sub: 'dev:session@example.com', email: 'session@example.com', name: 'session' };
    let r = await fetch(B + '/api/me', { headers: { cookie: a.cookie } });
    assert.equal(r.headers.getSetCookie().length, 0, 'a fresh session is not renewed'); await r.json();
    r = await fetch(B + '/api/me', { headers: { cookie: sign({ ...who, exp: Date.now() + 10 * 86400000 }) } });
    assert.equal((await r.json()).signedIn, true);
    const renewed = r.headers.getSetCookie()[0] || '';
    const exp = renewed && JSON.parse(Buffer.from(renewed.split('=')[1].split('.')[0], 'base64url')).exp;
    assert.equal(Math.round((exp - Date.now()) / 86400000), 30, 'a session in use is renewed to 30 days');
    assert.equal((await me(sign({ ...who, exp: Date.now() - 1000 }))).signedIn, false, 'expired');
  });

  test('signing out: only by POST from the game itself, and the cookie is cleared', async () => {
    const { cookie } = await devLogin(B, 'leaver@example.com');
    let r = await fetch(B + '/auth/logout', { headers: H(cookie) }); assert.equal(r.status, 405); await r.text();
    r = await fetch(B + '/auth/logout', { method: 'POST', headers: H(cookie, { origin: 'https://evil.example' }) }); assert.equal(r.status, 403); await r.text();
    r = await fetch(B + '/auth/logout', { method: 'POST', headers: H(cookie) });
    assert.equal(r.status, 204);
    assert.match(r.headers.get('set-cookie'), /nested_session=;.*Max-Age=0/);
  });

  test('co-op relay: only signed-in players of this site, rooms, messages both ways, five guests', async () => {
    const host = await devLogin(B, 'host@example.com'), guest = await devLogin(B, 'guest@example.com');
    const guestToken = (await me(guest.cookie)).token;
    const W = cloud.ws;
    assert.equal(await upgradeStatus(W + '?role=host&room=CLOU', { origin: B }), 401, 'not signed in');
    assert.equal(await upgradeStatus(W + '?role=host&room=CLOU', { origin: 'https://evil.example', cookie: host.cookie }), 403, 'another site');
    const open = (q, who) => connect(W + '?' + q, { origin: B, cookie: who.cookie });
    const h = await open('role=host&room=CLOU&name=Ann&valley=Cloudvale', host);
    assert.ok(await next(h, '@ok|CLOU'));
    assert.ok(await next(await open('role=host&room=CLOU', guest), '@taken'));
    assert.ok(await next(await open('role=host&room=AB1', guest), '@bad'));
    assert.ok(await next(await open('role=guest&room=ZZZZ', guest), '@noroom'));
    const g = await open('role=guest&room=CLOU', guest);
    assert.equal(await next(h, (m) => m.startsWith('@join|')), '@join|1|' + guestToken, 'the host learns the guest\'s verified account token');
    g.send('{"t":"hello","token":"forged"}');
    assert.ok(await next(h, '1|{"t":"hello","token":"forged"}'));
    h.send('1|{"t":"welcome"}');
    assert.ok(await next(g, '{"t":"welcome"}'));
    h.send('*|{"t":"ev"}');
    assert.ok(await next(g, '{"t":"ev"}'));
    const rooms = await (await fetch(B + '/rooms', { headers: H(guest.cookie) })).json();
    assert.deepEqual(rooms.find((r) => r.code === 'CLOU'), { code: 'CLOU', host: 'Ann', valley: 'Cloudvale', players: 1 });
    g.send('@ping');
    assert.ok(await next(g, '@pong'), 'keep-alive answered');
    assert.ok(!h.msgs.some((m) => m.includes('@ping')), 'keep-alives stay with the relay');
    const big = 'x'.repeat(2 * 1024 * 1024);
    h.send('1|' + big);
    assert.ok(await next(g, (m) => m.length === big.length, 8000), 'a 2 MB snapshot arrives whole');
    const more = [];
    for (let i = 0; i < 4; i++) more.push(await open('role=guest&room=CLOU', guest));
    await sleep(300);
    assert.ok(await next(await open('role=guest&room=CLOU', guest), '@full'), 'a sixth guest is turned away');
    g.close();
    assert.ok(await next(h, '@leave|1'));
    h.close();
    assert.ok(await next(more[0], '@hostleft'));
    await sleep(300);
    assert.ok(!(await (await fetch(B + '/rooms', { headers: H(guest.cookie) })).json()).some((r) => r.code === 'CLOU'), 'the room is gone');
    const again = await open('role=host&room=CLOU', host);
    assert.ok(await next(again, '@ok|CLOU'), 'the code is free again');
    again.close();
  });

  describe('who may sign in (ALLOWED_EMAILS)', () => {
    let strict;
    before(async () => { strict = await startCloud({ vars: { ALLOWED_EMAILS: 'friend@example.com, @club.example' } }); });
    after(async () => { if (strict) await strict.stop(); });
    test('listed addresses and domains get in; everyone else is turned away', async () => {
      assert.equal((await devLogin(strict.url, 'friend@example.com')).status, 302);
      assert.equal((await devLogin(strict.url, 'anyone@club.example')).status, 302);
      const no = await devLogin(strict.url, 'stranger@example.com');
      assert.equal(no.status, 403);
      assert.equal(no.cookie, undefined);
      assert.equal((await devLogin(strict.url, 'friend@example.com.evil.example')).status, 403, 'a lookalike address');
    });
  });

  describe('in the browser', { skip: skipWithoutBrowser() }, () => {
    let browser, browser2, a, b, errors;
    // Chrome logs every refused request; the 409 is the conflict the "other device" test provokes on purpose
    const IGNORE = [/favicon/i, /Could not load the account/i, /downloadable font/i, /status of 409 \(Conflict\) \(http[^)]*\/api\/saves\/1\)/];
    const t = (name, fn) => test(name, withShot(() => a, 'cloud ' + name, fn));
    before(async () => {
      browser = await launchBrowser();
      a = await browser.newPage();
      await a.setViewport({ width: 1280, height: 720 });
      errors = watch(a, 'A: ', IGNORE);
    });
    after(async () => { await Promise.all([browser && browser.close(), browser2 && browser2.close()]); });
    const ready = (p) => until(p, () => typeof Cloud !== 'undefined' && Cloud.state === 'ready', null, 20000, 'the account to load');
    const cloudCoins = async (cookie) => (await unzip(await fetch(B + '/api/saves/1', { headers: { cookie } }))).save.coins;
    const sessionCookie = async () => (await a.cookies()).filter((c) => c.name === 'nested_session').map((c) => c.name + '=' + c.value).join('; ');

    t('signed out, the title screen offers to sign in', async () => {
      await a.goto(B + '/');
      await until(a, () => typeof Cloud !== 'undefined' && Cloud.state === 'signedout', null, 20000, 'the signed-out title');
      assert.equal(await a.evaluate(() => Cloud.enabled && !G.server), true, 'co-op needs signing in first');
    });

    t('signs in and makes a valley, which is saved to the account', async () => {
      await a.goto(B + '/auth/dev?email=' + encodeURIComponent('birder@example.com') + '&name=Hannah');
      await ready(a);
      const acct = await a.evaluate(() => ({ email: Cloud.email, server: G.server, name: Cloud.suggestedName() }));
      assert.deepEqual(acct, { email: 'birder@example.com', server: true, name: 'Hannah' });
      await a.evaluate(() => { Profile.set({ name: 'Hannah', look: { hair: 2 } }); G.startHosting('solo', 1, 'Cloudvalley'); });
      await until(a, () => G.mode === 'play' && G.me && !G.loading, null, 25000, 'the game');
      const up = await until(a, async () => (await (await fetch('/api/me')).json()).saves.find((s) => s.slot === 1) || null, null, 12000, 'the upload');
      assert.ok(up.rev >= 1 && up.size > 1000);
      assert.equal(await a.evaluate(() => (G.openModal(new PauseScreen()), Cloud.statusText())), 'Saved to your account');
      await a.evaluate(() => G.closeModal());
    });

    t('after a reload the valley comes back from the account', async () => {
      await a.evaluate(() => { G.link.world.coins = 777; G.quitToTitle(); });
      await until(a, () => Object.values(Cloud.slots).every((s) => !s.dirty && !s.busy), null, 10000, 'the upload');
      await a.reload();
      await ready(a);
      const got = await a.evaluate(() => ({ name: Saves.meta(1) && Saves.meta(1).name, coins: Saves.load(1).coins }));
      assert.deepEqual(got, { name: 'Cloudvalley', coins: 777 });
    });

    t('a save not yet uploaded when the tab closes is recovered', async () => {
      await a.evaluate(() => G.startHosting('solo', 1, null));
      await until(a, () => G.mode === 'play' && G.me, null, 20000);
      await a.evaluate(() => { G.link.world.coins = 4242; G.link.world.onSave(); });
      await a.reload(); // well before the upload, which waits two seconds
      await ready(a);
      const cookie = await sessionCookie();
      const end = Date.now() + 10000;
      while (Date.now() < end && await cloudCoins(cookie) !== 4242) await sleep(300);
      assert.equal(await cloudCoins(cookie), 4242);
    });

    t('another device saved meanwhile: the player chooses which game to keep', async () => {
      await a.evaluate(() => G.startHosting('solo', 1, null));
      await until(a, () => G.mode === 'play' && G.me, null, 20000);
      const cookie = await sessionCookie();
      const otherDevice = async (coins) => {
        const cur = await me(cookie);
        const save = Object.assign(await a.evaluate(() => Saves.load(1)), { coins, savedAt: Date.now() + 5000 });
        const r = await fetch(B + '/api/saves/1', { method: 'PUT', headers: H(cookie, { 'x-save-rev': String(cur.saves.find((s) => s.slot === 1).rev) }), body: gz({ v: 1, save, diary: [] }) });
        assert.equal(r.status, 200); await r.text();
      };
      await otherDevice(1);
      await a.evaluate(() => { G.link.world.coins = 5555; G.link.world.onSave(); });
      await until(a, () => G.modal && G.modal.constructor.name === 'CloudConflictScreen', null, 10000, 'the question which game to keep');
      await a.evaluate(() => { G.closeModal(); Cloud.keepMine(1); });
      await until(a, async () => { const r = await fetch('/api/saves/1'); const t = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text(); return JSON.parse(t).save.coins === 5555; }, null, 10000, '"keep this game"');
      await otherDevice(2);
      await a.evaluate(() => { G.link.world.coins = 6666; G.link.world.onSave(); });
      await until(a, () => G.modal && G.modal.constructor.name === 'CloudConflictScreen', null, 10000, 'the question again');
      await a.evaluate(() => { G.closeModal(); Cloud.takeTheirs(1); });
      await until(a, () => G.mode === 'title' && Saves.load(1) && Saves.load(1).coins === 2, null, 10000, '"load the other game"');
      await sleep(2500);
      assert.equal(await cloudCoins(cookie), 2, 'the abandoned game must not overwrite it');
    });

    t('a valley file from another computer can be imported', async () => {
      const file = await a.evaluate(() => JSON.stringify({ nested: 'valley', v: 1, token: 'someoneElse', save: Object.assign(JSON.parse(JSON.stringify(Saves.load(1))), { players: { someoneElse: { name: 'Old me', inv: [], x: 700, y: 470 } } }), diary: [{ when: 'x', text: 'hello', icon: '' }] }));
      await a.evaluate((file) => {
        const realClick = HTMLInputElement.prototype.click;
        HTMLInputElement.prototype.click = function () {
          if (this.type !== 'file') return realClick.call(this);
          HTMLInputElement.prototype.click = realClick;
          Object.defineProperty(this, 'files', { value: [new File([file], 'valley.json', { type: 'application/json' })] });
          this.onchange();
        };
        Saves.importFile(2, () => { window.__imported = true; });
      }, file);
      await until(a, () => window.__imported && Saves.load(2) && Saves.loadDiary(2).length === 1, null, 8000, 'the import');
      assert.deepEqual(await a.evaluate(() => ({ mine: !!Saves.load(2).players[Cloud.token], old: !!Saves.load(2).players.someoneElse })), { mine: true, old: false }, 'the imported birder belongs to this account now');
      await until(a, async () => (await (await fetch('/api/me')).json()).saves.some((s) => s.slot === 2), null, 10000, 'the upload of the imported valley');
    });

    t('two accounts play together', async () => {
      browser2 = await launchBrowser(); // a second computer
      b = await browser2.newPage();
      await b.setViewport({ width: 1100, height: 640 });
      const errorsB = watch(b, 'B: ', IGNORE);
      await b.goto(B + '/auth/dev?email=' + encodeURIComponent('friend@example.com') + '&name=Mia');
      await ready(b);
      await a.evaluate(() => G.startHosting('host', 2, null));
      const code = await until(a, () => G.roomCode, null, 15000, 'a room');
      assert.ok((await b.evaluate(async () => JSON.stringify(await G.fetchRooms()))).includes(code), 'the friend sees the room');
      await b.evaluate((c) => { Profile.set({ name: 'Mia', look: { hair: 3 } }); G.joinRoom(c); }, code);
      await until(b, () => G.mode === 'play' && G.state && G.state.players.size === 2 && !G.loading, null, 25000, 'the friend to join');
      const tokB = await b.evaluate(() => Cloud.token);
      assert.ok((await a.evaluate(() => [...G.link.world.players.values()].map((p) => p.token))).includes(tokB), 'the friend is known by their account');
      await b.evaluate(() => G.send({ t: 'act', a: 'chat', text: 'hello from the cloud' }));
      await until(a, () => G.chatLog.some((c) => c.text === 'hello from the cloud'), null, 6000, 'the chat');
      await a.evaluate(() => G.quitToTitle());
      await until(b, () => G.mode === 'title', null, 10000, 'the friend back at the title');
      await until(a, () => Object.values(Cloud.slots).every((s) => !s.dirty && !s.busy), null, 10000);
      assert.ok(await a.evaluate((t) => !!Saves.load(2).players[t], tokB), 'the friend\'s bag and rank are kept in the valley');
      assert.deepEqual(errorsB, []);
    });

    t('signing out leaves no saves behind in the browser', async () => {
      await a.evaluate(() => Cloud.signOut());
      await until(a, () => typeof Cloud !== 'undefined' && Cloud.state === 'signedout', null, 10000, 'signed out');
      assert.equal(await a.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('nested.cloud.')).length), 0);
      assert.deepEqual(errors, []);
    });
  });
});
