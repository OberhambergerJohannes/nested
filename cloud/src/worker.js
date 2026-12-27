// Nested in the cloud: one Cloudflare Worker (free plan) that
//   - serves the game (static assets built by build.mjs; free and not counted against the request quota),
//   - signs players in with Google (OpenID Connect, authorization-code flow with PKCE),
//   - keeps each player's valleys, diaries and birder in their own Durable Object (UserData),
//   - relays co-op games between a host and their guests over WebSockets (CoopHub) - the same
//     protocol server.py speaks on a home network, so the game code is shared.
// The world simulation still runs in the host's browser; the server only stores and relays.
import { DurableObject } from 'cloudflare:workers';

const SESSION_COOKIE = 'nested_session';
const LOGIN_COOKIE = 'nested_login';
const SESSION_DAYS = 30;
const MAX_SAVE = 1900000;          // bytes of gzip; a Durable Object SQLite row holds 2 MB
const MAX_PROFILE = 4096;
const MAX_GUESTS = 5;              // + the host = 6 players, as in server.py
const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';
const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

const enc = new TextEncoder();
const dec = new TextDecoder();

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    try {
      if (path === '/auth/login') return await login(env, url);
      if (path === '/auth/callback') return await callback(request, env, url);
      if (path === '/auth/logout') return logout(request, url);
      if (path === '/auth/dev') return await devLogin(env, url);
      const session = await readSession(request, env);
      if (path === '/api/me') return await me(env, url, session);
      if (path.startsWith('/api/')) return await api(request, env, url, session);
      if (path === '/rooms' || path === '/rooms/') {
        if (!session) return json({ error: 'Sign in first.' }, 401);
        return json(await hub(env).rooms());
      }
      if (path === '/ws') return await coop(request, env, url, session);
      return new Response('Not found', { status: 404 });
    } catch (e) {
      console.error(path, e && e.stack || e);
      return json({ error: 'Something went wrong on the server.' }, 500);
    }
  },
};

const hub = (env) => env.HUB.get(env.HUB.idFromName('hub'));
const userData = (env, sub) => env.USERS.get(env.USERS.idFromName('google:' + sub));

// ------------------------------------------------------------------ sign-in
function googleReady(env) { return !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.SESSION_SECRET); }
function devReady(env, url) { return env.DEV_LOGIN === '1' && !!env.SESSION_SECRET && (url.hostname === 'localhost' || url.hostname === '127.0.0.1'); }

async function login(env, url) {
  if (!googleReady(env)) return notConfigured();
  const state = randomId(16), verifier = randomId(32);
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(verifier))));
  const to = new URL(GOOGLE_AUTH);
  to.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID, redirect_uri: url.origin + '/auth/callback', response_type: 'code',
    scope: 'openid email profile', state, code_challenge: challenge, code_challenge_method: 'S256', prompt: 'select_account',
  }).toString();
  return redirect(to.toString(), [cookie(LOGIN_COOKIE, state + '.' + verifier, url, { path: '/auth/', maxAge: 600 })]);
}

async function callback(request, env, url) {
  if (!googleReady(env)) return notConfigured();
  const p = url.searchParams;
  if (p.get('error')) return page('Sign-in cancelled', '<p><a href="/">Back to the game</a></p>', 400);
  const [state, verifier] = (getCookie(request, LOGIN_COOKIE) || '').split('.');
  if (!p.get('code') || !state || !verifier || p.get('state') !== state) {
    return page('Sign-in expired', '<p>That sign-in link is no longer valid. <a href="/auth/login">Try again</a>.</p>', 400);
  }
  const res = await fetch(GOOGLE_TOKEN, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code: p.get('code'), client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: url.origin + '/auth/callback', grant_type: 'authorization_code', code_verifier: verifier,
    }),
  });
  if (!res.ok) {
    console.error('token exchange failed', res.status, await res.text());
    return page('Sign-in didn\'t work', '<p>Google didn\'t accept the sign-in. <a href="/auth/login">Try again</a>.</p>', 502);
  }
  let claims = null;
  try { claims = JSON.parse(dec.decode(unb64url(String((await res.json()).id_token).split('.')[1]))); } catch (e) { claims = null; }
  // The ID token came straight from Google's token endpoint over TLS, so its signature doesn't need
  // checking (OpenID Connect Core 1.0, section 3.1.3.7); its claims still do.
  if (!claims || claims.aud !== env.GOOGLE_CLIENT_ID || !GOOGLE_ISSUERS.includes(claims.iss) || !(claims.exp * 1000 > Date.now())
      || typeof claims.sub !== 'string' || typeof claims.email !== 'string' || claims.email_verified !== true) {
    return page('Sign-in didn\'t work', '<p>Google sent an answer this server can\'t use. <a href="/auth/login">Try again</a>.</p>', 400);
  }
  return finishLogin(env, url, { sub: claims.sub, email: claims.email, name: claims.given_name || claims.name || '' });
}

