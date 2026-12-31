/* Stamp the shared head tags, header and footer into every page, and write
   sitemap.xml.

     node scripts/build-chrome.mjs           rewrite the pages
     node scripts/build-chrome.mjs --check   change nothing, fail if any page
                                             is out of date

   Sources: partials/head.html, header.html, footer.html, menu.json and
   programs.json.
   Each page carries marker pairs, and only what sits between them changes:

     <!-- site:head --> ... <!-- /site:head -->
     <!-- site:header --> ... <!-- /site:header -->
     <!-- site:footer --> ... <!-- /site:footer -->
     <!-- site:program --> ... <!-- /site:program -->   pages in programs.json

   Every link is written relative to the page, so the site works both on a
   preview path such as /ics/ and at the root of the domain. */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://www.icscanada.edu/';
const SKIP = new Set(['.git', '.github', 'node_modules', 'partials', 'templates', 'scripts', 'assets', 'css', 'js']);
const check = process.argv.includes('--check');

const partial = (name) => readFileSync(join(ROOT, 'partials', name), 'utf8').trimEnd();
const HEAD = partial('head.html');
const HEADER = partial('header.html');
const FOOTER = partial('footer.html');
const MENU = JSON.parse(partial('menu.json'));
const PROGRAMS = JSON.parse(partial('programs.json'));

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

function pages(dir = ROOT) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.isDirectory()) return SKIP.has(e.name) ? [] : pages(join(dir, e.name));
    return e.name.endsWith('.html') ? [join(dir, e.name)] : [];
  }).sort();
}

/* about/our-story.html is served at /about/our-story, and
   research/index.html at /research/. */
function routeOf(file) {
  const rel = relative(ROOT, file).split(sep).join('/');
  return '/' + rel.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, '');
}

const isLocal = (href) => href && href.startsWith('/');

/* A menu item can be a group with items of its own. */
const flat = (items = []) => items.flatMap((i) => (i.items ? [...(i.href ? [i] : []), ...flat(i.items)] : [i]));

/* The section a page belongs to: the menu section that lists it, else the
   one whose landing page shares its first folder. */
function sectionOf(route) {
  if (PROGRAMS.some((p) => p.pages.includes(route))) return MENU.find((m) => m.href === '/academics/');
  return MENU.find((m) => m.href === route || flat(m.items).some((i) => i.href === route))
    || MENU.find((m) => isLocal(m.href) && route.startsWith(m.href));
}

function menus(route, root) {
  const section = sectionOf(route);
  const url = (href) => (isLocal(href) ? (root + href.slice(1)) || './' : href);
  const link = (item, cls) => {
    const current = item.href === route ? ' aria-current="page"' : item === section ? ' aria-current="true"' : '';
    return `<a class="${cls}" href="${esc(url(item.href))}"${current}>${esc(item.label)}</a>`;
  };
  const heading = (g, cls) => (g.href ? link(g, cls) : `<span class="${cls}">${esc(g.label)}</span>`);

  /* A section with groups opens a panel with one column per group. Lists in
     the right half of the bar line up with their section's right edge. */
  const panel = (m, id, end) => {
    const list = (items, pad) => items.map((i) => `${pad}<li>${link(i, 'ics-dropdown__link')}</li>`).join('\n');
    if (!m.items.some((i) => i.items)) return `          <ul class="ics-dropdown${end}" id="${id}">\n${list(m.items, '            ')}\n          </ul>`;
    const cols = m.items.map((g) => `            <div class="ics-dropdown__col">${heading(g, 'ics-dropdown__group')}\n              <ul>\n${list(g.items, '                ')}\n              </ul>\n            </div>`).join('\n');
    return `          <div class="ics-dropdown ics-dropdown--panel" id="${id}">\n${cols}\n          </div>`;
  };

  const desktop = MENU.map((m, n) => {
    const id = `nav-${n + 1}`;
    const active = m === section ? ' ics-nav__item--active' : '';
    if (!m.items) return `        <li class="ics-nav__item${active}">${link(m, 'ics-nav__link')}</li>`;
    const wide = m.items.some((i) => i.items) ? ' ics-nav__item--panel' : '';
    const caret = '<span class="ics-nav__caret" aria-hidden="true"></span>';
    const top = m.href
      ? `${link(m, 'ics-nav__link')}<button class="ics-nav__toggle" type="button" aria-expanded="false" aria-controls="${id}" aria-label="${esc(m.label)} submenu">${caret}</button>`
      : `<button class="ics-nav__link ics-nav__toggle" type="button" aria-expanded="false" aria-controls="${id}">${esc(m.label)}${caret}</button>`;
    return `        <li class="ics-nav__item${wide}${active}">${top}\n${panel(m, id, n >= MENU.length / 2 ? ' ics-dropdown--end' : '')}\n        </li>`;
  }).join('\n');

  const sub = (i) => `      ${link(i, 'ics-mobile-menu__sublink')}`;
  const mobile = [`    ${link({ label: 'Home', href: '/' }, 'ics-mobile-menu__link')}`, ...MENU.map((m) => {
    if (!m.items) return `    ${link(m, 'ics-mobile-menu__link')}`;
    /* The section's own page comes first, unless the list already has it. */
    const own = m.href && !flat(m.items).some((i) => i.href === m.href) ? [{ label: `${m.label} overview`, href: m.href }] : [];
    const items = [...own.map(sub), ...m.items.map((i) => (i.items
      ? `      ${heading(i, 'ics-mobile-menu__heading')}\n${i.items.map(sub).join('\n')}`
      : sub(i)))].join('\n');
    return `    <details class="ics-mobile-menu__group"${m === section ? ' open' : ''}>\n      <summary class="ics-mobile-menu__link">${esc(m.label)}<span class="ics-nav__caret" aria-hidden="true"></span></summary>\n${items}\n    </details>`;
  })].join('\n');

  return { desktop, mobile };
}

