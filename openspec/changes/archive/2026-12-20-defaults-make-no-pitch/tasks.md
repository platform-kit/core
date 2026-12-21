# Tasks

- [x] 1.1 The site's part first: every line the defaults lose is in the site's own strings, and its merged strings are identical before and after (6,657 fields compared)
- [x] 1.2 The theme's and the support module's defaults changed as listed in the design
- [x] 1.3 The store home, the product page and the bag draw nothing for a blank line; the print module's fallbacks, the preview page and the order email's sample use the new words
- [x] 1.4 The demo and the docs reworded
- [x] 2.1 The strings (34 checks, on the demo and on the site), print and sell-rules (27) tests, the type check and the docs check (99 pages) pass. The print parity test failed before this change on an error message that names the typesetter; it now looks for imports only (13 passed)
- [x] 2.2 The store home, a product, the bag, the sessions page and an article's close rendered from the defaults at 1280 px light and 390 px dark
- [x] 2.3 `platformkit rehearse --only demo` passes (503 s)
