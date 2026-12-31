# ics

The interim website of the Institute for Christian Studies, www.icscanada.edu, moved from Google Sites. Plain HTML, CSS and JavaScript for GitHub Pages. It is a facelift: the page addresses are the ones the old site had. The menu is grouped the way the reorganized site groups it.

## Layout

```
index.html                 landing page
about/ academics/ admissions/ research/   one file per page, at its old address
partials/                  the one source for the header, menu, footer and head tags
  menu.json                the whole menu, used for the desktop bar and the phone menu
  programs.json            the side navigation of the PhD, MA and MWS pages
  portal.json              every work in the Research Portal
css/styles.css             shared design system: fonts, colours, buttons, footer, forms
css/header.css             the header
css/pages/<name>.css       what one page needs beyond the shared rules
js/site.js                 menus, and which links open a new tab
assets/                    fonts, images, logos, documents
forwards.json              old addresses that forward somewhere else
scripts/                   see below
DESIGN.md, PRODUCT.md      the design rules
```

## Addresses and links

- `about/our-story.html` is served at `/about/our-story`. A page that has pages under it is a folder with an `index.html`, such as `research/index.html`.
- Links inside the site are relative and leave out `.html`: `../about/our-story`, `../research/`. They then work on a preview path (`/ics/`) and at the domain root. Never start one with `/`.

## Changing the header, menu or footer

Edit the file in `partials/`, then run:

```bash
node scripts/build-chrome.mjs
```

It rewrites the part of every page between the `site:head`, `site:header`, `site:footer` and `site:program` comments, marks the current page in the menu, and updates `sitemap.xml`. Don't edit between those comments by hand. The "Site header and links" workflow does the same on `main`.

## Adding a page

Copy a simple page such as `about/privacy-policy.html`, change the title, description, canonical and content, then run `build-chrome.mjs` and:

```bash
node scripts/check-links.mjs
node scripts/check-pages.mjs
```

The second one checks what search engines read: a unique title and description, the page's one official address, image descriptions and structured data. The sitemap updates itself.

`scripts/pending-pages.txt` lists linked pages that are still being built.

To forward an old address, add it to `forwards.json` and run `node scripts/build-forwards.mjs`.

To preview locally: `npx http-server -c-1`.

## Program pages

The PhD, MA and MWS pages share a side navigation written from `partials/programs.json`. Each program lists its pages, its links and its Apply button. The sections under the current page come from the page's own headings, so they need no upkeep.

Pages that several programs share (tuition, faculty, the timetable and so on) are one page each, not a copy per program. Links from a program's navigation end in `?program=ma`, `phd` or `mws`, and `js/program-nav.js` then shows that program's navigation beside the page. To share another page, add it to the lists in `programs.json`, wrap its content in `<div class="program-shell">` as `admissions/tuition-fees.html` does, and run `build-chrome.mjs`.

`academics/faculty.html` is a short list of names, titles and portraits that links to faculty.icscanada.edu. When someone joins, leaves or changes title there, change it here too.

The program pages and `academics/philosophy.html` repeat tuition amounts from `admissions/tuition-fees.html`. When fees change, update the fee table first, then run `check-pages.mjs`: it names any program page that still shows an old amount.

## Research Portal

`research/portal/` is written from `partials/portal.json`, which was imported from the old Blogger portal. To add or correct a work, edit that file, put its picture in `assets/images/research-portal/`, then run:

```bash
node scripts/build-portal.mjs
node scripts/build-chrome.mjs
```

## Academic calendar and course timetable

On both pages the next term moves to the top one month before it starts, as in the catalogue at courses.icscanada.edu.


Both are written into the page from a Google Sheet every hour by GitHub Actions. Edit the sheet, not the markup between the `CALENDAR` or `TIMETABLE` comments.

| Page | Sheet | Script and workflow |
| --- | --- | --- |
| `academics/academic-calendar.html` | [Academic Calendar source](https://docs.google.com/spreadsheets/d/1BR2WXXlbwq70yQtxFauU3YVkWI6oVpue1ViuBMsB4qc/edit) | `sync-calendar` |
| `academics/course-timetable.html` | [Course Timetable source](https://docs.google.com/spreadsheets/d/1s4ynrR9GklFt0i5OvngqyonJIJ5QLgouP9eCkaojbjU/edit) | `sync-timetable` |

- For an urgent change, open Actions, pick the workflow, and choose Run workflow.
- Each sheet must stay shared as "Anyone with the link, Viewer", and its header row must not change. If a fetch fails, the last good page stays.
- Keep GitHub Pages on "Deploy from a branch". Commits made by these workflows do not start a custom deploy workflow.
- GitHub pauses scheduled workflows after 60 days without activity. Any push restarts them.
- The column rules for both sheets are in the README of the `ics-site` repository.

## Events

`scripts/sync-events.mjs` writes upcoming events from the ICS Google Calendar into `index.html` and `events.html` every hour, between the `EVENTS` comments, with matching structured data. Edit the calendar, not that markup. Give an event a time and a location, or Online, so search engines can list it. An event with a repeat the script does not know is left out, and the rest still update. If an update fails or leaves an event out, the workflow opens an issue assigned to the repository owner, and closes it when all is well again.

## Browser security policy

`scripts/build-chrome.mjs` writes a Content-Security-Policy into the head of every page. It lists the only outside services a page may use, so a new embed, script or form address stays blocked until it is added there, in `FRAMES` or `PAGE_SOURCES`. Inline scripts are allowed by a hash of their text: after editing one, run `build-chrome.mjs`. The two pages that take PayPal payments follow PayPal's own list, which is looser.

## Forms and saved answers

`js/clear-answers.js` runs the "Clear my answers" button on the application and referee pages. Answers are kept in the browser for 7 days, except the financial aid section, which is never saved: any field whose name starts with `aid` is left out.

## Kept in step by hand

- `admissions/junior-member-handbook.html` is generated in `ics-site` (`scripts/build-handbook.py`) from the Registrar's Word file. After a rebuild there, bring its `HANDBOOK` section and the PDF here.
- `js/application.js` is a copy of the application script in the `philosophy` repository. The form takes real PayPal payments, so change both together.
- Reference request emails link to the `ics-site` copy of the reference page. That address is set in the Apps Script.

## Going live

There is no `CNAME` file, so publishing this repository does not touch www.icscanada.edu.
