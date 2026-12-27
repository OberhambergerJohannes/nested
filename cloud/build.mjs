// Builds public/: the game as one self-contained HTML file (like ../build.py) with cloud mode switched on.
// Wrangler runs this automatically before `wrangler dev` and `wrangler deploy`.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const OUT = join(HERE, 'public');

const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]);
if (!scripts.includes('js/net/cloud.js')) throw new Error('index.html does not load js/net/cloud.js');
const parts = scripts.map((src) => '// ---- ' + src + ' ----\n' + readFileSync(join(ROOT, src), 'utf8').replace(/^'use strict';\s*/, ''));
const bundle = ("'use strict';\nwindow.NESTED_CLOUD = true;\n" + parts.join('\n')).replace(/<\/script/g, '<\\/script');
const first = html.indexOf('<script src=');
const last = html.lastIndexOf('</script>') + '</script>'.length;
const out = (html.slice(0, first) + '<script>\n' + bundle + '\n</script>' + html.slice(last))
  .replace(/\n<!-- (core|simulation|generated|client)[^>]*-->/g, '');

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'index.html'), out);
writeFileSync(join(OUT, '_headers'), '/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: same-origin\n');
console.log('Built public/index.html (%d KB, %d scripts)', Math.round(out.length / 1024), scripts.length);
