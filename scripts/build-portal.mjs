/* Write the Research Portal: its list page and one page per work.

     node scripts/build-portal.mjs           write research/portal/
     node scripts/build-portal.mjs --check   change nothing, fail if out of date

   Source: partials/portal.json. To add a work, copy an entry there, put its
   picture in assets/images/research-portal/, then run this and
   node scripts/build-chrome.mjs, which fills in the header and footer.

   In an entry's text, a link to "@slug" goes to another work in the portal. */
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'research/portal');
const URL_BASE = 'https://www.icscanada.edu/research/portal/';
const LOGO = 'https://www.icscanada.edu/assets/logos/ics-logo.png';
const PICS = 'assets/images/research-portal/';
const check = process.argv.includes('--check');
const works = JSON.parse(readFileSync(join(ROOT, 'partials/portal.json'), 'utf8'));

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const and = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);
const img = (p, lazy) => `<img src="../../${PICS}${p.file}" alt="${esc(p.alt)}" width="${p.width}" height="${p.height}"${lazy ? ' loading="lazy"' : ''}>`;

/* What a work is to a search engine. Talks and events are described as pages
   only: portal.json has their year, and an Event needs its date. */
const KIND = { Book: 'Book', Chapter: 'Chapter', Article: 'Article', News: 'Article', Video: 'CreativeWork', Audio: 'CreativeWork' };

function head({ title, description, path, picture, work }) {
  /* Search results cut a title near 60 characters, so a long one gets the
     short form of our name. */
  const long = `${title} | Institute for Christian Studies`;
  const full = esc(long.length > 65 ? `${title} | ICS` : long);
  const url = URL_BASE + path;
  const crumbs = [['Research', 'https://www.icscanada.edu/research/'], ['Research Portal', URL_BASE]];
  if (path) crumbs.push([title, url]);
  const breadcrumb = {
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map(([name, item], n) => ({ '@type': 'ListItem', position: n + 1, name, item })),
  };
  const page = {
    '@type': work ? 'WebPage' : 'CollectionPage',
    '@id': `${url}#webpage`,
    url,
    name: title,
    description,
    isPartOf: { '@id': 'https://www.icscanada.edu/#website' },
    publisher: { '@id': 'https://www.icscanada.edu/#organization' },
    inLanguage: 'en-CA',
  };
  const kind = work && KIND[work.types.find((k) => KIND[k])];
  if (kind && !work.types.includes('Event')) {
    page.mainEntity = {
      '@type': kind,
      [kind === 'Article' ? 'headline' : 'name']: title,
      ...(work.year && { datePublished: String(work.year) }),
      /* The people named may be authors, editors or speakers. */
      ...(work.people.length && { contributor: work.people.map((name) => ({ '@type': 'Person', name })) }),
      ...(picture && { image: `https://www.icscanada.edu/${PICS}${picture.file}` }),
    };
  }
  const data = { '@context': 'https://schema.org', '@graph': [page, breadcrumb] };
  return `<!DOCTYPE html>
<html lang="en-CA">
<!-- Written by scripts/build-portal.mjs from partials/portal.json. Edit those, not this page. -->
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${full}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${url}">
<meta name="referrer" content="strict-origin-when-cross-origin">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Institute for Christian Studies">
<meta property="og:locale" content="en_CA">
<meta property="og:title" content="${full}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${picture ? `https://www.icscanada.edu/${PICS}${picture.file}` : LOGO}">
<script type="application/ld+json">
${JSON.stringify(data, null, 2).replace(/</g, '\\u003c')}
</script>
<!-- site:head --><!-- /site:head -->
<link rel="stylesheet" href="../../css/content.css">
<link rel="stylesheet" href="../../css/pages/research-portal.css">
</head>
<body>
<!-- site:header --><!-- /site:header -->
<main id="main">
`;
}

const foot = (script = '') => `</main>
<!-- site:footer --><!-- /site:footer -->
${script}</body>
</html>
`;

function workPage(w) {
  const [cover] = w.pictures;
  const body = w.body.map((b) => {
    if (typeof b === 'string') return b.replace(/href="@([^"]*)"/g, (_, s) => `href="${s || './'}"`);
    const p = w.pictures[b.picture];
    return `<figure class="figure">${img(p, true)}${b.caption ? `<figcaption>${b.caption}</figcaption>` : ''}</figure>`;
  }).join('\n          ');
  const videos = (w.videos || []).map((id) => `\n        <div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${esc(id)}" title="${esc(w.title)}" loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`).join('');
  const fact = (dt, dd) => `          <div><dt>${dt}</dt><dd>${dd}</dd></div>`;
  const facts = [
    fact('Kind', w.types.map((t) => `<a href="./?type=${t.toLowerCase()}">${t}</a>`).join(', ')),
    fact('Year', w.year),
    ...(w.people.length ? [fact('ICS people', w.people.map((p) => `<a href="./?person=${encodeURIComponent(p)}">${esc(p)}</a>`).join('<br>'))] : []),
  ].join('\n');
  return `${head({ ...w, work: w, path: w.slug, picture: cover })}
<section class="page-hero rp-hero">
  <div class="container">
    <p class="page-hero__trail"><a href="../">Research</a> / <a href="./">Research Portal</a></p>
    <h1 class="page-hero__title">${esc(w.title)}</h1>
  </div>
</section>

<section class="band">
  <div class="container">
    <div class="rp-work">
      <aside class="rp-work__side">${cover ? `\n        <figure class="rp-work__cover">${img(cover)}</figure>` : ''}
        <dl class="rp-facts">
${facts}
        </dl>
      </aside>
      <div class="rp-work__main">
        <div class="prose">
          ${body}
        </div>${videos}
        <p class="rp-back"><a class="text-link text-link--back" href="./">All works in the Research Portal</a></p>
      </div>
    </div>
  </div>
</section>
${foot()}`;
}

