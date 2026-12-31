/* Landing page: the events feed from the ICS Google Calendar, deep links into
   the page, and the Facebook timeline. */
(function() {
  'use strict';

  /* ─── DEEP-LINK: scroll to element via #hash or ?scrollTo= param ─── */
  var scrollId = null;
  if (window.location.hash) {
    scrollId = window.location.hash.substring(1);
  }
  var params = new URLSearchParams(window.location.search);
  if (params.get('scrollTo')) {
    scrollId = params.get('scrollTo');
  }
  if (scrollId) {
    var scrollTarget = document.getElementById(scrollId);
    if (scrollTarget) {
      if (scrollTarget.classList.contains('reveal')) {
        scrollTarget.classList.add('visible');
      }
      setTimeout(function() {
        scrollTarget.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 300);
    }
  }


  /* ─── EVENTS FEED: Google Calendar Public JSON ─── */

  var CALENDAR_ID = 'c_69d54f953052b91b0291db43e425f6a6d3fc4d132761d91188ea8aa25dec5880@group.calendar.google.com';
  var API_KEY     = 'KEY_REMOVED';

  var eventsScroll  = document.getElementById('eventsScroll');
  var eventsLoading = document.getElementById('eventsLoading');
  var calendarLink  = document.getElementById('calendarLink');

  var MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  var MONTHS_FULL = ['January','February','March','April','May','June','July','August','September','October','November','December'];

  // Parse date strings safely: YYYY-MM-DD (all-day) as local date, not UTC
  function parseDate(str) {
    if (!str) return new Date();
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
      var p = str.split('-');
      return new Date(parseInt(p[0],10), parseInt(p[1],10)-1, parseInt(p[2],10));
    }
    return new Date(str);
  }

  function formatTime(dateStr) {
    if (!dateStr) return 'All day';
    var d = parseDate(dateStr);
    var h = d.getHours();
    var m = d.getMinutes();
    var ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return m === 0 ? h + ' ' + ampm : h + ':' + String(m).padStart(2,'0') + ' ' + ampm;
  }

  function isToday(dateStr) {
    if (!dateStr) return false;
    var d = parseDate(dateStr);
    var n = new Date();
    return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
  }

  function stripHtml(html) {
    if (!html) return '';
    var tmp = document.createElement('div');
    tmp.innerHTML = html;
    return (tmp.textContent || tmp.innerText || '').trim();
  }

  function escapeHtml(str) {
    var tmp = document.createElement('div');
    tmp.textContent = str;
    return tmp.innerHTML;
  }

  // Meeting links in the location field read as "Online", not a raw URL.
  function displayLocation(loc) {
    if (!loc) return '';
    return /^\s*https?:\/\//i.test(loc) ? 'Online' : loc;
  }

  function renderEvents(events) {
    eventsLoading.remove();
    if (!events || events.length === 0) {
      eventsScroll.innerHTML = '<div class="events-widget__empty">No upcoming events found.<br>Check back soon!</div>';
      return;
    }
    var currentMonth = '';
    events.forEach(function(event) {
      var startRaw = event.start.dateTime || event.start.date;
      var startDate = parseDate(startRaw);
      var monthKey = startDate.getFullYear() + '-' + startDate.getMonth();

      if (monthKey !== currentMonth) {
        currentMonth = monthKey;
        var divider = document.createElement('div');
        divider.className = 'events-month-divider';
        divider.textContent = MONTHS_FULL[startDate.getMonth()] + ' ' + startDate.getFullYear();
        eventsScroll.appendChild(divider);
      }

      var todayClass = isToday(startRaw) ? ' event-card--today' : '';
      var timeStr = event.start.dateTime ? formatTime(event.start.dateTime) : 'All day';
      var location = displayLocation(event.location);
      var descText = stripHtml(event.description);

      var card = document.createElement('a');
      card.className = 'event-card' + todayClass;
      card.href = event.htmlLink || '#';
      card.target = '_blank';
      card.style.textDecoration = 'none';
      card.innerHTML =
        '<div class="event-card__date-badge">' +
          '<span class="event-card__month">' + MONTHS[startDate.getMonth()] + '</span>' +
          '<span class="event-card__day">' + startDate.getDate() + '</span>' +
        '</div>' +
        '<div class="event-card__info">' +
          '<div class="event-card__title">' + escapeHtml(event.summary || 'Untitled Event') + '</div>' +
          '<div class="event-card__time">' + timeStr + '</div>' +
          (location ? '<div class="event-card__location">' + escapeHtml(location) + '</div>' : '') +
          (descText ? '<div class="event-card__description">' + escapeHtml(descText) + '</div>' : '') +
        '</div>';
      eventsScroll.appendChild(card);
    });
  }

  // When the calendar can't be reached, say so and point to the full
  // calendar rather than showing placeholder events.
  function renderUnavailable() {
    eventsLoading.remove();
    eventsScroll.innerHTML =
      '<div class="events-widget__empty">Upcoming events couldn\u2019t be loaded right now.<br>' +
      '<a class="events-widget__empty-link" href="&#x27; + calendarLink.href + &#x27;" target="_blank" rel="noopener">See all upcoming events \u2192</a></div>';
  }

  // Fetch live events; on failure, show the unavailable message
  if (API_KEY !== 'YOUR_GOOGLE_API_KEY_HERE' && CALENDAR_ID !== 'YOUR_CALENDAR_ID_HERE') {
    var now = new Date().toISOString();
    var url = 'https://www.googleapis.com/calendar/v3/calendars/' +
      encodeURIComponent(CALENDAR_ID) +
      '/events?key=' + API_KEY +
      '&timeMin=' + now +
      '&maxResults=15&singleEvents=true&orderBy=startTime';

    fetch(url)
      .then(function(res) {
        if (!res.ok) throw new Error('Calendar API error: ' + res.status);
        return res.json();
      })
      .then(function(data) {
        renderEvents(data.items);
      })
      .catch(function(err) {
        console.warn('Google Calendar fetch failed:', err);
        renderUnavailable();
      });
  } else {
    renderUnavailable();
  }

})();

/* Facebook SDK: renders the timeline into .fb-widget__plugin */
window.fbAsyncInit = function () {
  FB.init({ xfbml: true, version: 'v23.0' });
  FB.Event.subscribe('xfbml.render', function () {
    var frame = document.querySelector('.fb-widget__plugin iframe');
    // The SDK sizes the frame to what Facebook drew. Without a timeline
    // that is only the ~70px page header, so keep the follow card.
    if (frame && parseInt(frame.style.height, 10) > 150) {
      var widget = document.getElementById('fbWidget');
      widget.classList.add('fb-widget--live');
      widget.querySelector('.fb-widget__plugin').removeAttribute('aria-hidden');
    }
  });
};
