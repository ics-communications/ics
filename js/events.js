/* Events list, written into the page by scripts/sync-events.mjs. Removes
   events that have ended since the last sync and marks today's. */
(function () {
  'use strict';
  var now = new Date();
  var today = now.getFullYear() + '-' + ('0' + (now.getMonth() + 1)).slice(-2) + '-' + ('0' + now.getDate()).slice(-2);

  Array.prototype.forEach.call(document.querySelectorAll('.event-card[data-over]'), function (card) {
    var over = card.getAttribute('data-over');
    /* A bare date is an all-day event's first day after it ends. */
    if (over.length === 10 ? over <= today : new Date(over) <= now) card.remove();
    else if (card.getAttribute('data-start') === today) card.classList.add('event-card--today');
  });

  Array.prototype.forEach.call(document.querySelectorAll('.events-month-divider'), function (d) {
    var next = d.nextElementSibling;
    if (!next || next.classList.contains('events-month-divider')) d.remove();
  });
})();