/* The side navigation of a degree program. Under the current page it lists
   that page's own sections, read from their headings. A page that belongs to
   one program gets that program's navigation. A page that several programs
   link to gets one per program, each in a <template>; js/program-nav.js shows
   the one the reader came from, named by ?program= in the link. */
function programNav(route, root, html) {
  const src = `    <script src="${root}js/program-nav.js"></script>`;
  const own = PROGRAMS.find((p) => p.pages.includes(route));
  if (own) return `${programMenu(own, route, root, html)}\n${src}`;
  const sharing = PROGRAMS.filter((p) => p.groups.some((g) => g.items.some((i) => i.href === route)));
  if (!sharing.length) return '';
  return `${sharing.map((p) => `    <template data-program="${p.key}">\n${programMenu(p, route, root, html)}\n    </template>`).join('\n')}\n${src}`;
}

function programMenu(program, route, root, html) {
  const url = (href) => esc(isLocal(href)
    ? root + href.slice(1) + (program.pages.includes(href) ? '' : `?program=${program.key}`)
    : href);
  const sections = [...html.matchAll(/<section class="entry" id="([^"]+)">\s*(?:<div>)?<h2 class="entry__title">([\s\S]*?)<\/h2>/g)]
    .map(([, id, title]) => `              <li><a href="#${id}">${title.replace(/<[^>]+>/g, '').trim()}</a></li>`).join('\n');
  const item = (i) => {
    const here = i.href === route;
    const list = here && sections ? `\n            <ul class="program-nav__sections">\n${sections}\n            </ul>\n          ` : '';
    const out = isLocal(i.href) ? '' : '<span class="program-nav__out" aria-hidden="true">↗</span>';
    return `          <li><a href="${url(i.href)}"${here ? ' aria-current="page"' : ''}>${esc(i.label)}${out}</a>${list}</li>`;
  };
  const groups = program.groups.map((g) => `        <p class="program-nav__label">${esc(g.label)}</p>\n        <ul>\n${g.items.map(item).join('\n')}\n        </ul>`).join('\n');
  const { apply } = program;
  const applyTo = esc(isLocal(apply.href) ? root + apply.href.slice(1) : apply.href);
  return `    <nav class="program-nav" aria-label="${esc(program.name)}">
      <details open>
        <summary>In the ${esc(program.name)}</summary>
${groups}
        <a class="btn btn-accent program-nav__apply" href="${applyTo}">${esc(apply.label)}${apply.note ? ` (${esc(apply.note)})` : ''}</a>
      </details>
    </nav>`;
}

/* The Content-Security-Policy: what a page may load and connect to. Anything
   not named here is blocked by the browser. A page that needs another service
   gets its own entry in PAGE_SOURCES. Inline scripts are allowed by the hash
   of their text, so run this script after editing one. */
