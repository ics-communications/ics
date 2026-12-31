/* Write a small forwarding page for each old address in forwards.json.

     node scripts/build-forwards.mjs

   GitHub Pages has no server redirects, so each one is a static page with an
   instant refresh and a plain link. Google reads that as a permanent redirect.
   Do not add noindex: it can stop the old address counting for the new one.
   "to" is a full address, or a path that
   starts with / for a page on this site. An address that also has pages under
   it needs "folder": true, which writes <address>/index.html. */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://www.icscanada.edu';
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const forwards = JSON.parse(readFileSync(join(ROOT, 'forwards.json'), 'utf8'));

for (const [from, { to, title, folder }] of Object.entries(forwards)) {
  const file = folder ? `${from}/index.html` : `${from}.html`;
  const up = '../'.repeat(file.split('/').length - 1);
  const href = to.startsWith('/') ? (up + to.slice(1)) || './' : to;
  const canonical = to.startsWith('/') ? SITE + to : to;
  mkdirSync(dirname(join(ROOT, file)), { recursive: true });
  writeFileSync(join(ROOT, file), `<!DOCTYPE html>
<html lang="en-CA">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} | Institute for Christian Studies</title>
<meta http-equiv="refresh" content="0; url=${esc(href)}">
<link rel="canonical" href="${esc(canonical)}">
</head>
<body>
<p>This page has moved: <a href="${esc(href)}">${esc(title)}</a></p>
</body>
</html>
`);
}
console.log(`Wrote ${Object.keys(forwards).length} forwarding page(s).`);
