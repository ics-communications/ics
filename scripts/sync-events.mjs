/* Write upcoming events from the public ICS Google Calendar into the page.

     node scripts/sync-events.mjs

   Fills every page listed in PAGES between its EVENTS:START and EVENTS:END
   comments, and puts schema.org Event details between EVENTS-DATA:START and
   EVENTS-DATA:END for the events people can attend. The events are then in the
   page itself: readable without JavaScript, by this site's search, and by
   search engines. js/events.js removes what has passed and marks today.

   Fails without writing if the calendar can't be read.
   EVENTS_JSON_FILE=./some.json uses a saved response instead. */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PAGES = [{ file: 'index.html', max: 15 }, { file: 'events.html', max: 60 }];
const CALENDAR_ID = 'c_69d54f953052b91b0291db43e425f6a6d3fc4d132761d91188ea8aa25dec5880@group.calendar.google.com';
/* A read-only browser key for public calendars, already public on ics-site. */
const API_KEY = 'KEY_REMOVED';
const ZONE = 'America/Toronto';

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const text = (html = '') => html
  .replace(/<\/(p|div|li)>|<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, '')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_, n) => ENTITIES[n])
  .replace(/\s+/g, ' ').trim();

async function load() {
  if (process.env.EVENTS_JSON_FILE) return JSON.parse(readFileSync(process.env.EVENTS_JSON_FILE, 'utf8'));
  const today = new Date().toISOString();
  const res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(CALENDAR_ID)}/events`
    + `?key=${API_KEY}&timeMin=${today}&maxResults=60&singleEvents=true&orderBy=startTime`);
  if (!res.ok) throw new Error(`Google Calendar answered ${res.status}`);
  return res.json();
}

const part = (date, options, timeZone) => new Intl.DateTimeFormat('en-CA', { ...options, timeZone }).format(date);

function shape(e) {
  const timed = Boolean(e.start.dateTime);
  const zone = timed ? ZONE : 'UTC';
  const start = new Date(timed ? e.start.dateTime : `${e.start.date}T00:00:00Z`);
  const end = new Date(timed ? e.end.dateTime : `${e.end.date}T00:00:00Z`);
  /* All-day events end on the day after their last day. */
  const last = timed ? end : new Date(end.getTime() - 86400000);
  const long = (d) => part(d, { month: 'long', day: 'numeric' }, zone);
  const clock = (d) => part(d, { hour: 'numeric', minute: '2-digit', hour12: true }, zone)
    .replace(':00', '').replace(/a\.?m\.?/i, 'AM').replace(/p\.?m\.?/i, 'PM');
  return {
    timed, start, end,
    title: text(e.summary) || 'Untitled event',
    url: e.htmlLink,
    location: /^\s*https?:\/\//i.test(e.location || '') ? 'Online' : text(e.location),
    description: text(e.description),
    month: part(start, { month: 'short' }, zone).replace('.', ''),
    monthYear: part(start, { month: 'long', year: 'numeric' }, zone),
    day: part(start, { day: 'numeric' }, zone),
    when: timed ? `${clock(start)} to ${clock(end)} ET`
      : last > start ? `${long(start)} to ${long(last)}` : 'All day',
    first: timed ? part(start, { year: 'numeric', month: '2-digit', day: '2-digit' }, ZONE) : e.start.date,
    /* The moment the event is over, for js/events.js. */
    over: timed ? e.end.dateTime : e.end.date,
    raw: e,
  };
}

function cards(events) {
  if (!events.length) return '<div class="events-widget__empty">No upcoming events found.<br>Check back soon!</div>';
  let month = '';
  return events.map((e) => {
    const divider = e.monthYear === month ? '' : `<div class="events-month-divider">${e.monthYear}</div>\n`;
    month = e.monthYear;
    return `${divider}<a class="event-card" href="${esc(e.url)}" target="_blank" rel="noopener" data-start="${e.first}" data-over="${e.over}">`
      + `<span class="event-card__date-badge"><span class="event-card__month">${e.month}</span><span class="event-card__day">${e.day}</span></span>`
      + `<span class="event-card__info"><span class="event-card__title">${esc(e.title)}</span>`
      + `<span class="event-card__time">${e.when}</span>`
      + (e.location ? `<span class="event-card__location">${esc(e.location)}</span>` : '')
      + (e.description ? `<span class="event-card__description">${esc(e.description)}</span>` : '')
      + '</span></a>';
  }).join('\n');
}

/* Only events with a set time and place: closures and deadlines are not
   events that someone attends. */
function data(events) {
  const graph = events.filter((e) => e.timed && e.location).map((e) => {
    const online = /online|zoom/i.test(e.location);
    return {
      '@type': 'Event',
      name: e.title,
      startDate: e.raw.start.dateTime,
      endDate: e.raw.end.dateTime,
      eventStatus: 'https://schema.org/EventScheduled',
      eventAttendanceMode: `https://schema.org/${online ? 'Online' : 'Offline'}EventAttendanceMode`,
      location: online ? { '@type': 'VirtualLocation', url: e.url } : { '@type': 'Place', name: e.location, address: e.location },
      ...(e.description ? { description: e.description } : {}),
      url: e.url,
      organizer: { '@type': 'CollegeOrUniversity', '@id': 'https://www.icscanada.edu/#organization', name: 'Institute for Christian Studies', url: 'https://www.icscanada.edu/' },
    };
  });
  if (!graph.length) return '';
  return `<script type="application/ld+json">\n${JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }, null, 1).replace(/</g, '\\u003c')}\n</script>`;
}

const items = (await load()).items;
if (!Array.isArray(items)) throw new Error('No event list in the calendar response');
const events = items.filter((e) => e.status !== 'cancelled' && e.start && e.end).map(shape);

for (const { file, max } of PAGES) {
  const path = join(ROOT, file);
  if (!existsSync(path)) continue;
  const html = readFileSync(path, 'utf8');
  const list = events.slice(0, max);
  const put = (s, name, content) => s.replace(new RegExp(`(<!-- ${name}:START -->)[\\s\\S]*?(<!-- ${name}:END -->)`),
    (_, a, b) => `${a}\n${content}\n${b}`);
  const next = put(put(html, 'EVENTS', cards(list)), 'EVENTS-DATA', data(list));
  if (!/<!-- EVENTS:START -->/.test(html)) { console.log(`${file}: no EVENTS markers, skipped.`); continue; }
  if (next !== html) writeFileSync(path, next);
  console.log(`${file}: ${list.length} events${next === html ? ', no change' : ''}.`);
}
