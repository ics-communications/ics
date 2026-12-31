/* Write the upcoming events into events.html from the Google Calendar.
   ------------------------------------------------------------------
   Run by .github/workflows/sync-events.yml every hour, and by hand with
   `node scripts/sync-events.mjs`.

   The calendar "ICS Public Events" is the only place events are edited.
   The page also shows the calendar itself in a frame, but search engines
   and AI assistants can't read inside a frame, and a month grid doesn't
   fit a phone. This puts the same events on the page as text, plus the
   schema.org labels for each event that says where it takes place.

   Only what sits between EVENTS:START and EVENTS:END is replaced.
   Fails without writing if the calendar can't be read, so a bad fetch
   never empties the page. */

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const PAGE = join(dirname(fileURLToPath(import.meta.url)), '..', 'events.html');
const SITE = 'https://www.icscanada.edu';
const ZONE = 'America/Toronto';
const CALENDAR = 'c_69d54f953052b91b0291db43e425f6a6d3fc4d132761d91188ea8aa25dec5880@group.calendar.google.com';
const URL_ICS = `https://calendar.google.com/calendar/ical/${encodeURIComponent(CALENDAR)}/public/basic.ics`;
const START = '<!-- EVENTS:START -->';
const END = '<!-- EVENTS:END -->';
const DAY = 86400000;

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* ------------------------------------------------------------- dates */

const inZone = (date, options) => new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, ...options }).format(date);

/* Toronto's distance from UTC at a moment, such as "-05:00". */
const offset = (date) =>
  new Intl.DateTimeFormat('en-US', { timeZone: ZONE, timeZoneName: 'longOffset' })
    .formatToParts(date).find((p) => p.type === 'timeZoneName').value.slice(3) || '+00:00';

/* "20270109" is a whole day, kept at noon UTC so it never slips a day.
   "...Z" is UTC. Anything else is Toronto time (New York is the same). */
function readDate(value) {
  const m = value.match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)(Z?))?$/);
  if (!m) throw new Error(`Unreadable date: ${value}`);
  const [, y, mo, d, h, mi, s, z] = m;
  if (!h) return { date: new Date(`${y}-${mo}-${d}T12:00:00Z`), allDay: true };
  const utc = new Date(`${y}-${mo}-${d}T${h}:${mi}:${s}Z`);
  return { date: z ? utc : new Date(`${y}-${mo}-${d}T${h}:${mi}:${s}${offset(utc)}`), allDay: false };
}

const dayKey = (date) => inZone(date, { year: 'numeric', month: '2-digit', day: '2-digit' });
const isoTime = (date) =>
  `${dayKey(date)}T${inZone(date, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}:00${offset(date)}`;
const longDay = (date) => inZone(date, { weekday: 'long', month: 'long', day: 'numeric' });
const clock = (date) => new Intl.DateTimeFormat('en-US', { timeZone: ZONE, hour: 'numeric', minute: '2-digit' })
  .format(date).replace(/\s/g, ' ');

/* ---------------------------------------------------------- calendar */

const unescapeText = (s) => s.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');

function parse(ics) {
  const lines = ics.replace(/\r/g, '').replace(/\n[ \t]/g, '').split('\n');
  const events = [];
  let event = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') event = {};
    else if (line === 'END:VEVENT') { events.push(event); event = null; }
    else if (event) {
      const m = line.match(/^([A-Z-]+)(?:;(?:"[^"]*"|[^:"])*)?:(.*)$/);
      if (m) event[m[1]] = m[2];
    }
  }
  return events;
}

function read(raw) {
  const start = readDate(raw.DTSTART);
  /* A whole-day end is the day after the last one. */
  const end = raw.DTEND ? readDate(raw.DTEND) : { date: new Date(+start.date + (start.allDay ? DAY : 0)) };
  return {
    name: unescapeText(raw.SUMMARY || '').trim(),
    where: unescapeText(raw.LOCATION || '').trim(),
    about: unescapeText(raw.DESCRIPTION || ''),
    allDay: start.allDay,
    start: start.date,
    last: start.allDay ? new Date(Math.max(+start.date, +end.date - DAY)) : end.date
  };
}

/* ------------------------------------------------------------ render */

const decode = (s) => s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

/* Descriptions arrive as loose HTML. Keep the words and the https links,
   drop every other tag, and escape what is left. */
function paragraphs(about) {
  return about
    .replace(/<a\b[^>]*href="(https:[^"\s]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href, label) =>
      /^https:/.test(label.trim()) ? ` ${href} ` : `${label} (${href})`)
    .replace(/<(br|\/p|\/li|\/div)\b[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .split('\n').map((p) => decode(p).replace(/\s+/g, ' ').trim()).filter(Boolean);
}

function link(text) {
  return esc(text).replace(/https:\/\/[^\s<)]+[^\s<).,;]/g, (url) => {
    const own = url.startsWith(`${SITE}/`) ? url.slice(SITE.length + 1) : null;
    return `<a href="${own || url}">${url.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '')}</a>`;
  });
}

