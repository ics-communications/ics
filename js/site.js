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

  /* Dropdowns. aria-expanded is the one record of what is open, for the
     mouse, touch and the keyboard, so only one can be open at a time.
     A mouse opens a menu by resting on it. A short wait before closing or
     switching lets the pointer cut a corner on its way into a wide panel. */
  var toggles = Array.prototype.slice.call(document.querySelectorAll('.ics-nav__toggle'));
  var hovered = null, timer;

  function closeDropdowns(except) {
    toggles.forEach(function (t) {
      if (t !== except) t.setAttribute('aria-expanded', 'false');
    });
  }

  function isOpen(t) { return t.getAttribute('aria-expanded') === 'true'; }

  toggles.forEach(function (toggle) {
    var item = toggle.closest('.ics-nav__item');
    toggle.addEventListener('click', function () {
      clearTimeout(timer);
      /* The first click on a menu the mouse just opened keeps it open. */
      var open = isOpen(toggle) && hovered !== toggle;
      hovered = null;
      closeDropdowns(toggle);
      toggle.setAttribute('aria-expanded', open ? 'false' : 'true');
    });
    item.addEventListener('pointerenter', function (e) {
      if (e.pointerType !== 'mouse') return;
      clearTimeout(timer);
      if (isOpen(toggle)) return;
      timer = setTimeout(function () {
        closeDropdowns(toggle);
        toggle.setAttribute('aria-expanded', 'true');
        hovered = toggle;
      }, toggles.some(isOpen) ? 180 : 60);
    });
    item.addEventListener('pointerleave', function (e) {
      if (e.pointerType !== 'mouse') return;
      clearTimeout(timer);
      timer = setTimeout(function () {
        if (!item.contains(document.activeElement) || hovered === toggle) toggle.setAttribute('aria-expanded', 'false');
        hovered = null;
      }, 280);
    });
    item.addEventListener('focusout', function (e) {
      if (!item.contains(e.relatedTarget) && !item.matches(':hover')) toggle.setAttribute('aria-expanded', 'false');
    });
  });

  document.addEventListener('click', function (e) {
    if (!e.target.closest('.ics-nav__item')) closeDropdowns();
  });

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (menu) closeMenu();
    clearTimeout(timer);
    toggles.forEach(function (toggle) {
      if (!isOpen(toggle)) return;
      toggle.setAttribute('aria-expanded', 'false');
      if (toggle.closest('.ics-nav__item').contains(document.activeElement)) toggle.focus();
    });
  });

  /* Links to other organizations open in a new tab. This site and the other
     ICS sites (faculty., courses., f2bf. and so on) open in the same one. */
  Array.prototype.forEach.call(document.querySelectorAll('a[href^="http"]'), function (a) {
    if (a.origin === location.origin || /(^|\.)icscanada\.edu$/.test(a.hostname)) return;
    if (!a.target) a.target = '_blank';
    if (a.target === '_blank' && a.rel.indexOf('noopener') === -1) a.rel = (a.rel + ' noopener').trim();
  });

  /* In a program's side navigation, mark the section being read. */
  var spots = Array.prototype.map.call(document.querySelectorAll('.program-nav__sections a'), function (a) {
    return { link: a, el: document.getElementById(a.getAttribute('href').split('#')[1]) };
  }).filter(function (s) { return s.el; });
  if (spots.length) {
    var queued = false;
    var mark = function () {
      queued = false;
      var line = window.innerHeight * 0.2, now = null;
      spots.forEach(function (s) { if (s.el.getBoundingClientRect().top <= line) now = s; });
      spots.forEach(function (s) {
        if (s === now) s.link.setAttribute('aria-current', 'true');
        else s.link.removeAttribute('aria-current');
      });
    };
    window.addEventListener('scroll', function () {
      if (!queued) { queued = true; requestAnimationFrame(mark); }
    }, { passive: true });
    mark();
  }
})();
