// Makes a saved valley for tests/fixtures: a bot plays a version of the game for some days and the save is kept.
// The quick tests then check that every saved valley in tests/fixtures still loads and plays in the current
// version — so a change can never quietly break the saves people already have.
//
//   node tests/make-fixture.mjs                 the last commit, 7 days of honest play
//   node tests/make-fixture.mjs 8e2ef3f --days 14 --rich
//   node tests/make-fixture.mjs --worktree      the files as they are now (not yet committed)
//
//   --rich   the bot also gets materials, coins and blueprints, for a valley full of nests in every stage
//
// Add one whenever a version with a changed save format is released, and commit the file.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { loadSim, ROOT, gitReader } from './helpers/sim.mjs';
import { saveFormat } from './helpers/check.mjs';
import { makeBot } from './helpers/bot.mjs';

const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const opt = (f, d) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : d; };
const worktree = flag('--worktree');
const rev = worktree ? null : (args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1] === '--days')) || 'HEAD');
const days = +opt('--days', 7), rich = flag('--rich');

const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' }).trim();
const short = worktree ? 'worktree' : git('rev-parse', '--short', rev);
const date = worktree ? new Date().toISOString().slice(0, 10) : git('show', '-s', '--format=%ad', '--date=short', rev);

const sim = worktree ? loadSim({ seed: 5 }) : loadSim({ seed: 5, rev });
const w = sim.get('World').create('Fixture ' + short, 2024);
const bot = makeBot(sim, w, { token: 'fixture-player', name: 'Wren', seed: 11, cheat: rich });
for (let d = 0; d < days; d++) bot.day();
// into the next morning: most saves are made during the day, with birds about and nests busy
for (let i = 0; i < 4 * 60; i++) w.tick(w.msPerMin || sim.get('MS_PER_MIN'));
bot.gather(6);
if (sim.errors.length) { console.error('The game logged errors while playing:\n' + sim.errors.join('\n')); process.exit(1); }

const save = JSON.parse(JSON.stringify(w.serialize()));
const fixture = {
  made: {
    rev: short, date, commit: worktree ? '(not committed)' : git('show', '-s', '--format=%s', rev), days, rich,
    player: { token: 'fixture-player', name: 'Wren' },
    format: saveFormat(worktree ? fs.readFileSync(path.join(ROOT, 'js/sim/world.js'), 'utf8') : gitReader(rev)('js/sim/world.js')),
  },
  save,
};
const name = `${date}-${short}-${rich ? 'rich' : 'honest'}-${days}d.json.gz`;
fs.mkdirSync(path.join(ROOT, 'tests/fixtures'), { recursive: true });
const out = path.join(ROOT, 'tests/fixtures', name);
fs.writeFileSync(out, zlib.gzipSync(JSON.stringify(fixture), { level: 9 }));
const nests = [...w.objs.values()].filter((o) => o.type === 'nest');
console.log(`Wrote ${path.relative(ROOT, out)} (${(fs.statSync(out).size / 1024).toFixed(1)} KB): ${days} days, ${nests.length} nests, ` +
  `${Object.values(w.journal).filter((j) => j.n > 0).length} species nested, ${w.coins} coins`);
