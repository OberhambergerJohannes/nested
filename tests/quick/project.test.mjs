// The project fits together: every script is loaded (in the right order), everything compiles, the single-file
// version is up to date, and nothing secret can be committed by accident.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync, spawnSync } from 'node:child_process';
import { ROOT, scriptList } from '../helpers/sim.mjs';

const walk = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name).split(path.sep).join('/')]));
const jsFiles = walk('js').filter((f) => f.endsWith('.js')).sort();
const GROUPS = ['js/core/', 'js/data/', 'js/sim/', 'js/art/', 'js/client/', 'js/net/', 'js/main.js'];
const group = (src) => GROUPS.findIndex((g) => src.startsWith(g));

describe('scripts', () => {
  const scripts = scriptList();

  test('index.html loads every game script once, and only scripts that exist', () => {
    assert.deepEqual(scripts.filter((s, i) => scripts.indexOf(s) !== i), [], 'loaded twice');
    assert.deepEqual(scripts.filter((s) => !fs.existsSync(path.join(ROOT, s))), [], 'missing files');
    assert.deepEqual(jsFiles.filter((f) => !scripts.includes(f)), [], 'files in js/ that index.html never loads (add a <script> tag)');
  });

  test('index.html loads them in layer order: core, data, sim, art, client, net, main', () => {
    const order = scripts.map(group);
    assert.ok(order.every((g) => g >= 0), 'a script outside the known folders: ' + scripts.filter((s) => group(s) < 0));
    const wrong = scripts.filter((s, i) => i > 0 && order[i] < order[i - 1]);
    assert.deepEqual(wrong, [], 'scripts loaded before a layer they depend on');
    assert.equal(scripts.at(-1), 'js/main.js', 'js/main.js must come last: it starts the game');
  });

  for (const page of ['tools/speciestest.html', 'tools/artsheets.html']) {
    test(page + ' loads existing scripts in the same order as index.html', () => {
      const own = scriptList(page).map((s) => path.posix.normalize(path.posix.join('tools', s)));
      assert.deepEqual(own.filter((s) => !fs.existsSync(path.join(ROOT, s))), [], 'missing files');
      const pos = own.map((s) => scripts.indexOf(s));
      assert.ok(pos.every((p) => p >= 0), 'loads a script index.html does not: ' + own.filter((s, i) => pos[i] < 0));
      assert.ok(pos.every((p, i) => i === 0 || p > pos[i - 1]), 'scripts in a different order than index.html');
    });
  }

  test('every script compiles (no syntax errors)', () => {
    const bad = [];
    for (const f of jsFiles) {
      try { new vm.Script(fs.readFileSync(path.join(ROOT, f), 'utf8'), { filename: f }); } catch (e) { bad.push(f + ': ' + e.message); }
    }
    // the server code: the online worker (an ES module), its build and setup scripts
    for (const f of [...walk('cloud/src'), 'cloud/build.mjs', 'cloud/setup.mjs'].filter((x) => /\.m?js$/.test(x))) {
      const r = spawnSync(process.execPath, ['--check', path.join(ROOT, f)], { encoding: 'utf8' });
      if (r.status !== 0) bad.push(f + ': ' + r.stderr.split('\n').find((l) => /Error/.test(l)));
    }
    assert.deepEqual(bad, []);
  });

  test('every script can be loaded into the one shared scope of the bundle (no duplicate top-level names)', () => {
    // dist/nested.html and the online version put all scripts into one <script>: a name declared twice breaks it
    const seen = new Map(), dup = [];
    for (const f of scripts) {
      const code = fs.readFileSync(path.join(ROOT, f), 'utf8');
      for (const m of code.matchAll(/^(?:const|let|class|function)\s+([A-Za-z_$][\w$]*)/gm)) {
        if (seen.has(m[1])) dup.push(m[1] + ' in ' + f + ' and ' + seen.get(m[1]));
        else seen.set(m[1], f);
      }
    }
    assert.deepEqual(dup, []);
  });

  test('no leftover debugger statements', () => {
    const bad = jsFiles.filter((f) => /^\s*debugger\s*;?\s*$/m.test(fs.readFileSync(path.join(ROOT, f), 'utf8')));
    assert.deepEqual(bad, []);
  });
});

describe('builds', () => {
  test('dist/nested.html is up to date with the code (run "python3 build.py" after changing the game)', () => {
    const r = spawnSync('python3', [path.join(ROOT, 'build.py'), '--check'], { encoding: 'utf8' });
    assert.ok(!r.error, 'python3 is needed for this check: ' + (r.error && r.error.message));
    assert.equal(r.status, 0, (r.stdout + r.stderr).trim());
  });

  test('the online bundle includes every script (cloud/build.mjs reads the same list)', () => {
    const src = fs.readFileSync(path.join(ROOT, 'cloud/build.mjs'), 'utf8');
    assert.match(src, /readFileSync\(join\(ROOT, 'index\.html'\)/, 'cloud/build.mjs should take its script list from index.html');
    assert.ok(scriptList().includes('js/net/cloud.js'), 'index.html must load js/net/cloud.js (the online mode)');
  });
});

describe('safety', () => {
  const inGit = spawnSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: ROOT, encoding: 'utf8' }).stdout.trim() === 'true';

  test('secrets, local saves and installed packages are never committed', { skip: !inGit && 'not a git checkout' }, () => {
    for (const p of ['cloud/.dev.vars', 'cloud/.wrangler/state', 'cloud/node_modules/x', 'node_modules/x', 'cloud/public/index.html', '.devtmp/x']) {
      const r = spawnSync('git', ['check-ignore', '-q', p], { cwd: ROOT });
      assert.equal(r.status, 0, p + ' must be listed in a .gitignore');
    }
    const tracked = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' }).split('\n');
    assert.deepEqual(tracked.filter((f) => /(^|\/)\.dev\.vars$|(^|\/)\.env$/.test(f)), [], 'secret files are tracked by git');
  });

  test('no Google client secret or session secret is written into the code', () => {
    const files = [...jsFiles, ...walk('cloud').filter((f) => /\.(m?js|toml|json)$/.test(f) && !f.includes('node_modules') && !f.includes('/public/') && !f.includes('.wrangler'))];
    const bad = files.filter((f) => /GOCSPX-[\w-]{10,}|SESSION_SECRET\s*[=:]\s*['"][^'"]{8,}['"]/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')));
    assert.deepEqual(bad, []);
  });
});
