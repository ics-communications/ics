/* Check every link, image, script and stylesheet that points inside the site,
   including #anchors.

     node scripts/check-links.mjs

   Addresses in scripts/pending-pages.txt are pages still being built: they
   are listed, not failed. Remove a line once its page exists. */
import { readFileSync, existsSync, statSync, readdirSync } from 'node:fs';
import { join, dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['.git', '.github', 'node_modules', 'partials', 'templates']);
const pending = new Set(readFileSync(join(ROOT, 'scripts/pending-pages.txt'), 'utf8')
  .split('\n').map((l) => l.trim().replace(/\/$/, '')).filter((l) => l && !l.startsWith('#')));

function files(dir, ext) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory()
    ? (SKIP.has(e.name) ? [] : files(join(dir, e.name), ext))
    : e.name.endsWith(ext) ? [join(dir, e.name)] : []));
}
const isFile = (p) => existsSync(p) && statSync(p).isFile();
const ids = new Map();
function idsOf(file) {
  if (!ids.has(file)) ids.set(file, new Set([...readFileSync(file, 'utf8').matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])));
  return ids.get(file);
}

const broken = [];
const waiting = new Set();
let count = 0;

function check(file, raw) {
  const url = raw.replace(/&amp;/g, '&').trim();
  if (!url || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(url)) return;
  count += 1;
  const from = relative(ROOT, file);
  if (url.startsWith('/')) { broken.push(`${from}: ${url} starts with /, so it breaks on a preview path`); return; }
  const [path, hash] = url.split('#');
  const clean = decodeURIComponent(path.split('?')[0]);
  const target = clean ? resolve(dirname(file), clean) : file;
  const hit = [target, `${target}.html`, join(target, 'index.html')].find(isFile);
  if (!hit) {
    const route = '/' + relative(ROOT, target).split(sep).join('/');
    if (pending.has(route)) waiting.add(route); else broken.push(`${from}: ${url}`);
  } else if (hash && hit.endsWith('.html') && !idsOf(hit).has(decodeURIComponent(hash))) {
    broken.push(`${from}: ${url} (no such anchor)`);
  }
}

for (const file of files(ROOT, '.html')) {
  const html = readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->|<script>[\s\S]*?<\/script>/g, '');
  for (const m of html.matchAll(/\s(?:href|src|poster)="([^"]*)"/g)) check(file, m[1]);
  for (const m of html.matchAll(/\ssrcset="([^"]*)"/g)) m[1].split(',').forEach((s) => check(file, s.trim().split(/\s+/)[0]));
}
for (const file of files(join(ROOT, 'css'), '.css')) {
  for (const m of readFileSync(file, 'utf8').matchAll(/url\(["']?([^"')]+)["']?\)/g)) check(file, m[1]);
}

if (waiting.size) console.log(`Waiting on ${waiting.size} page(s) still being built:\n  ${[...waiting].sort().join('\n  ')}`);
if (broken.length) {
  console.error(`${broken.length} broken link(s):\n  ${broken.join('\n  ')}`);
  process.exit(1);
}
console.log(`${count} internal links checked, none broken.`);