// Local testing only (wrangler dev with DEV_LOGIN=1 in .dev.vars): sign in as anyone, no Google needed.
async function devLogin(env, url) {
  if (!devReady(env, url)) return new Response('Not found', { status: 404 });
  const email = String(url.searchParams.get('email') || 'dev@example.com').toLowerCase();
  return finishLogin(env, url, { sub: 'dev:' + email, email, name: url.searchParams.get('name') || email.split('@')[0] });
}

async function finishLogin(env, url, who) {
  const email = who.email.toLowerCase();
  if (!allowList(env).length) {
    return page('No guest list yet', '<p>You signed in as <b>' + esc(email) + '</b>, but this server doesn\'t let anyone in yet: '
      + 'its owner needs to set <code>ALLOWED_EMAILS</code> (see <code>cloud/README.md</code>).</p>', 403, [clearCookie(LOGIN_COOKIE, url, '/auth/')]);
  }
  if (!isAllowed(env, email)) {
    return page('This valley is private', '<p><b>' + esc(email) + '</b> isn\'t on the guest list. Ask the owner to add you, or '
      + '<a href="/auth/login">use another Google account</a>.</p>', 403, [clearCookie(LOGIN_COOKIE, url, '/auth/')]);
  }
  const name = String(who.name || '').slice(0, 40);
  await userData(env, who.sub).seen(email, name);
  const session = await sign(env, { sub: who.sub, email, name, exp: Date.now() + SESSION_DAYS * 86400000 });
  return redirect(url.origin + '/', [cookie(SESSION_COOKIE, session, url, { path: '/', maxAge: SESSION_DAYS * 86400 }), clearCookie(LOGIN_COOKIE, url, '/auth/')]);
}

function logout(request, url) {
  if (request.method !== 'POST') return new Response('Use POST', { status: 405 });
  if (!sameOrigin(request, url)) return json({ error: 'Wrong origin.' }, 403);
  return new Response(null, { status: 204, headers: { 'set-cookie': clearCookie(SESSION_COOKIE, url, '/'), 'cache-control': 'no-store' } });
}

// Sessions are signed cookies ({sub, email, name, exp} + HMAC-SHA256), so no session store is needed.
// Taking someone off ALLOWED_EMAILS locks them out at their next request.
async function sign(env, data) {
  const body = b64url(enc.encode(JSON.stringify(data)));
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(env.SESSION_SECRET), enc.encode(body)));
  return body + '.' + b64url(mac);
}

async function readSession(request, env) {
  if (!env.SESSION_SECRET) return null;
  const raw = getCookie(request, SESSION_COOKIE);
  const dot = raw ? raw.indexOf('.') : -1;
  if (dot < 1) return null;
  try {
    const body = raw.slice(0, dot);
    if (!await crypto.subtle.verify('HMAC', await hmacKey(env.SESSION_SECRET), unb64url(raw.slice(dot + 1)), enc.encode(body))) return null;
    const s = JSON.parse(dec.decode(unb64url(body)));
    return s && typeof s.sub === 'string' && s.exp > Date.now() && isAllowed(env, s.email) ? s : null;
  } catch (e) {
    return null;
  }
}

