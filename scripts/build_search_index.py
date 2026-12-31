#!/usr/bin/env python3
"""Build search/search-index.json from the site's own pages.

    python3 scripts/build_search_index.py            write the index
    python3 scripts/build_search_index.py --check    exit 1 if it is out of date
    python3 scripts/build_search_index.py --root DIR --out FILE   for tests

Every .html file in the repository is a page unless one of these holds:
  - it forwards elsewhere (meta refresh)
  - it is marked noindex, unless it also has
        <meta name="site-search" content="include">
  - it has <meta name="site-search" content="exclude">
  - it is 404.html, the search page itself, or in SKIP_DIRS
  - its canonical address is another page in the repository (a duplicate)

Inside a page, the header, menus, footer, scripts, forms and anything hidden
are left out.
Add data-search-ignore to any other element to leave it out too.

search/other-sites.json lists ICS sites that live elsewhere (courses, library,
donations). They are added to the index as they stand.

Python standard library only.
"""

import argparse
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit

SKIP_DIRS = {'assets', 'node_modules', 'partials', 'search', 'templates', 'tests', 'info'}
SKIP_FILES = {'404.html'}
SKIP_TAGS = {'script', 'style', 'template', 'noscript', 'svg', 'nav', 'footer', 'form',
             'select', 'button', 'iframe', 'dialog'}
SKIP_CLASSES = {'ics-header', 'ics-mobile-menu', 'site-footer', 'skip-link'}
VOID = {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta',
        'source', 'track', 'wbr'}
# Tags whose edges do not separate words: "<b>P</b>hD" is one word.
INLINE = {'a', 'abbr', 'b', 'bdi', 'bdo', 'cite', 'code', 'em', 'i', 'mark', 'q', 's',
          'small', 'strong', 'sub', 'sup', 'time', 'u', 'wbr'}
# Tags that HTML lets an author leave open.
OPTIONAL_END = {'li', 'p', 'dt', 'dd', 'tr', 'td', 'th', 'thead', 'tbody', 'tfoot', 'option'}
SITE_NAME = 'Institute for Christian Studies'


def clean(text):
    return re.sub(r'\s+', ' ', re.sub(r'_{3,}', ' ', text)).strip()


class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.meta = {}
        self.refresh = False
        self.canonical = ''
        self.title = ''
        self.h1 = ''
        self.sections = [{'h': '', 'id': '', 'level': 1, 'parts': []}]
        self.stack = []        # (tag, starts a skipped region)
        self.skipping = 0
        self.in_body = False
        self.in_title = False
        self.heading = None
        self.container_id = ''  # id of a section waiting for its first heading

    def handle_starttag(self, tag, attrs):
        a = {k: (v or '') for k, v in attrs}
        if tag == 'body':
            self.in_body = True
        if tag == 'title' and not self.in_body:
            self.in_title = True
        if tag == 'meta':
            if a.get('http-equiv', '').lower() == 'refresh':
                self.refresh = True
            if a.get('name'):
                self.meta[a['name'].lower()] = a.get('content', '')
        if tag == 'link' and 'canonical' in a.get('rel', '').lower().split():
            self.canonical = a.get('href', '')
        if tag not in INLINE:
            self.add(' ')
        if tag in VOID:
            return
        skip = (tag in SKIP_TAGS or 'data-search-ignore' in a or 'hidden' in a
                or a.get('aria-hidden') == 'true'
                or bool(SKIP_CLASSES & set(a.get('class', '').split())))
        self.stack.append((tag, skip))
        self.skipping += skip
        if self.skipping or not self.in_body:
            return
        if tag in ('section', 'article', 'details', 'div') and a.get('id'):
            self.container_id = a['id']
        if re.fullmatch(r'h[1-4]', tag):
            self.heading = {'level': int(tag[1]), 'id': a.get('id') or self.container_id, 'parts': []}
            self.container_id = ''

    def handle_endtag(self, tag):
        if tag == 'title':
            self.in_title = False
        if tag not in INLINE:
            self.add(' ')
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i][0] == tag:
                break
            if self.stack[i][0] not in OPTIONAL_END:
                return          # a stray end tag closes nothing
        else:
            return
        for _, skip in self.stack[i:]:
            self.skipping -= skip
        del self.stack[i:]
        if self.heading and tag == 'h%d' % self.heading['level']:
            self.end_heading()

    def end_heading(self):
        h, self.heading = self.heading, None
        text = clean(''.join(h['parts']))
        if not text:
            return
        if h['level'] == 1:
            self.h1 = self.h1 or text
            return
        anchor = h['id']
        if not anchor:
            # Open at the nearest heading above that this one sits under.
            level = h['level']
            for s in reversed(self.sections):
                if s['level'] < level:
                    level = s['level']
                    if s['id']:
                        anchor = s['id']
                        break
        self.sections.append({'h': text, 'id': anchor, 'level': h['level'], 'parts': []})

    def add(self, text):
        if self.heading:
            self.heading['parts'].append(text)
        elif self.in_body and not self.skipping:
            self.sections[-1]['parts'].append(text)

    def handle_data(self, data):
        if self.in_title:
            self.title += data
        if self.in_body and not self.skipping:
            self.add(data)


