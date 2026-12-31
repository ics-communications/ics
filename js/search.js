/* Site search.

   Two views share this file:
   - any <a data-site-search> opens a search dialog. Without JavaScript it is
     a plain link to the results page.
   - search/index.html is the full results page, at search/?q=words.

   Both read search/search-index.json, which scripts/build_search_index.py
   makes from the pages themselves. It is fetched the first time someone
   searches. Every address is worked out from this script's own address, so
   the site works at a domain root and under a preview path alike. */
(function () {
  'use strict';

  var doc = document;
  var ROOT = new URL('../', doc.currentScript.src).href;
  var PAGE = ROOT + 'search/';

  /* ---------------------------------------------------------- words */
  // What people type, and the words the pages use for it.
  var SYN = {
    student: ['junior member'], teacher: ['senior member', 'faculty'], professor: ['faculty', 'senior member'],
    faculty: ['senior member'], instructor: ['faculty', 'senior member'], supervisor: ['mentor'], advisor: ['mentor'],
    cost: ['fee'], price: ['fee'], fee: ['tuition'], tuition: ['fee'],
    pay: ['payment', 'tuition'], scholarship: ['financial aid', 'bursary'], bursary: ['financial aid', 'scholarship'],
    funding: ['financial aid', 'scholarship'], loan: ['osap', 'financial aid'],
    apply: ['application', 'admission'], application: ['apply', 'admission'], admission: ['apply'],
    requirement: ['prerequisite'], online: ['on-line', 'zoom'], remote: ['online', 'zoom'], distance: ['online'],
    master: ['ma'], doctorate: ['phd'], doctoral: ['phd'], phd: ['doctoral', 'doctorate'],
    deadline: ['due'], date: ['deadline', 'calendar'], calendar: ['term dates'], schedule: ['timetable', 'calendar'],
    timetable: ['schedule'], course: ['seminar'], class: ['course', 'seminar'], syllabus: ['syllabi'],
    job: ['employment'], career: ['employment'], hiring: ['employment'], staff: ['employee'],
    give: ['donate', 'donation'], donation: ['donate', 'giving'], donate: ['donation', 'giving'],
    phone: ['telephone'], address: ['street'], contact: ['email', 'telephone'], visa: ['study permit', 'international'],
    drop: ['withdraw'], grade: ['evaluation'], thesis: ['theses', 'dissertation'], dissertation: ['thesis', 'theses']
  };
  // Words that count as much as the one typed: here, "cost" is a question about tuition.
  var SAME = { phd: ['ph.d'], ma: ['m.a', 'master of arts'], jm: ['junior member'], cost: ['tuition'], price: ['tuition'] };
  var STOP = {};
  ('a an and are as at be by can could did do does for from get have how i in into is it its me my of on or our '
    + 'should so than that the their there this to us was we what when where which who why will with would you your '
    + 'about know want find much many').split(' ').forEach(function (w) { STOP[w] = 1; });

  // Lower case without accents. One character in, one out, so a position in
  // the folded text is the same position in the original.
  function fold(s) {
    return s.replace(/[^\x00-\x7f]/g, function (c) {
      if (c === '\u2019' || c === '\u2018') return "'";
      return c.normalize('NFD').charAt(0);
    }).replace(/[A-Z]/g, function (c) { return c.toLowerCase(); });
  }
  function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  // A word matches from its start. Short ones must match whole, or "ma"
  // would find "mail" and "art" would find "article".
  function pattern(word, loose) {
    return '(?:^|[^a-z0-9])(' + esc(word).replace(/ /g, '\\s+') + ')'
      + (word.length <= 3 && !loose ? '(?![a-z0-9])' : '');
  }
  function singular(w) {
    if (/ies$/.test(w) && w.length > 4) return w.slice(0, -3) + 'y';
    if (/(ss|us|is)$/.test(w) || w.length < 4) return w;
    return w.replace(/s$/, '');
  }

  function parse(q) {
    var words = [], kept = [], m, re = /"([^"]+)"|(\S+)/g;
    while ((m = re.exec(q))) {
      var w = fold(m[1] || m[2]).replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '').replace(/\s+/g, ' ');
      if (/^([a-z]{1,2}\.)+[a-z]$/.test(w)) w = w.replace(/\./g, '');   // Ph.D, M.A
      if (!w) continue;
      words.push(w);
      if (m[1] || !STOP[w]) kept.push(w);
    }
    return kept.length ? kept : words;
  }

  // Everything that counts as a match for one typed word, with its weight.
  function variants(w) {
    var one = singular(w), out = [], seen = {};
    function put(list, weight, loose) {
      (list || []).forEach(function (x) {
        if (seen[x]) return;
        seen[x] = 1;
        var src = pattern(x, loose);
        // "MA" is only part of the name in "MA-EL", so that counts for half.
        if (x.length <= 3 && !loose) {
          out.push({ word: x, weight: weight, src: src + '(?!-[a-z0-9])' });
          out.push({ word: x, weight: weight / 2, src: src });
        } else out.push({ word: x, weight: weight, src: src });
      });
    }
    put([w], 1);
    put([one, one + 's'], 1);
    put(SAME[one], 1);
    put(SYN[w] || SYN[one], 0.5);
    return out;
  }

  /* ---------------------------------------------------------- index */
  var pages = null, loading = null;

  function load() {
    if (loading) return loading;
    loading = fetch(ROOT + 'search/search-index.json').then(function (r) {
      if (!r.ok) throw new Error('Search index: ' + r.status);
      return r.json();
    }).then(function (data) {
      pages = data.pages.map(function (p) {
        return {
          url: p.x ? p.u : ROOT + p.u, away: !!p.x, title: p.t, area: p.a, desc: p.d,
          ft: fold(p.t), fd: fold(p.d), fu: fold(p.u),
          sections: p.s.map(function (s) {
            return { head: s[0], id: s[1], text: s[2], fh: fold(s[0]), fx: fold(s[2]) };
          })
        };
      });
    }).catch(function (e) { loading = null; throw e; });
    return loading;
  }

  function count(src, s, cap) {
    var n = 0, re = new RegExp(src, 'g');
    while (n < cap && re.exec(s)) n++;
    return n;
  }

  // How well one page answers one word; also scores each of its sections.
  function weigh(p, vars, secScores) {
    var best = 0;
    vars.forEach(function (v) {
      var re = new RegExp(v.src), s = 0, hits = 0, head = 0, size = 0;
      if (re.test(p.ft)) s += 14;
      if (re.test(p.fd)) s += 4;
      if (!p.away && re.test(p.fu)) s += 4;
      p.sections.forEach(function (sec, i) {
        var inHead = re.test(sec.fh), n = count(v.src, sec.fx, 8);
        size += sec.fx.length;
        hits += n;
        if (inHead) head = 5;
        secScores[i] += v.weight * ((inHead ? 6 : 0) + 3 * n / (n + 2));
      });
      // Repeats count for less and less, and for less again on a long page.
      s += head + (hits ? 5 * hits / (hits + 1 + size / 4000) : 0);
      best = Math.max(best, s * v.weight);
    });
    return best;
  }

  function run(words) {
    var sets = words.map(variants);
    // A short word that nothing contains whole is probably half typed.
    sets.forEach(function (vars, i) {
      var w = words[i];
      if (w.length > 3 || w.length < 2) return;
      var whole = vars.some(function (v) {
        var re = new RegExp(v.src);
        return pages.some(function (p) { return re.test(p.ft) || re.test(p.fd) || p.sections.some(function (s) { return re.test(s.fh) || re.test(s.fx); }); });
      });
      if (!whole) vars[0].src = pattern(w, true);
    });
    var found = [];
    var df = words.map(function () { return 0; });
    pages.forEach(function (p, order) {
      var secScores = p.sections.map(function () { return 0; });
      var per = sets.map(function (vars, i) {
        var s = weigh(p, vars, secScores);
        if (s) df[i]++;
        return s;
      });
      var matched = per.filter(Boolean).length;
      if (matched) found.push({ page: p, per: per, matched: matched, sec: secScores, order: order });
    });
    var phrase = words.join(' ');
    found.forEach(function (h) {
      h.score = h.per.reduce(function (sum, s, i) {
        return sum + s * Math.log(1 + pages.length / (df[i] || 1));   // rare words say more
      }, 0);
      // A single work in the portal comes after the site's own pages, unless
      // its title is what was typed.
      if (/research\/portal\/./.test(h.page.url)) h.score *= 0.5;
      if (h.page.ft === phrase) h.score += 30;
      else if (words.length > 1 && h.page.ft.indexOf(phrase) >= 0) h.score += 15;
    });
    var most = found.reduce(function (n, h) { return Math.max(n, h.matched); }, 0);
    return {
      hits: found.filter(function (h) { return h.matched === most; })
        .sort(function (a, b) { return b.score - a.score || a.order - b.order; }),
      partial: most < words.length,
      missing: words.filter(function (w, i) { return !df[i]; }),
      marks: sets.reduce(function (all, vars) { return all.concat(vars.map(function (v) { return v.src; })); }, []),
      // the words as typed, which a snippet shows ahead of a synonym
      typed: sets.reduce(function (all, vars) {
        return all.concat(vars.filter(function (v) { return v.weight === 1; }).map(function (v) { return v.src; }));
      }, [])
    };
  }

  // One slip: a letter wrong, missing, extra, or two swapped.
  function near(a, b) {
    if (a === b || Math.abs(a.length - b.length) > 1) return false;
    var i = 0, j = 0;
    while (i < a.length && a[i] === b[i]) i++;
    while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
    var ra = a.length - i - j, rb = b.length - i - j;
    return (ra <= 1 && rb <= 1) || (ra === 2 && rb === 2 && a[i] === b[i + 1] && a[i + 1] === b[i]);
  }
  var vocab = null;
  function correct(w) {
    if (w.length < 4) return w;
    if (!vocab) {
      vocab = {};
      pages.forEach(function (p) {
        [p.ft, p.ft, p.fd].concat(p.sections.map(function (s) { return s.fh + ' ' + s.fx; })).join(' ')
          .split(/[^a-z0-9]+/).forEach(function (x) { if (x.length > 3) vocab['$' + x] = (vocab['$' + x] || 0) + 1; });
      });
    }
    var best = w, top = 0;
    Object.keys(vocab).forEach(function (k) {
      if (vocab[k] > top && near(w, k.slice(1))) { top = vocab[k]; best = k.slice(1); }
    });
    return best;
  }

  function search(q) {
    var words = parse(q);
    if (!words.length) return null;
    var res = run(words);
    if (res.missing.length) {
      var fixed = words.map(function (w) { return res.missing.indexOf(w) >= 0 ? correct(w) : w; });
      if (fixed.join(' ') !== words.join(' ')) {
        res = run(fixed);
        res.instead = fixed.join(' ');
      }
    }
    return res;
  }

  /* ---------------------------------------------------------- results */
  function el(tag, cls, text) {
    var n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }

  function marked(parent, text, marks) {
    var f = fold(text), re = new RegExp(marks.join('|'), 'g'), last = 0, m;
    while ((m = re.exec(f))) {
      var hit = m.slice(1).filter(Boolean)[0];
      var at = m.index + m[0].length - hit.length;
      parent.appendChild(doc.createTextNode(text.slice(last, at)));
      parent.appendChild(el('mark', '', text.slice(at, at + hit.length)));
      last = at + hit.length;
    }
    parent.appendChild(doc.createTextNode(text.slice(last)));
    return parent;
  }

  function cut(text, marks, typed) {
    var f = fold(text);
    var m = new RegExp(typed.join('|')).exec(f) || new RegExp(marks.join('|')).exec(f);
    var from = m ? Math.max(0, m.index - 60) : 0;
    var to = Math.min(text.length, from + 180);
    while (from > 0 && /\S/.test(text[from - 1])) from--;
    while (to < text.length && /\S/.test(text[to])) to++;
    return (from ? '\u2026 ' : '') + text.slice(from, to).trim() + (to < text.length ? ' \u2026' : '');
  }

  function item(h, marks, typed) {
    var p = h.page, li = el('li', 'search-hit');
    var ranked = p.sections.map(function (s, i) { return { s: s, n: h.sec[i], i: i }; })
      .filter(function (x) { return x.n > 0; })
      .sort(function (a, b) { return b.n - a.n || a.i - b.i; });
    var a = el('a', 'search-hit__link');
    a.href = p.url;
    if (p.area) a.appendChild(el('span', 'search-hit__area', p.area));
    a.appendChild(marked(el('span', 'search-hit__title'), p.title, marks));
    var any = new RegExp(marks.join('|')), exact = new RegExp(typed.join('|'));
    function having(re) { return ranked.filter(function (x) { return re.test(x.s.fx); })[0]; }
    var body = p.away || any.test(p.fd) ? p.desc
      : (having(exact) || having(any) || { s: { text: p.desc } }).s.text;
    if (body) a.appendChild(marked(el('span', 'search-hit__text'), cut(body, marks, typed), marks));
    li.appendChild(a);
    // Straight to the right part of a long page.
    var seen = {}, places = ranked.filter(function (x) {
      if (!x.s.id || !x.s.head || seen[x.s.id]) return false;
      return (seen[x.s.id] = true);
    }).slice(0, 3);
    if (places.length && p.sections.length > 3) {
      var ul = el('ul', 'search-hit__places');
      ul.setAttribute('aria-label', 'In ' + p.title);
      places.forEach(function (x) {
        var pl = el('li'), link = marked(el('a'), x.s.head, marks);
        link.href = p.url + '#' + encodeURIComponent(x.s.id);
        pl.appendChild(link);
        ul.appendChild(pl);
      });
      li.appendChild(ul);
    }
    return li;
  }

  /* Wire one form, status line and list together. opts.max limits the list
     (the dialog); opts.after runs once a search has been shown. */
  function view(box, opts) {
    var input = box.querySelector('input[type="search"]');
    var status = box.querySelector('.search-status');
    var list = box.querySelector('.search-hits');
    var timer = 0, turn = 0, last = null;

    function show(q) {
      var mine = ++turn;
      q = q.trim();
      last = q;
      if (!q) {
        list.textContent = '';
        status.textContent = '';
        if (opts.after) opts.after('', 0);
        return;
      }
      if (!pages) status.textContent = 'Searching\u2026';
      load().then(function () {
        if (mine !== turn) return;             // a newer search has started
        var res = search(q), n = res ? res.hits.length : 0, shown = opts.max || 50;
        list.textContent = '';
        if (n) res.hits.slice(0, shown).forEach(function (h) { list.appendChild(item(h, res.marks, res.typed)); });
        var quoted = '\u201c' + q + '\u201d';
        if (!n) status.textContent = 'Nothing matches ' + quoted + '. Try fewer words, or a more general one.';
        else if (res.instead) status.textContent = 'Nothing matches ' + quoted + '. Showing results for \u201c' + res.instead + '\u201d.';
        else if (res.partial) status.textContent = 'No page has all of those words. Showing pages with some of them.';
        else status.textContent = n + (n === 1 ? ' page matches ' : ' pages match ') + quoted
          + (n > shown ? '. The best ' + shown + ' are shown.' : '.');
        if (opts.after) opts.after(q, n);
      }).catch(function () {
        if (mine !== turn) return;
        list.textContent = '';
        last = null;
        status.textContent = 'Search could not load. Check your connection and try again.';
        if (opts.after) opts.after(q, 0);
      });
    }

    input.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(function () { if (input.value.trim() !== last) show(input.value); }, 150);
    });
    // Arrow keys step through the results; Tab works as usual.
    box.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      var links = Array.prototype.slice.call(list.querySelectorAll('.search-hit__link'));
      var here = doc.activeElement === input ? -1
        : links.indexOf((doc.activeElement.closest('.search-hit') || box).querySelector('.search-hit__link'));
      if (!links.length || (here < 0 && doc.activeElement !== input)) return;
      var to = here + (e.key === 'ArrowDown' ? 1 : -1);
      if (to < -1 || to >= links.length) return;
      e.preventDefault();
      if (to < 0) input.focus(); else links[to].focus();
    });
    return { input: input, show: function (q) { clearTimeout(timer); show(q); } };
  }

  /* ---------------------------------------------------------- dialog */
  var dialog = null, box = null, opener = null;

  function build() {
    dialog = el('dialog', 'search-dialog');
    dialog.setAttribute('aria-label', 'Search this site');
    dialog.innerHTML = '<div class="search-dialog__panel">'
      + '<form class="search-form" role="search" method="get">'
      + '<label class="search-form__label" for="site-search-q">Search this site</label>'
      + '<div class="search-form__row"><input class="search-form__input" id="site-search-q" type="search" name="q" '
      + 'autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="search">'
      + '<button class="search-form__go" type="submit">Search</button></div></form>'
      + '<button class="search-dialog__close" type="button" aria-label="Close search"><span aria-hidden="true">\u00d7</span></button>'
      + '<p class="search-status" role="status"></p>'
      + '<ol class="search-hits" role="list"></ol>'
      + '<a class="search-dialog__all" hidden>See all results</a></div>';
    dialog.querySelector('form').action = PAGE;
    var all = dialog.querySelector('.search-dialog__all');
    box = view(dialog, { max: 6, after: function (q, n) {
      all.hidden = n <= 6;
      all.href = PAGE + '?q=' + encodeURIComponent(q);
    } });
    dialog.querySelector('.search-dialog__close').addEventListener('click', function () { dialog.close(); });
    dialog.addEventListener('click', function (e) {
      if (e.target === dialog) dialog.close();                       // the backdrop
      // A result on this same page only moves the page, so get out of its way.
      else if (e.target.closest('.search-hits a')) setTimeout(function () { if (dialog.open) dialog.close(); }, 0);
    });
    // One press closes it. Left alone, the first press only empties the box.
    dialog.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || e.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      dialog.close();
    });
    dialog.addEventListener('close', function () {
      doc.documentElement.classList.remove('search-is-open');
      // Opened from the phone menu, which has closed since: use the header's link.
      var back = [opener].concat(Array.prototype.slice.call(doc.querySelectorAll('a[data-site-search]')))
        .filter(function (a) { return a && a.getClientRects().length; })[0];
      if (back) back.focus({ preventScroll: true });
    });
    doc.body.appendChild(dialog);
  }

  doc.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[data-site-search]');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    var main = doc.querySelector('[data-search-page] input[type="search"]');
    if (main) { e.preventDefault(); main.focus(); main.select(); return; }
    if (!window.HTMLDialogElement) return;                           // follow the link
    e.preventDefault();
    if (!dialog) build();
    opener = a;
    dialog.showModal();
    doc.documentElement.classList.add('search-is-open');
    box.input.focus();
    box.input.select();
    load().catch(function () {});                                    // a search will say so
  });

  /* ---------------------------------------------------------- results page */
  function start() {
    var page = doc.querySelector('[data-search-page]');
    if (!page) return;
    var form = page.querySelector('form');
    var title = doc.title;
    var full = view(page, { after: function (q) {
      doc.title = q ? q + ' | ' + title : title;
      // Keep the address in step, so a result can be left and come back to.
      history.replaceState(null, '', q ? '?q=' + encodeURIComponent(q) : location.pathname);
    } });
    form.addEventListener('submit', function (e) { e.preventDefault(); full.show(full.input.value); });
    var q = new URLSearchParams(location.search).get('q') || '';
    full.input.value = q;
    if (q) full.show(q); else full.input.focus();
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
})();
