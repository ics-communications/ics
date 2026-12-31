/* Behaviour every page shares: the header menus, and where links open.
   Loaded with defer from partials/head.html. */
(function () {
  'use strict';

  /* Phone menu */
  var burger = document.querySelector('.ics-burger');
  var menu = document.getElementById('mobileMenu');
  var header = document.querySelector('.ics-header');

  /* While the menu is open, the page behind it can't be reached. */
  function setPageInert(on) {
    Array.prototype.forEach.call(document.body.children, function (el) {
      if (el !== menu && el.tagName !== 'SCRIPT') el.inert = on;
    });
    document.body.style.overflow = on ? 'hidden' : '';
  }

  function openMenu() {
    menu.classList.add('is-open');
    burger.setAttribute('aria-expanded', 'true');
    setPageInert(true);
    menu.querySelector('.ics-mobile-menu__close').focus();
  }

  function closeMenu() {
    if (!menu.classList.contains('is-open')) return;
    menu.classList.remove('is-open');
    burger.setAttribute('aria-expanded', 'false');
    setPageInert(false);
    burger.focus();
  }

  if (burger && menu) {
    burger.addEventListener('click', openMenu);
    menu.querySelector('.ics-mobile-menu__close').addEventListener('click', closeMenu);
    menu.addEventListener('click', function (e) {
      if (e.target.closest('a')) closeMenu();
    });
    /* header.html adds is-wide when the full menu fits again. */
    window.addEventListener('resize', function () {
      if (header.classList.contains('is-wide')) closeMenu();
    });
  }

  /* Dropdowns open on hover in CSS. The arrow buttons open them for
     keyboards and touch screens. */
  var toggles = Array.prototype.slice.call(document.querySelectorAll('.ics-nav__toggle'));

  function closeDropdowns(except) {
    toggles.forEach(function (t) {
      if (t !== except) t.setAttribute('aria-expanded', 'false');
    });
  }

  toggles.forEach(function (toggle) {
    var item = toggle.closest('.ics-nav__item');
    toggle.addEventListener('click', function () {
      var open = toggle.getAttribute('aria-expanded') === 'true';
      closeDropdowns(toggle);
      item.classList.remove('is-dismissed');
      toggle.setAttribute('aria-expanded', open ? 'false' : 'true');
    });
    item.addEventListener('mouseleave', function () { item.classList.remove('is-dismissed'); });
    item.addEventListener('focusout', function (e) {
      if (!item.contains(e.relatedTarget)) toggle.setAttribute('aria-expanded', 'false');
    });
  });

  document.addEventListener('click', function (e) {
    if (!e.target.closest('.ics-nav__item')) closeDropdowns();
  });

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (menu) closeMenu();
    toggles.forEach(function (toggle) {
      var item = toggle.closest('.ics-nav__item');
      if (toggle.getAttribute('aria-expanded') === 'true') {
        toggle.setAttribute('aria-expanded', 'false');
        if (item.contains(document.activeElement)) toggle.focus();
      }
      if (item.matches(':hover')) item.classList.add('is-dismissed');
    });
  });

  /* Links to other organizations open in a new tab. This site and the other
     ICS sites (faculty., courses., f2bf. and so on) open in the same one. */
  Array.prototype.forEach.call(document.querySelectorAll('a[href^="http"]'), function (a) {
    if (a.origin === location.origin || /(^|\.)icscanada\.edu$/.test(a.hostname)) return;
    if (!a.target) a.target = '_blank';
    if (a.target === '_blank' && a.rel.indexOf('noopener') === -1) a.rel = (a.rel + ' noopener').trim();
  });
})();
