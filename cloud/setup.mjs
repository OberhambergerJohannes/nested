// Guided setup of the secrets the cloud server needs:   npm run setup
// Run it after `npx wrangler login` and a first `npm run deploy`, and again whenever you want to change
// who may sign in. It stores everything as encrypted Worker secrets with `wrangler secret put`; nothing is
// written to disk. Leave an answer empty to keep what is already set.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline/promises';

const win = process.platform === 'win32';
const wrangler = (args, input) => spawnSync('npx', ['wrangler', ...args], { input, encoding: 'utf8', shell: win, stdio: [input === undefined ? 'inherit' : 'pipe', 'pipe', 'pipe'] });

function secretNames() {
  const r = wrangler(['secret', 'list', '--format', 'json']);
  if (r.status !== 0) {
    console.error(r.stderr || r.stdout);
    console.error('\nCould not read the Worker\'s secrets. Did you run `npx wrangler login` and `npm run deploy` first?');
    process.exit(1);
  }
  try { return new Set(JSON.parse(r.stdout).map((s) => s.name)); } catch (e) { return new Set(); }
}

function put(name, value) {
  const r = wrangler(['secret', 'put', name], value);
  if (r.status !== 0) { console.error(r.stderr || r.stdout); console.error('Could not set ' + name + '.'); process.exit(1); }
  console.log('  ✓ ' + name + ' saved');
}

const have = secretNames();
const rl = createInterface({ input: process.stdin, output: process.stdout });
const ask = async (q, current) => (await rl.question(q + (current ? ' (Enter keeps the current one)' : '') + ':\n> ')).trim();

console.log('\nNested cloud setup. See README.md, step 2, for where to find the Google values.\n');
const id = await ask('Google OAuth client ID (ends in .apps.googleusercontent.com)', have.has('GOOGLE_CLIENT_ID'));
if (id && !id.endsWith('.apps.googleusercontent.com')) console.log('  (That doesn\'t look like a client ID, but it will be saved anyway.)');
const secret = await ask('Google OAuth client secret', have.has('GOOGLE_CLIENT_SECRET'));
const emails = await ask('Who may sign in? Google addresses separated by commas, "@example.com" for a whole domain, or "*" for anyone', have.has('ALLOWED_EMAILS'));
let session = '';
if (!have.has('SESSION_SECRET')) session = randomBytes(32).toString('base64url');
else if ((await ask('Make a new SESSION_SECRET? This signs everyone out. [y/N]')).toLowerCase().startsWith('y')) session = randomBytes(32).toString('base64url');
rl.close();

console.log('');
if (id) put('GOOGLE_CLIENT_ID', id);
if (secret) put('GOOGLE_CLIENT_SECRET', secret);
if (emails) put('ALLOWED_EMAILS', emails);
if (session) put('SESSION_SECRET', session);

const now = secretNames();
const missing = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'SESSION_SECRET', 'ALLOWED_EMAILS'].filter((n) => !now.has(n));
console.log(missing.length ? '\nStill missing: ' + missing.join(', ') + '. Run `npm run setup` again to add them.'
  : '\nAll set! Open your game\'s address (https://nested.<your-subdomain>.workers.dev) and sign in with Google.');