function when(e) {
  const first = dayKey(e.start);
  const last = dayKey(e.last);
  const days = `<time datetime="${e.allDay ? first : isoTime(e.start)}">${longDay(e.start)}</time>`
    + (first === last ? '' : ` to <time datetime="${last}">${longDay(e.last)}</time>`);
  return e.allDay ? days : `${days}, ${clock(e.start)} to ${clock(e.last)}`;
}

function renderEvent(e) {
  return [
    '            <li class="event">',
    `              <h4 class="event__name">${esc(e.name)}</h4>`,
    `              <p class="event__when">${when(e)}${e.where ? `. ${link(e.where)}` : ''}</p>`,
    ...paragraphs(e.about).map((p) => `              <p>${link(p)}</p>`),
    '            </li>'
  ].join('\n');
}

/* Google wants a place for every event, so one without a place gets no
   label. Nothing is filled in by guesswork. */
function label(e) {
  if (!e.where) return null;
  const online = /^(online|virtual|zoom)\b/i.test(e.where);
  const about = paragraphs(e.about).join(' ');
  return {
    '@type': 'Event',
    name: e.name,
    startDate: e.allDay ? dayKey(e.start) : isoTime(e.start),
    endDate: e.allDay ? dayKey(e.last) : isoTime(e.last),
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: `https://schema.org/${online ? 'Online' : /\bonline\b|hybrid/i.test(e.where) ? 'Mixed' : 'Offline'}EventAttendanceMode`,
    location: online
      ? { '@type': 'VirtualLocation', url: (about.match(/https:\/\/[^\s)]+/) || [`${SITE}/events`])[0] }
      : { '@type': 'Place', name: e.where, address: e.where },
    ...(about && { description: about }),
    organizer: { '@type': 'CollegeOrUniversity', '@id': `${SITE}/#organization`, name: 'Institute for Christian Studies', url: SITE }
  };
}

function render(events) {
  if (!events.length) return '        <p>No upcoming events are listed right now.</p>';
  const months = new Map();
  for (const e of events) {
    const month = inZone(e.start, { month: 'long', year: 'numeric' });
    months.set(month, [...(months.get(month) || []), e]);
  }
  const list = [...months].map(([month, group]) => [
    '        <div class="event-month">',
    `          <h3 class="event-month__name">${month}</h3>`,
    '          <ul class="event-list">',
    ...group.map(renderEvent),
    '          </ul>',
    '        </div>'
  ].join('\n')).join('\n');
  const labels = events.map(label).filter(Boolean);
  if (!labels.length) return list;
  const json = JSON.stringify({ '@context': 'https://schema.org', '@graph': labels }, null, 2).replace(/</g, '\\u003c');
  return `${list}\n        <script type="application/ld+json">\n${json}\n        </script>`;
}

/* -------------------------------------------------------------- main */

const response = await fetch(URL_ICS);
if (!response.ok) throw new Error(`The calendar answered ${response.status}.`);
const raw = parse(await response.text());
if (!raw.length) throw new Error('The calendar came back empty. Nothing was written.');

const today = dayKey(new Date());
const upcoming = raw
  .filter((e) => e.DTSTART && e.STATUS !== 'CANCELLED')
  .map(read)
  .filter((e) => e.name && dayKey(e.last) >= today)
  .sort((a, b) => a.start - b.start || a.name.localeCompare(b.name));

/* Repeating events are listed once, on their first date. Say so in the
   log, because a later date would then be missing from the page. */
for (const e of raw) {
  if (!e.RRULE) continue;
  const until = e.RRULE.match(/UNTIL=(\d{8})/);
  const weeks = e.RRULE.match(/WEEKLY.*COUNT=(\d+)/);
  const ended = until ? until[1] < today.replace(/-/g, '')
    : weeks && dayKey(new Date(+readDate(e.DTSTART).date + weeks[1] * 7 * DAY)) < today;
  if (!ended) {
    console.warn(`Repeating event, check its later dates: ${e.SUMMARY} (${e.RRULE})`);
  }
}

const page = readFileSync(PAGE, 'utf8');
const from = page.indexOf(START);
const to = page.indexOf(END);
if (from < 0 || to < from) throw new Error('events.html has lost its EVENTS markers.');
const next = `${page.slice(0, from + START.length)}\n${render(upcoming)}\n        ${page.slice(to)}`;
if (next === page) console.log(`Unchanged: ${upcoming.length} upcoming events.`);
else {
  writeFileSync(PAGE, next);
  console.log(`Wrote ${upcoming.length} upcoming events.`);
}
