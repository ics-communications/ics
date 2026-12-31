# Site search

Search runs in the browser and uses no outside service. It reads
`search-index.json`, which `scripts/build_search_index.py` makes from the
site's own pages. On `main` the "Update search index" workflow rebuilds it
whenever a page changes, so do not edit it by hand.

- **Leave a page out:** add `<meta name="site-search" content="exclude">`.
- **Include a page marked noindex:** add `<meta name="site-search" content="include">`.
  The junior member handbook uses this.
- **Leave part of a page out:** put `data-search-ignore` on the element.
- **Forwarding pages** and pages marked noindex are left out already.
- **ICS sites hosted elsewhere** (courses, library, donations) are listed in
  `other-sites.json`. Edit that file by hand.
- **Words that mean the same thing** (cost and tuition) are in `SYN` at the top
  of `js/search.js`.

To see new pages in search on your own computer, run
`node scripts/build-chrome.mjs` and then `python3 scripts/build_search_index.py`.
To test, run `node tests/search.test.mjs` (needs Playwright).