def address(rel):
    """about/index.html -> about/ ; about/our-story.html -> about/our-story"""
    path = rel.as_posix()
    if path == 'index.html':
        return ''
    if path.endswith('/index.html'):
        return path[:-len('index.html')]
    return path[:-len('.html')]


def short_title(page, home=False):
    """The page's own name, without the site's name before or after it."""
    if home:
        return SITE_NAME
    dash = r'\s+[\u2014\u2013|-]\s+'
    title = clean(page.title)
    title = re.sub(dash + '(' + SITE_NAME + '|ICS)$', '', title)
    title = re.sub('^' + SITE_NAME + dash, '', title)
    return title or page.h1


def read_pages(root):
    pages, skipped = {}, []
    for file in sorted(root.rglob('*.html')):
        rel = file.relative_to(root)
        if any(p in SKIP_DIRS or p.startswith(('.', '_')) for p in rel.parts[:-1]):
            continue
        if rel.name in SKIP_FILES:
            continue
        page = Page()
        page.feed(file.read_text(encoding='utf-8'))
        page.close()
        choice = page.meta.get('site-search', '').strip().lower()
        why = ''
        if page.refresh:
            why = 'forwards elsewhere'
        elif choice == 'exclude':
            why = 'marked site-search exclude'
        elif re.search(r'\b(noindex|none)\b', page.meta.get('robots', ''), re.I) and choice != 'include':
            why = 'noindex'
        elif not short_title(page):
            why = 'no title'
        if why:
            skipped.append((rel.as_posix(), why))
        else:
            pages[address(rel)] = page
    known = {a.rstrip('/'): a for a in pages}
    for a in list(pages):
        if not pages[a].canonical:
            continue
        target = urlsplit(pages[a].canonical).path.strip('/')
        if target != a.rstrip('/') and target in known:
            skipped.append((a, 'duplicate of /' + target))
            del pages[a]
    return pages, skipped


def record(addr, page):
    parts = addr.strip('/').split('/')
    area = parts[0].replace('-', ' ').capitalize() if len(parts) > 1 else ''
    sections = []
    for s in page.sections:
        text = clean(''.join(s['parts']))
        if s['h'] or text:
            sections.append([s['h'], s['id'], text])
    return {'u': addr, 't': short_title(page, home=not addr), 'a': area,
            'd': clean(page.meta.get('description', '')), 's': sections}


def build(root):
    pages, skipped = read_pages(root)
    records = [record(a, pages[a]) for a in sorted(pages)]
    others = root / 'search' / 'other-sites.json'
    if others.exists():
        for o in json.loads(others.read_text(encoding='utf-8'))['sites']:
            records.append({'u': o['url'], 't': o['title'], 'a': o['label'], 'x': 1,
                            'd': o['description'], 's': [['', '', o.get('words', '')]]})
    # One record a line, so a change to one page is one line in a diff.
    body = ',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in records)
    return '{"version":1,"pages":[\n' + body + '\n]}\n', len(pages), skipped


def main():
    here = Path(__file__).resolve().parent.parent
    ap = argparse.ArgumentParser(description='Build the site search index.')
    ap.add_argument('--root', type=Path, default=here)
    ap.add_argument('--out', type=Path)
    ap.add_argument('--check', action='store_true')
    args = ap.parse_args()
    out = args.out or args.root / 'search' / 'search-index.json'
    text, count, skipped = build(args.root.resolve())
    for name, why in skipped:
        print('left out  %s (%s)' % (name, why))
    old = out.read_text(encoding='utf-8') if out.exists() else ''
    if args.check:
        print('up to date' if text == old else 'out of date: run scripts/build_search_index.py')
        return 0 if text == old else 1
    if not count and old:
        print('No pages found; keeping the existing index.', file=sys.stderr)
        return 1
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(text, encoding='utf-8')
    print('%d pages, %d KB: %s' % (count, len(text.encode()) // 1024, out))
    return 0


if __name__ == '__main__':
    sys.exit(main())
