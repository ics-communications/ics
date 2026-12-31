/* Research Portal filters. The address keeps the choice, so a filtered list
   can be linked to: research/portal/?type=book&person=...&q=... */
(function () {
  'use strict';
  var form = document.getElementById('rp-filter');
  if (!form) return;
  var items = Array.prototype.slice.call(document.querySelectorAll('.rp-item'));
  var kinds = Array.prototype.slice.call(form.querySelectorAll('[data-type]'));
  var count = document.getElementById('rp-count');
  var none = document.getElementById('rp-none');
  var asked = new URLSearchParams(window.location.search);
  var type = '';

  function fold(s) {
    return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2018\u2019]/g, "'").toLowerCase();
  }
  var texts = items.map(function (i) { return fold(i.textContent); });

  function setType(value) {
    type = kinds.some(function (k) { return k.getAttribute('data-type') === value; }) ? value : '';
    kinds.forEach(function (k) { k.setAttribute('aria-pressed', String(k.getAttribute('data-type') === type)); });
  }

  function apply(save) {
    var words = fold(form.q.value).split(/\s+/).filter(Boolean);
    var person = form.person.value;
    var shown = 0;
    items.forEach(function (item, n) {
      var ok = (!type || item.getAttribute('data-types').split(' ').indexOf(type) > -1)
        && (!person || item.getAttribute('data-people').split('|').indexOf(person) > -1)
        && words.every(function (w) { return texts[n].indexOf(w) > -1; });
      item.hidden = !ok;
      if (ok) shown += 1;
    });
    count.textContent = shown === 1 ? '1 work' : shown + ' works';
    none.hidden = shown > 0;
    if (!save) return;
    var to = new URLSearchParams();
    if (type) to.set('type', type);
    if (person) to.set('person', person);
    if (form.q.value.trim()) to.set('q', form.q.value.trim());
    var query = to.toString();
    window.history.replaceState(null, '', window.location.pathname + (query ? '?' + query : ''));
  }

  kinds.forEach(function (k) {
    k.addEventListener('click', function () { setType(k.getAttribute('data-type')); apply(true); });
  });
  form.addEventListener('input', function () { apply(true); });
  form.addEventListener('submit', function (e) { e.preventDefault(); });
  document.getElementById('rp-reset').addEventListener('click', function () {
    form.reset(); setType(''); apply(true); form.q.focus();
  });

  setType(asked.get('type') || '');
  form.person.value = asked.get('person') || '';
  if (form.person.selectedIndex < 0) form.person.value = '';
  form.q.value = asked.get('q') || '';
  form.hidden = false;
  apply(false);
})();
