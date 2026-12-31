/* Landing page: deep links into the page, and the Facebook timeline. */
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
