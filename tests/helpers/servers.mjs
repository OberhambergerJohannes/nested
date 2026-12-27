// Starts the game's servers for the tests, each on a free port, and stops them again:
//   startLan()    python3 server.py              (LAN co-op and the game files)
//   startCloud()  wrangler dev in cloud/         (the Cloudflare version, run locally: no account, no internet)
// The cloud server gets its own settings and storage in a temporary folder (cloud/.dev.vars is not used), with
// DEV_LOGIN=1 so tests can sign in without Google. Only processes started here are ever stopped.
import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { ROOT } from './sim.mjs';

export const WRANGLER = path.join(ROOT, 'cloud', 'node_modules', '.bin', process.platform === 'win32' ? 'wrangler.cmd' : 'wrangler');
export const hasWrangler = () => fs.existsSync(WRANGLER);

export function python() {
  for (const cmd of ['python3', 'python']) {
    try { if (/^Python 3/.test(execFileSync(cmd, ['--version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }))) return cmd; } catch (e) { /* next */ }
  }
  return null;
}

// for describe(): skip locally when a tool is missing; on CI, run and fail loudly
export const skipUnless = (ok, why) => (!ok && !process.env.CI ? why : false);

export function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.unref();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
  });
}

const running = new Set();
// stop everything this test process started, even if a test crashed
process.on('exit', () => { for (const c of running) kill(c, 'SIGKILL'); });

function kill(child, sig) {
  try {
    if (process.platform !== 'win32') process.kill(-child.pid, sig); // the whole group: wrangler and its workerd
    else child.kill(sig);
  } catch (e) { /* already gone */ }
}

function launch(cmd, args, opts) {
  const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32', ...opts });
  const out = [];
  child.stdout.on('data', (d) => out.push(String(d)));
  child.stderr.on('data', (d) => out.push(String(d)));
  child.on('exit', () => running.delete(child));
  running.add(child);
  const stop = () => new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) return resolve();
    const t = setTimeout(() => kill(child, 'SIGKILL'), 5000);
    child.once('exit', () => { clearTimeout(t); resolve(); });
    kill(child, 'SIGTERM');
  });
  return { child, out, stop };
}

async function waitFor(url, ms, proc, what) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (proc.child.exitCode !== null) throw new Error(what + ' stopped before it was ready:\n' + proc.out.join('').slice(-3000));
    try { const r = await fetch(url, { redirect: 'manual' }); if (r.status < 500) return; } catch (e) { /* not yet */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  await proc.stop();
  throw new Error(what + ' did not start within ' + ms / 1000 + ' s:\n' + proc.out.join('').slice(-3000));
}

export async function startLan() {
  const py = python();
  if (!py) throw new Error('python3 is needed for the LAN server tests');
  const port = await freePort();
  const proc = launch(py, [path.join(ROOT, 'server.py'), '--bind', '127.0.0.1', '--port', String(port)], { cwd: ROOT });
  const url = `http://127.0.0.1:${port}`;
  await waitFor(url + '/rooms', 15000, proc, 'server.py');
  return { port, url, ws: `ws://127.0.0.1:${port}/ws`, out: proc.out, stop: proc.stop };
}

export async function startCloud({ vars = {} } = {}) {
  if (!hasWrangler()) throw new Error('wrangler is not installed: run  npm install --prefix cloud');
  const port = await freePort(), inspector = await freePort();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nested-cloud-test-'));
  const settings = Object.assign({
    DEV_LOGIN: '1', SESSION_SECRET: 'tests-' + crypto.randomBytes(16).toString('hex'), ALLOWED_EMAILS: '*',
    GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '',
  }, vars);
  const envFile = path.join(dir, 'settings.env');
  fs.writeFileSync(envFile, Object.entries(settings).map(([k, v]) => `${k}=${v}`).join('\n') + '\n');
  const proc = launch(WRANGLER, ['dev', '--ip', '127.0.0.1', '--port', String(port), '--inspector-port', String(inspector),
    '--persist-to', path.join(dir, 'state'), '--env-file', envFile, '--show-interactive-dev-session=false', '--live-reload=false', '--log-level', 'warn'],
  { cwd: path.join(ROOT, 'cloud'), env: { ...process.env, WRANGLER_SEND_METRICS: 'false', NO_UPDATE_NOTIFIER: '1', FORCE_COLOR: '0' } });
  const url = `http://127.0.0.1:${port}`;
  await waitFor(url + '/api/me', 90000, proc, 'wrangler dev');
  return {
    port, url, ws: `ws://127.0.0.1:${port}/ws`, out: proc.out, settings,
    stop: async () => { await proc.stop(); fs.rmSync(dir, { recursive: true, force: true }); },
  };
}

// Sign in on a local cloud server with the test login (no Google): returns the session cookie
export async function devLogin(base, email, name) {
  const r = await fetch(base + '/auth/dev?email=' + encodeURIComponent(email) + (name ? '&name=' + encodeURIComponent(name) : ''), { redirect: 'manual' });
  const set = r.headers.getSetCookie().find((c) => c.startsWith('nested_session='));
  return { status: r.status, location: r.headers.get('location'), cookie: set && set.split(';')[0], raw: set, text: r.status !== 302 ? await r.text() : '' };
}

// ------------------------------------------------------------------ WebSockets, as the game's links use them
// Open a WebSocket (Node's built-in one); everything it receives collects in .msgs
export function connect(url, headers) {
  return new Promise((resolve) => {
    const ws = headers ? new WebSocket(url, { headers }) : new WebSocket(url);
    const c = { ws, msgs: [], closed: false, send: (m) => ws.send(m), close: () => ws.close() };
    ws.onmessage = (e) => c.msgs.push(String(e.data));
    ws.onclose = () => { c.closed = true; };
    ws.onopen = () => resolve(c);
    ws.onerror = () => resolve(c);
  });
}

// The first message (from now on, or already received) that matches; null after ms
export async function next(c, match, ms = 4000) {
  const test = typeof match === 'string' ? (m) => m === match : match;
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const m = c.msgs.find(test);
    if (m !== undefined) return m;
    await new Promise((r) => setTimeout(r, 15));
  }
  return null;
}

// The HTTP status a server answers a WebSocket upgrade with (101 = accepted), for refusals like 401 and 403
export function upgradeStatus(url, headers = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url.replace(/^ws/, 'http'));
    const req = http.request({
      host: u.hostname, port: u.port, path: u.pathname + u.search,
      headers: { Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': crypto.randomBytes(16).toString('base64'), ...headers },
    });
    req.on('response', (res) => { res.resume(); resolve(res.statusCode); });
    req.on('upgrade', (res, socket) => { socket.destroy(); resolve(101); });
    req.on('error', reject);
    req.end();
  });
}
