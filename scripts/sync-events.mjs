/* Write upcoming events from the public ICS Google Calendar into the page.

     node scripts/sync-events.mjs

   Fills every page listed in PAGES between its EVENTS:START and EVENTS:END
   comments, and puts schema.org Event details between EVENTS-DATA:START and
   EVENTS-DATA:END for the events people can attend. The events are then in the
   page itself: readable without JavaScript, by this site's search, and by
   search engines. js/events.js removes what has passed and marks today.

   Reads the calendar's public iCal feed, so no API key is needed. Repeating
   events are worked out here: daily, weekly, monthly and yearly.
   An event that repeats in another way is left out and named in the log; the
   rest still update. Fails without writing if the calendar can't be read.
   In GitHub Actions, left-out events go to the step output "skipped".
   EVENTS_ICS_FILE=./some.ics uses a saved feed instead. */
import { readFileSync, writeFileSync, existsSync, appendFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PAGES = [{ file: 'index.html', max: 15 }, { file: 'events.html', max: 60 }];
const CALENDAR_ID = 'c_69d54f953052b91b0291db43e425f6a6d3fc4d132761d91188ea8aa25dec5880@group.calendar.google.com';
const ZONE = 'America/Toronto';

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const text = (html = '') => html
  .replace(/<\/(p|div|li)>|<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, '')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_, n) => ENTITIES[n])
  .replace(/\s+/g, ' ').trim();

const DAY = 86400000;
const pad = (n) => String(n).padStart(2, '0');

/* The wall-clock time in a zone, as a UTC timestamp, and the way back. */
const wall = (ms, zone) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(ms).map((x) => [x.type, +x.value]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
};
const instant = (w, zone) => {
  const guess = w - (wall(w, zone) - w);
  return w - (wall(guess, zone) - guess);
};
const isoLocal = (ms) => {
  const w = wall(ms, ZONE);
  const off = (w - ms) / 60000;
  return `${new Date(w).toISOString().slice(0, 19)}${off < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(off) / 60))}:${pad(Math.abs(off) % 60)}`;
};

/* An iCal date: its wall-clock time, its zone, and whether it is a whole day. */
function when(value, params = {}) {
  const [, y, m, d, h = 0, min = 0, sec = 0] = value.match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d))?/);
  const zone = value.endsWith('Z') || !value.includes('T') ? 'UTC' : params.TZID || ZONE;
  const w = Date.UTC(y, m - 1, d, h, min, sec);
  return { w, zone, allDay: !value.includes('T'), ms: instant(w, zone) };
}

