// Static checks: JS syntax, relative imports resolve, imported names are exported, icon names exist,
// and every route module is present. Run with `npm run check`.
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? (f === 'vendor' || f === 'node_modules' || f.startsWith('.') ? [] : walk(p)) : [p]; });
const files = [...walk(join(root, 'public')), ...walk(join(root, 'worker')), ...walk(join(root, 'functions'))].filter((f) => /\.(m?js)$/.test(f));
let problems = 0;
const fail = (f, msg) => { problems++; console.log(`✗ ${relative(root, f)}: ${msg}`); };

const exportsOf = new Map();
const namesExported = (src) => {
  const out = new Set();
  for (const m of src.matchAll(/export\s+(?:async\s+)?(?:function\*?|const|let|class)\s+([A-Za-z_$][\w$]*)/g)) out.add(m[1]);
  for (const m of src.matchAll(/export\s*\{([^}]+)\}/g)) m[1].split(',').forEach((x) => out.add(x.trim().split(/\s+as\s+/).pop()));
  if (/export\s+default/.test(src)) out.add('default');
  return out;
};

for (const f of files) {
  try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); } catch (e) { fail(f, `syntax error\n${String(e.stderr).split('\n').slice(0, 5).join('\n')}`); continue; }
  const src = readFileSync(f, 'utf8');
  for (const m of src.matchAll(/import\s+(?:([\w$]+)\s*,?\s*)?(?:\{([^}]*)\}|\*\s+as\s+[\w$]+)?\s*from\s*'(\.[^']+)'/g)) {
    const target = resolve(dirname(f), m[3]);
    if (!existsSync(target)) { fail(f, `missing import ${m[3]}`); continue; }
    if (!exportsOf.has(target)) exportsOf.set(target, namesExported(readFileSync(target, 'utf8')));
    const have = exportsOf.get(target);
    if (m[1] && !have.has('default')) fail(f, `${m[3]} has no default export`);
    (m[2] || '').split(',').map((x) => x.trim().split(/\s+as\s+/)[0]).filter(Boolean).forEach((n) => { if (!have.has(n)) fail(f, `${m[3]} does not export "${n}"`); });
  }
  for (const m of src.matchAll(/import\(`\.\/(site|admin)\/\$\{name\}\.js`\)/g)) void m;
}

// Route modules
const main = readFileSync(join(root, 'public/src/main.js'), 'utf8');
for (const m of main.matchAll(/(site|admin|portal)\('([\w-]+)'\)/g)) {
  const p = join(root, 'public/src', m[1], `${m[2]}.js`);
  if (!existsSync(p)) fail(join(root, 'public/src/main.js'), `route module ${m[1]}/${m[2]}.js is missing`);
}

// Icon names used as icon('name')
const icons = new Set([...readFileSync(join(root, 'public/src/core/icon-data.js'), 'utf8').matchAll(/^ "([a-z0-9-]+)"/gm)].map((m) => m[1]));
[...readFileSync(join(root, 'public/src/core/icon-extra.js'), 'utf8').matchAll(/^\s+'?([a-z0-9-]+)'?:/gm)].forEach((m) => icons.add(m[1]));
const defaults = readFileSync(join(root, 'public/src/config/estate.js'), 'utf8');
for (const f of files.filter((x) => x.includes(join('public', 'src')))) {
  const src = readFileSync(f, 'utf8');
  for (const m of src.matchAll(/icon\('([a-z0-9-]+)'\)/g)) if (!icons.has(m[1])) fail(f, `unknown icon "${m[1]}"`);
}
for (const m of defaults.matchAll(/icon: '([a-z0-9-]+)'/g)) if (!icons.has(m[1])) fail(join(root, 'public/src/config/estate.js'), `unknown icon "${m[1]}"`);

console.log(problems ? `\n${problems} problem(s) found in ${files.length} files.` : `✓ ${files.length} files: syntax, imports, routes and icons all OK.`);
process.exit(problems ? 1 : 0);
