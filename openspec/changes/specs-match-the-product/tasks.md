# Tasks

Each is settled with the maintainer before the next. Verified by reading the change against the code, and by `openspec validate <change> --strict`.

## 1. Out of date: done or moved

- [x] 1.1 `posthog-js-capture`: the capture, heatmaps and request events are built. Bug replays had stopped, errors were counted twice, and a site with no analytics source loaded posthog-js; all three fixed. Verified by `bug-capture.test.mts` and `serve-reports.test.mts`.
- [x] 1.2 `article-tts`: three of its four open tasks were built and are ticked with their proof. It stays open for one: the provider's whole path with a funded account (its 1.18).
- [ ] 1.3 `isolated-test-stacks`: the job is in the workflow; a green run of it is left.
- [ ] 1.4 `typescript-throughout`: every open task moved to `framework-finish`. Not filed: it requires that a type error fails the build, and its own test (`typecheck.test.mts`) fails on 26 errors in the tests.
- [x] 1.5 `specify-every-module`: filed. Each new specification given its purpose, 21 moved tests named where they now are, and every test they name run. `static-site.test.mts` passes only once it looks for the sites' configuration by its present name.

## 2. Waiting on a decision

- [ ] 2.1 `prism-provider-adapter`: it removes a provider that payment plans were later built on. Keep it, change it or withdraw it.
- [ ] 2.2 `public-history-carries-no-site`: which history to publish.

## 3. Built, with a last check left

- [ ] 3.1 `payment-plans`: every store, checkout, membership and payment-plan test passes on the test stack. Left: a term on a local Hyperswitch, and the billing view mid-commitment on Stripe test mode.
- [ ] 3.2 `payment-provider-abstraction`: the incremental charge is built and proven against Stripe. Left: the usage page's own card verification, which needs a test publishable key.
- [x] 3.3 `offer-once-per-person`: the admin's editor shows the switch on a one-off offer and not on a subscription. Filed.
- [ ] 3.4 `social-promotion`
- [x] 3.5 `heatmap-build-mode-scope`: both questions settled: heatmaps work wherever the content is kept, and a redrawn page keeps its scroll depth. Verified by `heatmap-built.e2e.mts` and `bug-capture.test.mts`; filed.
- [x] 3.6 `print-interior-in-the-browser`: set on a built site while its preview was being made, with no error. Filed.
- [x] 3.7 `book-summaries-without-text`: the print page offers such a book its summary edition alone. Filed.
- [ ] 3.8 `serve-with-nginx`
- [ ] 3.9 `prerender-never-blank`

## 4. Real work left: the list made true, the work stays where it is

- [ ] 4.1 `verify-payment-journeys`
- [ ] 4.2 `reader-block-in-emails`
- [ ] 4.3 `milestone-coaching-funnels`
- [ ] 4.4 `framework-finish`
- [ ] 4.5 `modules-as-packages`
- [ ] 4.6 `applications-and-intro-calls`
- [ ] 4.7 `static-rendering`
- [x] 4.8 `pages-load-only-what-they-show`: its two open tasks were done by `slash-addresses` and moved to `static-rendering`. Filed.
- [ ] 4.9 `kept-tables-lose-their-triggers`

## 5. File the finished changes

- [ ] 5.1 The finished changes (56, and each settled above as it closes), oldest first, each read against the code as it is filed. Verified by `openspec validate --specs --strict` after each group, and a count of their requirements in the main specifications.
- [x] 5.2 `spec-upkeep.test.mts` names a finished change that is not filed. Verified by the test over a fixture with one finished and one in progress, then over this repository.
- [x] 5.3 The contributor guide says how a change is settled and filed. Verified by the docs check.

## 6. Faults found while checking, each fixed under its own approval

- [x] 6.1 The support pop-up message never appeared: its messages were read once, before they had loaded. It now waits for them. Verified on a built site: shown after reading down the page (5 s) and by time (30 s).
- [x] 6.2 On a page with one audio track, the player covered the title and left a gap below itself. It rises by a set distance now. Verified by measuring nine media pages at 1440, 768 and 390: clear of the words, and the same gap below each.
- [x] 6.3 The print page waits for a set already being made. Verified with 3.6, `print-jobs-db.test.mts` (30) and `print-cloud.test.mts` (45).
- [x] 6.4 The print page offers a summaries-only book its summary edition alone. Verified on a built site.
- [x] 6.5 An embedded form and the account page's header are taken over as they were drawn. Verified by `hydration.test.mts`: 99 pages.
- [x] 6.6 Both headings use the heading font. Verified by `heading-face.test.mts`.
- [ ] 6.7 The failing check in `e2e-runner.test.mts` was the register of tests: three were not registered to run, two functions had no test named, and two tests read as reaching a stack wrongly. Corrected; `test-coverage.test.mts` passes 10 of 10. Left: `e2e-runner.test.mts` run again.