let keyCache = null;
async function hmacKey(secret) {
  if (!keyCache || keyCache.secret !== secret) {
    keyCache = { secret, key: await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']) };
  }
  return keyCache.key;
}

// ALLOWED_EMAILS: addresses separated by commas or spaces; "@example.com" admits a whole domain, "*" anyone.
function allowList(env) { return String(env.ALLOWED_EMAILS || '').toLowerCase().split(/[\s,;]+/).filter(Boolean); }
function isAllowed(env, email) {
  if (typeof email !== 'string' || !email) return false;
  email = email.toLowerCase();
  return allowList(env).some((e) => e === '*' || e === email || (e[0] === '@' && email.endsWith(e)));
}

// ------------------------------------------------------------------ API: account, saves, birder
async function me(env, url, session) {
  if (!session) return json({ signedIn: false, configured: googleReady(env) || devReady(env, url) });
  const d = await userData(env, session.sub).summary();
  const res = json({ signedIn: true, email: session.email, name: session.name || '', token: d.token, profile: d.profile, saves: d.saves });
  // players who keep coming back stay signed in: renew the cookie once half its lifetime has passed
  if (session.exp - Date.now() < SESSION_DAYS * 86400000 / 2) {
    const renewed = await sign(env, Object.assign({}, session, { exp: Date.now() + SESSION_DAYS * 86400000 }));
    res.headers.append('set-cookie', cookie(SESSION_COOKIE, renewed, url, { path: '/', maxAge: SESSION_DAYS * 86400 }));
  }
  return res;
}

async function api(request, env, url, session) {
  if (!session) return json({ error: 'Sign in first.' }, 401);
  if (request.method !== 'GET' && !sameOrigin(request, url)) return json({ error: 'Wrong origin.' }, 403);
  const user = userData(env, session.sub);
  const m = url.pathname.match(/^\/api\/saves\/([1-3])$/);
  if (m) {
    const slot = Number(m[1]);
    if (request.method === 'GET') {
      const s = await user.getSave(slot);
      if (!s) return json({ error: 'No save in this slot.' }, 404);
      return new Response(s.data, { headers: { 'content-type': 'application/octet-stream', 'cache-control': 'no-store', 'x-save-rev': String(s.rev) } });
    }
    if (request.method === 'PUT') {
      if (Number(request.headers.get('content-length') || 0) > MAX_SAVE) return json({ error: 'This save is too big.' }, 413);
      const data = await request.arrayBuffer();
      if (data.byteLength > MAX_SAVE) return json({ error: 'This save is too big.' }, 413);
      const head = new Uint8Array(data, 0, Math.min(2, data.byteLength));
      if (head[0] !== 0x1f || head[1] !== 0x8b) return json({ error: 'Saves are sent gzip-compressed.' }, 400);
      const base = request.headers.get('x-save-rev');
      const r = await user.putSave(slot, data, base === '*' ? null : Number(base) || 0);
      return r.ok ? json({ rev: r.rev }) : json({ error: 'Saved on another device meanwhile.', rev: r.rev }, 409);
    }
    if (request.method === 'DELETE') { await user.deleteSave(slot); return json({ ok: true }); }
    return json({ error: 'Method not allowed.' }, 405);
  }
  if (url.pathname === '/api/profile' && request.method === 'PUT') {
    const text = await request.text();
    if (text.length > MAX_PROFILE) return json({ error: 'Too big.' }, 413);
    let p = null;
    try { p = cleanProfile(JSON.parse(text)); } catch (e) { p = null; }
    if (!p) return json({ error: 'Expected {name, look}.' }, 400);
    await user.setProfile(p);
    return json({ ok: true });
  }
  return json({ error: 'Not found.' }, 404);
}

function cleanProfile(p) {
  if (!p || typeof p !== 'object') return null;
  const look = {};
  if (p.look && typeof p.look === 'object') {
    for (const [k, v] of Object.entries(p.look).slice(0, 40)) if (/^[a-z]{1,12}$/i.test(k) && Number.isInteger(v) && v >= 0 && v < 1000) look[k] = v;
  }
  return { name: String(p.name || '').replace(/[\u0000-\u001f<>]/g, '').slice(0, 14), look };
}

// ------------------------------------------------------------------ co-op
async function coop(request, env, url, session) {
  if ((request.headers.get('upgrade') || '').toLowerCase() !== 'websocket') return new Response('Expected a WebSocket.', { status: 426 });
  if (!session) return new Response('Sign in first.', { status: 401 });
  if (!sameOrigin(request, url)) return new Response('Wrong origin.', { status: 403 });
  // The relay tells the host who each guest really is, so a guest's bag and rank follow their Google account.
  const token = await userData(env, session.sub).token();
  const headers = new Headers(request.headers);
  headers.delete('cookie');
  headers.set('x-nested-player', token);
  return hub(env).fetch(new Request(request.url, { headers }));
}

// ------------------------------------------------------------------ helpers
function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
}

function redirect(to, cookies) {
  const h = new Headers({ location: to, 'cache-control': 'no-store' });
  for (const c of cookies || []) h.append('set-cookie', c);
  return new Response(null, { status: 302, headers: h });
}

