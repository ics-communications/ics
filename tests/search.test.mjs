/* Browser test for the site search, run on a copy of the site served both at
   the root and under /ics/. Needs Playwright.

     node tests/search.test.mjs [site folder]                                */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); }
catch { ({ chromium } = require(path.join(process.env.NODE_PATH || '', 'playwright'))); }

const root = path.resolve(process.argv[2] || '.');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const isFile = async f => (await stat(f).catch(() => null))?.isFile();
// Resolves addresses the way GitHub Pages does.
const server = createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.startsWith('/ics/')) p = p.slice(4);
  const f = path.join(root, p);
  for (const c of [f, f + '.html', path.join(f, 'index.html')]) {
    if (await isFile(c)) {
      res.writeHead(200, { 'content-type': types[path.extname(c)] || 'application/octet-stream' });
      return res.end(await readFile(c));
    }
  }
  res.writeHead(404); res.end('missing');
});
await new Promise(r => server.listen(0, r));
const base = `http://localhost:${server.address().port}`;

let failed = 0;
const ok = (name, pass, got) => { if (!pass) failed++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${pass ? '' : ' -> ' + JSON.stringify(got)}`); };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
await ctx.route(u => u.hostname !== 'localhost', r => r.abort());
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const settled = () => page.waitForFunction(() => { const s = document.querySelector('.search-status'); return s && s.textContent && !/^Searching/.test(s.textContent); });
const hrefs = () => page.$$eval('.search-hit__link', a => a.map(x => x.href));

// Words, and the address that should come first. Pages not built yet are skipped.
const index = JSON.parse(await readFile(path.join(root, 'search/search-index.json'), 'utf8')).pages;
const has = u => index.some(p => p.u === u);
const cases = [
  ['tuition', 'admissions/tuition-fees'], ['how much does it cost', 'admissions/tuition-fees'],
  ['phd', 'academics/phd-program/', 'academics/phd-program', 'academics/apply-ma-phd', 'admissions/maphd-application-form'],
  ['Ph.D.', 'academics/phd-program/', 'academics/phd-program', 'academics/apply-ma-phd', 'admissions/maphd-application-form'],
  ['calendar', 'academics/academic-calendar'], ['calender', 'academics/academic-calendar'],
  ['timetable', 'academics/course-timetable'], ['financial aid', 'admissions/financial-aid'],
  ['privacy', 'about/privacy-policy'], ['jobs', 'about/employment-opportunities'],
  ['staff', 'about/administrative-staff'], ['handbook', 'admissions/junior-member-handbook', 'academics/junior-member-handbook'],
  ['leave of absence', 'admissions/junior-member-handbook', 'academics/junior-member-handbook'],
  ['MA', 'academics/master-of-arts-in-philosophy', 'admissions/maphd-application-form'], ['transcript', 'academics/transcript-request'],
  ['our story', 'about/our-story'], ['annual report', 'about/annual-reports'], ['podcast', 'critical-faith-podcast'],
  ['donate', 'https://donate.icscanada.edu/'], ['library', 'https://library.icscanada.edu/'],
];
for (const prefix of ['/', '/ics/']) {
  for (const [q, ...want] of prefix === '/' ? cases : cases.slice(0, 6)) {
    const there = want.filter(has).map(u => (/^https?:/.test(u) ? u : base + prefix + u));
    if (!there.length) { console.log(`skip ${q}: ${want[0]} is not on the site yet`); continue; }
    await page.goto(`${base}${prefix}search/?q=${encodeURIComponent(q)}`);
    await settled();
    const got = await hrefs();
    ok(`${prefix} "${q}" finds ${want.find(has)}`, there.includes(got[0]), got.slice(0, 4));
  }
}

// Every address in the index opens, and every section address exists on its page.
let missing = [];
for (const p of index.filter(p => !p.x)) {
  const r = await ctx.request.get(`${base}/ics/${p.u}`);
  const html = r.ok() ? await r.text() : '';
  if (!r.ok()) missing.push(p.u);
  for (const s of p.s) if (s[1] && !html.includes(`id="${s[1]}"`)) missing.push(`${p.u}#${s[1]}`);
}
ok('every indexed address opens', !missing.length, missing);

await page.goto(`${base}/search/?q=zzqqxx`);
await settled();
ok('no match says so', /^Nothing matches/.test(await page.textContent('.search-status')));
await page.goto(`${base}/search/?q=${encodeURIComponent('<img src=x onerror=alert(1)>')}`);
await settled();
ok('typed markup is shown as text', !(await page.$('main img')));

// The dialog, by keyboard alone, on a desktop and a phone. If the header has
// no search link yet, add one.
for (const [label, size] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 375, height: 667 }]]) {
  await page.setViewportSize(size);
  await page.goto(`${base}/ics/academics/academic-calendar`);
  const link = page.locator('a[data-site-search]:visible').first();
  if (!(await link.count())) {
    await page.evaluate(() => document.body.insertAdjacentHTML('afterbegin', '<p style="background:#000"><a class="site-search-open" data-site-search href="../search/">Search</a></p>'));
  }
  await link.focus();
  await page.keyboard.press('Enter');
  ok(`${label}: Enter opens the dialog with the cursor in the box`, await page.evaluate(() => document.querySelector('.search-dialog')?.open && document.activeElement.type === 'search'));
  await page.keyboard.type('privacy');
  await settled();
  await page.keyboard.press('ArrowDown');
  ok(`${label}: Down moves to the first result`, await page.evaluate(() => document.activeElement.className === 'search-hit__link'));
  await page.keyboard.press('ArrowUp');
  ok(`${label}: Up returns to the box`, await page.evaluate(() => document.activeElement.type === 'search'));
  ok(`${label}: nothing runs off the side`, await page.evaluate(() => { const d = document.querySelector('.search-dialog'); return d.scrollWidth <= d.clientWidth; }));
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/dialog-${label}.png` });
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForURL('**/about/privacy-policy');
  ok(`${label}: Enter opens the result under the preview path`, page.url() === `${base}/ics/about/privacy-policy`, page.url());
  await page.goBack();
  await page.goto(`${base}/ics/search/?q=calendar`);
  await settled();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/page-${label}.png` });
}
await page.goto(`${base}/ics/academics/academic-calendar`);
if (!(await page.locator('a[data-site-search]:visible').count())) await page.evaluate(() => document.body.insertAdjacentHTML('afterbegin', '<a data-site-search href="../search/">Search</a>'));
await page.locator('a[data-site-search]:visible').first().click();
await page.keyboard.press('Escape');
ok('Escape closes it and returns to the link', await page.evaluate(() => !document.querySelector('.search-dialog').open && document.activeElement.hasAttribute('data-site-search')));
const burger = page.locator('.ics-burger');
if (await burger.count()) {
  await burger.click();
  await page.locator('.ics-mobile-menu a[data-site-search]').click();
  await page.keyboard.type('privacy');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);                 // focus returns just after the close
  ok('from the phone menu, one Escape closes search and returns to the header', await page.evaluate(() => !document.querySelector('.search-dialog').open
    && document.activeElement.closest('.ics-header') !== null && document.activeElement.hasAttribute('data-site-search')));
}
ok('no script errors', !errors.length, errors);

await browser.close();
server.close();
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
