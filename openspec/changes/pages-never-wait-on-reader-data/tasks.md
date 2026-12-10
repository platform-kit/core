## 1. The wait

- [x] 1.1 `pageQuery` and `firstLoad` wait at most 300 ms in the browser; the server render is unchanged
- [x] 1.2 `pageQuery` draws data seen earlier in the visit at once and refreshes it behind
- [x] 1.3 The progress bar covers the wait inside the page swap (`<Suspense>` pending), not only the code and data file
- [x] 1.4 The backend client loads in idle time after the page has loaded
- [x] 1.5 Prefetch starts a page's reader queries through its `preload`

## 2. The screens

- [x] 2.1 Every kit screen that calls `pageQuery` or `firstLoad` holds its space with a placeholder and never shows an empty message before the answer (theme, courses, funnels)

## 3. Proof

- [x] 3.1 `page-wait.test.mts`: a backend delayed 2 s; the page is shown within the grace window; a fast answer draws once; a cached answer draws at once; the bar appears
- [x] 3.2 A site served locally (the dev server), opened in a browser with every backend call held 2 s, shows the page on a click within 450 ms, with the bar and a placeholder
- [x] 3.3 Documentation: the page-delivery page of the documentation site