function page(title, html, status, cookies) {
  const h = new Headers({ 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  for (const c of cookies || []) h.append('set-cookie', c);
  return new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
    + '<title>' + esc(title) + ' · Nested</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#1d1a2b;color:#f6ecd2;'
    + 'font:17px/1.55 system-ui,sans-serif}main{max-width:32rem;padding:2rem;text-align:center}h1{font-size:1.5rem}a{color:#9fd3ff}code{color:#f6d860}</style>'
    + '</head><body><main><h1>' + esc(title) + '</h1>' + html + '</main></body></html>', { status, headers: h });
}

function notConfigured() {
  return page('Sign-in isn\'t set up yet', '<p>The owner of this server still needs to add the Google sign-in keys '
    + '(<code>GOOGLE_CLIENT_ID</code>, <code>GOOGLE_CLIENT_SECRET</code> and <code>SESSION_SECRET</code>, see <code>cloud/README.md</code>).</p>', 503);
}

function cookie(name, value, url, o) {
  return name + '=' + value + '; Path=' + o.path + '; Max-Age=' + o.maxAge + '; HttpOnly; SameSite=Lax' + (url.protocol === 'https:' ? '; Secure' : '');
}
function clearCookie(name, url, path) { return cookie(name, '', url, { path, maxAge: 0 }); }
function getCookie(request, name) {
  for (const part of (request.headers.get('cookie') || '').split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0 && part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return null;
}

// Browsers always send Origin with WebSocket handshakes and non-GET fetches: refuse other sites' pages.
function sameOrigin(request, url) {
  const o = request.headers.get('origin');
  return !o || o === url.origin;
}

function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' })[c]); }
function randomId(bytes) { return b64url(crypto.getRandomValues(new Uint8Array(bytes))); }
function b64url(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unb64url(str) {
  const s = atob(str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4));
  const u8 = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
  return u8;
}
function clean(s, n) { return String(s || '').replace(/[\u0000-\u001f\u007f<>]/g, '').slice(0, n); }

// ================================================================== Durable Objects

// One per Google account: the birder (name & look), a player token for co-op, and three save slots.
// Saves are stored exactly as the browser sends them (gzip-compressed JSON); the server never parses them.
export class UserData extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS info (k TEXT PRIMARY KEY, v TEXT NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS saves (slot INTEGER PRIMARY KEY, data BLOB NOT NULL, size INTEGER NOT NULL, rev INTEGER NOT NULL, updated INTEGER NOT NULL)');
  }

  _get(k) {
    const row = this.sql.exec('SELECT v FROM info WHERE k = ?', k).toArray()[0];
    return row ? JSON.parse(row.v) : null;
  }
  _set(k, v) { this.sql.exec('INSERT INTO info (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v', k, JSON.stringify(v)); }

  _account() {
    let a = this._get('account');
    if (!a) { a = { token: randomId(18), created: Date.now() }; this._set('account', a); }
    return a;
  }

  seen(email, name) { this._set('account', Object.assign(this._account(), { email, name, seen: Date.now() })); }
  token() { return this._account().token; }

  summary() {
    return {
      token: this._account().token,
      profile: this._get('profile'),
      saves: this.sql.exec('SELECT slot, size, rev, updated FROM saves ORDER BY slot').toArray(),
    };
  }

  setProfile(p) { this._set('profile', p); }

  getSave(slot) {
    const row = this.sql.exec('SELECT data, rev FROM saves WHERE slot = ?', slot).toArray()[0];
    return row ? { data: row.data, rev: row.rev } : null;
  }

  // baseRev: the revision the browser started from (0 = an empty slot). If the slot has moved on since,
  // another device saved it meanwhile and nothing is written. null overwrites regardless.
  // Revisions come from one counter per account, so a slot that was deleted and refilled never repeats one.
  putSave(slot, data, baseRev) {
    const row = this.sql.exec('SELECT rev FROM saves WHERE slot = ?', slot).toArray()[0];
    const current = row ? row.rev : 0;
    if (baseRev !== null && baseRev !== current) return { ok: false, rev: current };
    const rev = (this._get('revs') || 0) + 1;
    this._set('revs', rev);
    this.sql.exec('INSERT INTO saves (slot, data, size, rev, updated) VALUES (?, ?, ?, ?, ?) ON CONFLICT (slot) DO UPDATE SET '
      + 'data = excluded.data, size = excluded.size, rev = excluded.rev, updated = excluded.updated', slot, data, data.byteLength, rev, Date.now());
    return { ok: true, rev };
  }

  deleteSave(slot) { this.sql.exec('DELETE FROM saves WHERE slot = ?', slot); }
}

// The co-op relay: a port of server.py. One instance holds every open valley. It uses the WebSocket
// Hibernation API, so a host waiting for friends costs nothing, and all its state lives on the sockets
// (tags + attachments) so it survives hibernation. Each opening of a room gets its own id (rid), so a
// guest socket left over from an earlier room can never end up in a new one with the same code.
//   host  -> relay  "<guestId>|<json>" or "*|<json>"      relay -> host   "<guestId>|<json>"
//   relay -> host   "@ok|CODE" "@taken" "@bad" "@join|<guestId>|<playerToken>" "@leave|<guestId>"
//   relay -> guest  "<json>" or "@noroom" "@full" "@hostleft"
export class CoopHub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // keep-alive pings are answered without waking the object up
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('@ping', '@pong'));
  }

  async fetch(request) {
    if ((request.headers.get('upgrade') || '').toLowerCase() !== 'websocket') return new Response('Expected a WebSocket.', { status: 426 });
    const q = new URL(request.url).searchParams;
    const token = request.headers.get('x-nested-player') || '';
    const pair = new WebSocketPair();
    const ws = pair[1];
    const code = clean(q.get('room'), 8).toUpperCase();
    const role = q.get('role');
    if (role === 'host') {
      if (!/^[A-Z]{4}$/.test(code)) this._refuse(ws, '@bad');
      else if (this._host(code)) this._refuse(ws, '@taken');
      else {
        this.ctx.acceptWebSocket(ws, ['host:' + code]);
        ws.serializeAttachment({ role: 'host', room: code, rid: randomId(9), name: clean(q.get('name'), 14) || 'Host', valley: clean(q.get('valley'), 18) || 'Valley', next: 1 });
        ws.send('@ok|' + code);
      }
    } else if (role === 'guest') {
      const host = this._host(code);
      const h = host && host.deserializeAttachment();
      if (!host) this._refuse(ws, '@noroom');
      else if (this._guests(h.rid).length >= MAX_GUESTS) this._refuse(ws, '@full');
      else {
        const gid = String(h.next++);
        host.serializeAttachment(h);
        this.ctx.acceptWebSocket(ws, ['guest:' + h.rid, 'g:' + h.rid + ':' + gid]);
        ws.serializeAttachment({ role: 'guest', room: code, rid: h.rid, gid });
        host.send('@join|' + gid + '|' + token);
      }
    } else this._refuse(ws, '@bad');
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  rooms() {
    const out = [];
    for (const ws of this._open()) {
      const a = ws.deserializeAttachment();
      if (a && a.role === 'host') out.push({ code: a.room, host: a.name, valley: a.valley, players: this._guests(a.rid).length });
    }
    return out;
  }

  webSocketMessage(ws, msg) {
    if (typeof msg !== 'string') return;
    const a = ws.deserializeAttachment();
    if (!a || a.gone) return;
    if (a.role === 'host') {
      const bar = msg.indexOf('|');
      if (bar < 0) return;
      const target = msg.slice(0, bar), body = msg.slice(bar + 1);
      if (target === '*') for (const g of this._guests(a.rid)) g.send(body);
      else { const g = this._open('g:' + a.rid + ':' + target)[0]; if (g) g.send(body); }
    } else if (a.role === 'guest') {
      const host = this._roomHost(a);
      if (host) host.send(a.gid + '|' + msg);
    }
  }

  webSocketClose(ws) { this._gone(ws); }
  webSocketError(ws) { this._gone(ws); }

  // A socket closed: tell the other side, and route nothing to or from it (or its guests) any more
  _gone(ws) {
    const a = this._finish(ws);
    if (a && a.role === 'host') {
      for (const g of this._guests(a.rid)) {
        this._finish(g);
        try { g.send('@hostleft'); g.close(1000, 'The host left.'); } catch (e) { /* closing anyway */ }
      }
    } else if (a && a.role === 'guest') {
      const host = this._roomHost(a);
      if (host) host.send('@leave|' + a.gid);
    }
    try { ws.close(1000, 'Bye'); } catch (e) { /* already closed */ }
  }

  // Mark a socket as done; returns its attachment the first time only
  _finish(ws) {
    const a = ws.deserializeAttachment();
    if (!a || a.gone) return null;
    a.gone = true;
    try { ws.serializeAttachment(a); } catch (e) { /* a closed socket no longer counts as open anyway */ }
    return a;
  }

  _refuse(ws, why) {
    this.ctx.acceptWebSocket(ws);
    ws.send(why);
    ws.close(1000, why.slice(1));
  }

  _open(tag) { return this.ctx.getWebSockets(tag).filter((w) => w.readyState === WebSocket.OPEN && !(w.deserializeAttachment() || {}).gone); }
  _host(code) { return this._open('host:' + code)[0] || null; }
  _guests(rid) { return this._open('guest:' + rid); }
  // the host of the room this guest joined, if that room is still open
  _roomHost(a) {
    const host = this._host(a.room);
    return host && host.deserializeAttachment().rid === a.rid ? host : null;
  }
}