const GOOGLE_SCRIPT = ['https://script.google.com', 'https://script.googleusercontent.com'];
/* PayPal's published list for its v5 buttons. It asks for inline scripts too. */
const PAYPAL = ['https://*.paypal.com', 'https://*.paypalobjects.com', 'https://*.venmo.com'];
const PAGE_SOURCES = {
  '/about/become-a-member': { connect: ['https://docs.google.com'] },
  '/academics/reference': { connect: GOOGLE_SCRIPT },
  '/academics/payments': { connect: GOOGLE_SCRIPT, paypal: true },
  '/admissions/maphd-application-form': { connect: GOOGLE_SCRIPT, paypal: true },
};
const FRAMES = ['https://calendar.google.com', 'https://www.youtube-nocookie.com', 'https://www.podbean.com'];

function policy(route, html) {
  const { connect = [], paypal = false } = PAGE_SOURCES[route] || {};
  const pay = paypal ? PAYPAL : [];
  const inline = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)]
    .filter(([, attrs, text]) => text.trim() && !/\bsrc=|ld\+json/.test(attrs))
    .map(([, , text]) => `'sha256-${createHash('sha256').update(text.replace(/\r\n?/g, '\n')).digest('base64')}'`);
  return [
    ["default-src 'self'"],
    ["script-src 'self'", ...pay, ...(paypal ? ["'unsafe-inline'"] : new Set(inline))],
    ["style-src 'self' 'unsafe-inline'", ...pay],
    ["img-src 'self' data:", ...pay],
    ["connect-src 'self'", ...connect, ...pay],
    ['frame-src', ...FRAMES, ...pay],
    ["form-action 'self'", ...pay],
    ["object-src 'none'"],
    ["base-uri 'self'"],
  ].map((d) => d.join(' ')).join('; ');
}

function fill(html, name, content) {
  const re = new RegExp(`(<!-- site:${name} -->)[\\s\\S]*?(<!-- /site:${name} -->)`);
  return html.replace(re, (_, a, b) => `${a}\n${content}\n${b}`);
}

const year = String(new Date().getFullYear());
const stale = [];
const urls = [];

function write(file, next) {
  if (existsSync(file) && readFileSync(file, 'utf8') === next) return;
  stale.push(relative(ROOT, file));
  if (!check) writeFileSync(file, next);
}

for (const file of pages()) {
  const html = readFileSync(file, 'utf8');
  const route = routeOf(file);
  /* 404.html is shown at any depth, so it sets its own <base>. */
  const depth = relative(ROOT, file).split(sep).length - 1;
  const root = '../'.repeat(depth);
  const menu = menus(route, root);
  /* A stamped year is kept until the page changes for another reason, so a
     new year alone never fails the check. */
  const kept = html.match(/&copy; (\d{4}) Institute/);
  const put = (t) => t
    .replaceAll('{{menu-desktop}}', () => menu.desktop)
    .replaceAll('{{menu-mobile}}', () => menu.mobile)
    .replaceAll('{{home}}', root || './')
    .replaceAll('{{root}}', root)
    .replaceAll('{{year}}', check && kept ? kept[1] : year);

  let next = fill(html, 'head', put(HEAD));
  next = fill(next, 'header', put(HEADER));
  next = fill(next, 'footer', put(FOOTER));
  next = fill(next, 'program', programNav(route, root, html));
  next = next.replace('{{csp}}', () => policy(route, next));
  if (next !== html) write(file, next);

  const canonical = html.match(/<link rel="canonical" href="([^"]+)"/);
  const hidden = /<meta name="robots" content="[^"]*noindex/.test(html);
  const forward = html.includes('http-equiv="refresh"');
  if (canonical && canonical[1].startsWith(SITE) && !hidden && !forward) urls.push(canonical[1]);
}

write(join(ROOT, 'sitemap.xml'),
  '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
  + [...new Set(urls)].sort().map((u) => `  <url><loc>${esc(u)}</loc></url>`).join('\n')
  + '\n</urlset>\n');

if (check && stale.length) {
  console.error(`Out of date, run "node scripts/build-chrome.mjs":\n  ${stale.join('\n  ')}`);
  process.exit(1);
}
console.log(stale.length ? `Updated ${stale.length} file(s).` : 'Everything is up to date.');
