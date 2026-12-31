/* Check what search engines read on every page.

     node scripts/check-pages.mjs

   Each page needs: a title and a description that no other page uses; one
   official address (canonical) that matches where the page is; the same
   address in og:url; one h1; an alt on every image; and structured data that
   parses. Any fee on a program page must also be in the fee table.
   Forwarding pages and 404.html are left out. */
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['.git', '.github', 'node_modules', 'partials', 'templates', 'assets']);
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory()
  ? (SKIP.has(e.name) ? [] : walk(join(dir, e.name))) : e.name.endsWith('.html') ? [join(dir, e.name)] : []));

/* Program pages repeat a few amounts from the fee table. */
const FEES = readFileSync(join(ROOT, 'admissions/tuition-fees.html'), 'utf8');
const problems = [];
const seen = new Map();
let count = 0;

for (const file of walk(ROOT)) {
  const name = relative(ROOT, file).split(sep).join('/');
  const html = readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  if (html.includes('http-equiv="refresh"')) {
    if (/<meta name="robots"[^>]*noindex/.test(html)) problems.push(`${name}: forwards elsewhere, so it must not be noindex`);
    continue;
  }
  if (name === '404.html') continue;
  count += 1;
  const say = (m) => problems.push(`${name}: ${m}`);
  const get = (re) => (html.match(re) || [])[1];
  const url = 'https://www.icscanada.edu/' + name.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, '');

  const once = (kind, value) => {
    if (!value) return say(`no ${kind}`);
    const key = `${kind}:${value}`;
    if (seen.has(key)) say(`same ${kind} as ${seen.get(key)}`);
    seen.set(key, name);
  };
  once('title', get(/<title>([^<]+)<\/title>/));
  once('description', get(/<meta name="description" content="([^"]+)"/));

  /* Search results cut a title near 60 characters and a description near 160.
     The portal is left out: its titles are the titles of the works. */
  if (!name.startsWith('research/portal/') && !/<meta name="robots" content="[^"]*noindex/.test(html)) {
    const plain = (v = '') => v.replace(/&\w+;/g, '&').length;
    const [t, d] = [plain(get(/<title>([^<]+)<\/title>/)), plain(get(/<meta name="description" content="([^"]+)"/))];
    if (t > 75) say(`title is ${t} characters, keep it under 75`);
    if (d < 70 || d > 165) say(`description is ${d} characters, keep it between 70 and 165`);
  }

  const noindex = /<meta name="robots" content="[^"]*noindex/.test(html);
  const canonical = get(/<link rel="canonical" href="([^"]+)"/);
  if (canonical ? canonical !== url : !noindex) say(`canonical is ${canonical || 'missing'}, expected ${url}`);
  const og = get(/<meta property="og:url" content="([^"]+)"/);
  if (og ? og !== url : !noindex) say(`og:url is ${og || 'missing'}, expected ${url}`);

  if (/^academics\/(philosophy|phd-program|master-of)/.test(name)) {
    for (const [fee] of html.matchAll(/\$\d[\d,]*/g)) {
      if (!FEES.includes(fee)) say(`${fee} is not on the Tuition & Fees page`);
    }
  }

  const h1 = (html.match(/<h1[\s>]/g) || []).length;
  if (h1 !== 1) say(`${h1} h1 headings, expected 1`);
  for (const img of html.match(/<img\b[^>]*>/g) || []) if (!/\salt=/.test(img)) say(`image without alt: ${img.slice(0, 80)}`);
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try { JSON.parse(m[1]); } catch (e) { say(`structured data does not parse: ${e.message}`); }
  }
}

if (problems.length) {
  console.error(`${problems.length} problem(s):\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`${count} pages checked, no problems.`);