function parse(ics) {
  const events = [];
  let e = null;
  for (const line of ics.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
    if (line === 'BEGIN:VEVENT') e = { EXDATE: [] };
    else if (line === 'END:VEVENT') { events.push(e); e = null; }
    else if (e) {
      const m = line.match(/^([A-Z-]+)((?:;[^=;:]+=(?:"[^"]*"|[^;:]*))*):(.*)$/);
      if (!m) continue;
      const params = Object.fromEntries([...m[2].matchAll(/;([^=]+)=("[^"]*"|[^;]*)/g)].map((x) => [x[1], x[2].replace(/"/g, '')]));
      if (m[1] === 'EXDATE') m[3].split(',').forEach((v) => e.EXDATE.push(when(v, params).ms));
      else if (/^(DTSTART|DTEND|RECURRENCE-ID)$/.test(m[1])) e[m[1]] = when(m[3], params);
      else e[m[1]] = m[3];
    }
  }
  return events;
}

const WEEK = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

/* Wall-clock starts of a repeating event, tested day by day up to a limit. */
function repeats(e, limit) {
  const rule = Object.fromEntries(e.RRULE.split(';').map((x) => x.split('=')));
  const { w: first, zone } = e.DTSTART;
  const s = new Date(first);
  const every = +(rule.INTERVAL || 1);
  const until = rule.UNTIL ? when(rule.UNTIL, { TZID: zone }).ms + (rule.UNTIL.includes('T') ? 0 : DAY - 1) : Infinity;
  if (until < Date.now()) return [];
  const known = ['FREQ', 'INTERVAL', 'COUNT', 'UNTIL', 'BYDAY', 'BYMONTHDAY', 'BYMONTH', 'WKST'];
  const odd = Object.keys(rule).filter((k) => !known.includes(k));
  if (odd.length || !/^(DAILY|WEEKLY|MONTHLY|YEARLY)$/.test(rule.FREQ) || (rule.FREQ === 'YEARLY' && rule.BYDAY)) {
    throw new Error(`Can't work out how "${e.SUMMARY}" repeats: ${e.RRULE}`);
  }
  const byDay = rule.BYDAY?.split(',');
  const byDate = rule.BYMONTHDAY?.split(',').map(Number);
  const byMonth = rule.BYMONTH?.split(',').map(Number);
  const weekStart = first - ((s.getUTCDay() - WEEK.indexOf(rule.WKST || 'MO') + 7) % 7) * DAY;
  const fits = (t) => {
    const d = new Date(t);
    const name = WEEK[d.getUTCDay()];
    const date = d.getUTCDate();
    const size = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    const months = (d.getUTCFullYear() - s.getUTCFullYear()) * 12 + d.getUTCMonth() - s.getUTCMonth();
    if (byMonth && !byMonth.includes(d.getUTCMonth() + 1)) return false;
    const dateFits = byDate ? byDate.some((n) => (n > 0 ? n : size + 1 + n) === date) : date === s.getUTCDate();
    if (rule.FREQ === 'DAILY') return Math.round((t - first) / DAY) % every === 0 && (!byDay || byDay.includes(name));
    if (rule.FREQ === 'WEEKLY') return Math.floor((t - weekStart) / (7 * DAY)) % every === 0 && (byDay || [WEEK[s.getUTCDay()]]).includes(name);
    if (rule.FREQ === 'YEARLY') return (months / 12) % every === 0 && dateFits;
    if (months % every) return false;
    if (!byDay) return dateFits;
    return byDay.some((x) => {
      const [, n, day] = x.match(/^([+-]?\d+)?([A-Z]{2})$/);
      return day === name && (!n || (n > 0 ? Math.ceil(date / 7) === +n : Math.ceil((size - date + 1) / 7) === -n));
    });
  };
  const out = [];
  for (let t = first, n = 0; n < +(rule.COUNT || Infinity) && t < limit; t += DAY) {
    if (!fits(t)) continue;
    if (instant(t, zone) > until) break;
    n += 1;
    out.push(t);
  }
  return out;
}

/* Google's address for an event, built from its id and the calendar's. */
function link(uid, original) {
  let id = uid.replace(/@google\.com$/, '');
  if (id === uid) {
    const bits = [...Buffer.from(uid)].map((b) => b.toString(2).padStart(8, '0')).join('');
    id = '_' + bits.match(/.{1,5}/g).map((b) => parseInt(b.padEnd(5, '0'), 2).toString(32)).join('');
  }
  if (original) id += '_' + new Date(original.ms).toISOString().replace(/[-:]|\.\d+/g, '').slice(0, original.allDay ? 8 : 16);
  const eid = Buffer.from(`${id} ${CALENDAR_ID.replace('group.calendar.google.com', 'g')}`).toString('base64url');
  return `https://www.google.com/calendar/event?eid=${eid}`;
}

const plain = (s = '') => s.replace(/\\([nN,;\\])/g, (_, c) => (/n/i.test(c) ? '\n' : c));

/* Events that have not ended, soonest first, each repeat on its own. */
const skipped = [];
async function load() {
  let ics;
  if (process.env.EVENTS_ICS_FILE) ics = readFileSync(process.env.EVENTS_ICS_FILE, 'utf8');
  else {
    const res = await fetch(`https://calendar.google.com/calendar/ical/${encodeURIComponent(CALENDAR_ID)}/public/basic.ics`);
    if (!res.ok) throw new Error(`Google Calendar answered ${res.status}`);
    ics = await res.text();
  }
  if (!/^BEGIN:VCALENDAR/.test(ics) || !/END:VCALENDAR\s*$/.test(ics)) throw new Error('The calendar feed is incomplete');
  const now = Date.now();
  const all = parse(ics).filter((e) => e.DTSTART);
  const moved = new Set(all.filter((e) => e['RECURRENCE-ID']).map((e) => `${e.UID} ${e['RECURRENCE-ID'].ms}`));
  const out = [];
  for (const e of all) {
    if (e.STATUS === 'CANCELLED') continue;
    const { zone, allDay } = e.DTSTART;
    const length = (e.DTEND ? e.DTEND.ms : e.DTSTART.ms + (allDay ? DAY : 0)) - e.DTSTART.ms;
    const add = (start, original) => {
      const end = start + length;
      if (end <= now) return;
      const at = (ms) => (allDay ? { date: new Date(ms).toISOString().slice(0, 10) } : { dateTime: isoLocal(ms) });
      out.push({
        sort: allDay ? instant(start, ZONE) : start, start: at(start), end: at(end), htmlLink: link(e.UID, original),
        summary: plain(e.SUMMARY), location: plain(e.LOCATION), description: plain(e.DESCRIPTION),
      });
    };
    if (!e.RRULE) add(e.DTSTART.ms, e['RECURRENCE-ID']);
    else {
      let starts = [];
      try {
        starts = repeats(e, now + 400 * DAY);
      } catch (error) {
        skipped.push(plain(e.SUMMARY).replace(/\s+/g, ' '));
        console.log(`::warning::Left out: ${error.message.replace(/\s+/g, ' ')}`);
      }
      for (const w of starts) {
        const ms = instant(w, zone);
        if (!e.EXDATE.includes(ms) && !moved.has(`${e.UID} ${ms}`)) add(ms, { ms, allDay });
      }
    }
  }
  /* The feed's own order can change, so ties go by title to keep the page stable. */
  return out.sort((a, b) => a.sort - b.sort || (a.summary < b.summary ? -1 : 1));
}

const part = (date, options, timeZone) => new Intl.DateTimeFormat('en-CA', { ...options, timeZone }).format(date);

function shape(e) {
  const timed = Boolean(e.start.dateTime);
  const zone = timed ? ZONE : 'UTC';
  const start = new Date(timed ? e.start.dateTime : `${e.start.date}T00:00:00Z`);
  const end = new Date(timed ? e.end.dateTime : `${e.end.date}T00:00:00Z`);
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
    when: timed ? clock(start) : 'All day',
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
    return `${divider}<a class="event-card" href="${esc(e.url)}" target="_blank" rel="noopener" data-start="${e.first}" data-over="${e.over}"${e.timed ? ` data-at="${e.raw.start.dateTime}"` : ''} style="text-decoration:none">`
      + `<div class="event-card__date-badge"><span class="event-card__month">${e.month}</span><span class="event-card__day">${e.day}</span></div>`
      + `<div class="event-card__info"><div class="event-card__title">${esc(e.title)}</div>`
      + `<div class="event-card__time">${e.when}</div>`
      + (e.location ? `<div class="event-card__location">${esc(e.location)}</div>` : '')
      + (e.description ? `<div class="event-card__description">${esc(e.description)}</div>` : '')
      + '</div></a>';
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

const events = (await load()).map(shape);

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
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `skipped=${skipped.join('; ')}\n`);
