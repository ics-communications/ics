/* Landing page: deep links into the page. */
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
})();
