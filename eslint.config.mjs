// ESLint for Nested:  npm run lint
//
// The game's scripts (js/) are classic scripts that share one global scope: index.html loads them one after the
// other, and the builds put them all into one <script>. So each one may use whatever the others declare at their
// top level. Those names are read from the scripts themselves (in index.html's order), so nothing here needs
// updating when a script or a name is added.
import fs from 'node:fs';
import js from '@eslint/js';
import globals from 'globals';
import * as espree from 'espree';

const read = (file) => fs.readFileSync(new URL(file, import.meta.url), 'utf8');
const scripts = [...read('index.html').matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]);

// The names a script declares at its top level: functions, classes, and const/let/var (destructured ones too)
function topLevelNames(src) {
  const names = [];
  const add = (p) => {
    if (!p) return;
    if (p.type === 'Identifier') names.push(p.name);
    else if (p.type === 'ObjectPattern') p.properties.forEach((q) => add(q.type === 'RestElement' ? q.argument : q.value));
    else if (p.type === 'ArrayPattern') p.elements.forEach((q) => add(q && q.type === 'RestElement' ? q.argument : q));
    else if (p.type === 'AssignmentPattern') add(p.left);
  };
  for (const node of espree.parse(src, { ecmaVersion: 'latest', sourceType: 'script' }).body) {
    if (node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration') names.push(node.id.name);
    else if (node.type === 'VariableDeclaration') node.declarations.forEach((d) => add(d.id));
  }
  return names;
}
const gameGlobals = {};
for (const file of scripts) for (const name of topLevelNames(read(file))) gameGlobals[name] = 'writable';

const rules = {
  'no-unused-vars': ['error', { args: 'after-used', caughtErrors: 'none', ignoreRestSiblings: true }],
  'no-empty': ['error', { allowEmptyCatch: true }],
  'no-constant-condition': ['error', { checkLoops: false }],
  'no-unused-expressions': ['error', { allowShortCircuit: true, allowTernary: true }],
  'no-self-compare': 'error',
  'no-useless-return': 'error',
  'no-useless-concat': 'error',
  'no-useless-rename': 'error',
  'no-useless-computed-key': 'error',
  'no-unneeded-ternary': 'error',
  'no-lonely-if': 'error',
  'no-var': 'error',
  'prefer-const': ['error', { destructuring: 'all' }],
  'dot-notation': 'error',
  'array-callback-return': 'error',
  // what players type (names, chat) has its control characters taken out on purpose
  'no-control-regex': 'off',
};

export default [
  { ignores: ['dist/', 'cloud/public/', '**/node_modules/', '.devtmp/', 'assets/'] },
  js.configs.recommended,
  { rules },
  {
    // the game: each script sees the others' names (a script's own top-level names are its business)
    files: ['js/**/*.js'],
    languageOptions: { sourceType: 'script', globals: { ...globals.browser, ...gameGlobals } },
    rules: {
      'no-redeclare': ['error', { builtinGlobals: false }],
      'no-unused-vars': ['error', { vars: 'local', args: 'after-used', caughtErrors: 'none', ignoreRestSiblings: true }],
      // one name for one thing in a function (the tests mirror names on purpose: see page.evaluate)
      'no-shadow': ['error', { builtinGlobals: false, hoist: 'never' }],
    },
  },
  {
    // the tests run in Node, and send code into the game's page (page.evaluate), where the game's names and the
    // helpers the tests install (__show, __frames, __goto, __render) exist
    files: ['tests/**/*.mjs'],
    languageOptions: {
      sourceType: 'module',
      globals: { ...globals.node, ...globals.browser, ...gameGlobals, __show: 'readonly', __frames: 'readonly', __goto: 'readonly', __render: 'readonly' },
    },
  },
  {
    // the online version's Cloudflare Worker
    files: ['cloud/src/**/*.js'],
    languageOptions: { sourceType: 'module', globals: { ...globals.serviceworker, WebSocketPair: 'readonly', WebSocketRequestResponsePair: 'readonly' } },
  },
  {
    files: ['cloud/*.mjs', 'eslint.config.mjs'],
    languageOptions: { sourceType: 'module', globals: globals.node },
  },
];
