/* The side navigation of a degree program.

   A program's own pages have it in the markup. Pages that several programs
   share (tuition, financial aid, faculty and so on) hold one copy for each
   program in a <template>. A link from a program ends in ?program=ma, and
   this shows that program's copy. Without it the page is as it always was.

   Loaded without defer, right after the templates, so the page never
   appears first without its navigation. */
(function () {
  'use strict';
  var shell = document.querySelector('.program-shell');
  if (shell) {
    var asked = (new URLSearchParams(window.location.search).get('program') || '').toLowerCase();
    shell.querySelectorAll('template[data-program]').forEach(function (t) {
      if (t.getAttribute('data-program') !== asked) return;
      shell.insertBefore(t.content.cloneNode(true), shell.firstChild);
      shell.classList.add('program-shell--on');
    });
  }
  var nav = document.querySelector('.program-nav');
  if (!nav) return;

  /* Open beside the page, folded above it on a small screen. */
  var small = window.matchMedia('(max-width: 900px)'), box = nav.querySelector('details');
  function set() { box.open = !small.matches; }
  set();
  small.addEventListener('change', set);

  /* Links in the text to a shared page keep the program too. */
  function carry() {
    var shared = {};
    nav.querySelectorAll('a[href*="?program="]').forEach(function (a) { shared[a.pathname] = a.search; });
    document.querySelectorAll('main a[href]').forEach(function (a) {
      var href = a.getAttribute('href');
      if (nav.contains(a) || a.search || href.charAt(0) === '#' || a.origin !== nav.querySelector('a').origin || !shared[a.pathname]) return;
      var parts = href.split('#');
      a.setAttribute('href', parts[0] + shared[a.pathname] + (parts[1] ? '#' + parts[1] : ''));
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', carry); else carry();
})();