function listPage() {
  const types = ['Book', 'Article', 'Chapter', 'Event', 'Video', 'Audio', 'News'].filter((t) => works.some((w) => w.types.includes(t)));
  const plural = { Book: 'Books', Article: 'Articles', Chapter: 'Chapters', Event: 'Events', Video: 'Video', Audio: 'Audio', News: 'News' };
  const people = [...new Set(works.flatMap((w) => w.people))].sort((a, b) => a.split(' ').at(-1).localeCompare(b.split(' ').at(-1)));
  const items = works.map((w) => {
    const [cover] = w.pictures;
    return `      <li class="rp-item" data-types="${w.types.join(' ').toLowerCase()}" data-people="${esc(w.people.join('|'))}">
        <div class="rp-item__pic">${cover ? img({ ...cover, alt: '' }, true) : ''}</div>
        <div>
          <h2 class="rp-item__title"><a href="${w.slug}">${esc(w.title)}</a></h2>
          <p class="rp-item__meta">${[w.types[0], esc(and(w.people)), w.year].filter(Boolean).join(' &middot; ')}</p>
        </div>
      </li>`;
  }).join('\n');
  return `${head({ title: 'Research Portal', description: 'Books, articles, chapters, talks and events by ICS faculty and emeriti, to browse by kind, person or title.', path: '' })}
<section class="page-hero">
  <img class="page-hero__photo" src="../../assets/images/content/ics-door-59-st-george.jpg" alt="" width="1240" height="620">
  <div class="page-hero__veil"></div>
  <div class="container">
    <p class="page-hero__trail"><a href="../">Research</a></p>
    <h1 class="page-hero__title">Research Portal</h1>
  </div>
</section>

<section class="band">
  <div class="container">
    <div class="prose rp-intro">
      <p>ICS research activities inform policy-makers, educators, citizens and leaders. This is where we present and archive events and works by ICS faculty and emeriti. For a wider range of works, including MA and PhD theses, conference papers, essays and newsletter archives, visit our <a href="https://ir.icscanada.edu/">Institutional Repository</a>.</p>
    </div>

    <form class="rp-filter" id="rp-filter" role="search" aria-label="Filter the portal" hidden>
      <div class="rp-filter__kinds" role="group" aria-label="Kind">
        <button type="button" data-type="" aria-pressed="true">All</button>
${types.map((t) => `        <button type="button" data-type="${t.toLowerCase()}" aria-pressed="false">${plural[t]}</button>`).join('\n')}
      </div>
      <div class="rp-filter__row">
        <label>Title or word <input type="search" name="q" autocomplete="off"></label>
        <label>Person <select name="person"><option value="">Everyone</option>${people.map((p) => `<option>${esc(p)}</option>`).join('')}</select></label>
      </div>
    </form>
    <p class="rp-count" id="rp-count" role="status">${works.length} works</p>
    <ul class="rp-list" id="rp-list">
${items}
    </ul>
    <p class="rp-none" id="rp-none" hidden>Nothing matches. <button type="button" id="rp-reset">Show every work</button></p>
  </div>
</section>
${foot('<script src="../../js/research-portal.js" defer></script>\n')}`;
}

/* The header, footer and shared tags belong to build-chrome.mjs, so what it
   has already stamped into a page is kept. */
const MARK = /(<!-- site:(\w+) -->)[\s\S]*?(<!-- \/site:\2 -->)/g;
const stale = [];
function write(name, html) {
  const file = join(OUT, name);
  const old = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const kept = {};
  for (const m of old.matchAll(MARK)) kept[m[2]] = m[0];
  const next = html.replace(MARK, (all, a, key) => kept[key] || all);
  if (next === old) return;
  stale.push(name);
  if (!check) writeFileSync(file, next);
}

mkdirSync(OUT, { recursive: true });
write('index.html', listPage());
for (const w of works) write(`${w.slug}.html`, workPage(w));
const wanted = new Set(['index.html', ...works.map((w) => `${w.slug}.html`)]);
for (const f of readdirSync(OUT)) {
  if (!f.endsWith('.html') || wanted.has(f)) continue;
  stale.push(f);
  if (!check) unlinkSync(join(OUT, f));
}
if (check && stale.length) {
  console.error(`Out of date, run "node scripts/build-portal.mjs":\n  ${stale.join('\n  ')}`);
  process.exit(1);
}
console.log(stale.length ? `Wrote ${stale.length} portal page(s).` : 'The portal is up to date.');
