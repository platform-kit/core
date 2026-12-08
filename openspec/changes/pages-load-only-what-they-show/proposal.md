# Proposal

## Why

A visitor waits for the whole site before seeing one page. The build writes every public page as finished HTML, but the browser is not allowed to show it:

- **The finished page is hidden.** A page with a running A/B test is hidden from every visitor, and every page is hidden from a browser with a saved sign-in, until the app has started, or for three seconds.
- **All content is compiled into the code.** Every article, book, course, quiz, form, product and page is in the JavaScript every visitor downloads, because the app needs the whole site in memory to take over any page.
- **In cloud mode, the whole library is fetched again** from the backend before the app starts, so a published edit can show without a rebuild.

The result is a long blank wait on every page, which grows with the size of the site.

## What Changes

The design is **static site generation with per-page payloads and code split by page**, with **incremental static regeneration** where PlatformKit runs a server and **stale-while-revalidate** on a static host.

- **A page shows the moment it arrives.** Nothing hides the finished HTML. Every variant of a running A/B test is in the page, and a small inline script shows the visitor's own before the first paint. A signed-in visitor sees the page at once; only the parts that are theirs (the account menu, their own progress) fill in afterwards.
- **Each page carries only its own data.** The build writes a small payload file beside each page holding only what that page shows. No content is compiled into the code, and the build fails if any is.
- **The app takes over a page from that page's payload**, and code is split by page, so moving to another page loads that page's code and payload only.
- **Nothing is loaded up front that the page does not show.** There is no whole-collection fetch at startup. Anything beyond the current page loads when someone goes to it; the search index loads the first time someone searches.
- **A published edit shows without a rebuild:**
  - **where PlatformKit runs a server**, publishing regenerates the affected pages and their payloads (incremental static regeneration, the renderer and purge of `static-rendering`);
  - **on a static host**, publishing writes the changed pages' payloads and a small version manifest to storage. The visitor sees the page as built at once; a background check of the manifest fetches newer content only when something changed, and shows it on the next page drawn; the page on screen never changes. A deploy hook can still rebuild the pages in the background.

**Non-goals:** islands or partial hydration; server rendering of signed-in pages.

## Capabilities

### New Capabilities

- `page-delivery`: how a page reaches the visitor: shown at once, carrying only its own data, taken over from that data, loading nothing else until asked, and updated after a publish.

### Modified Capabilities

- `cloud-content`: a published edit reaches the site through per-page payloads and a version manifest, not by loading every row at boot.

## Impact

- The app's boot (`theme/src/main.ts`, `app.ts`), the content modules (`#content`, `lib/content-live`), the prerender (`build/prerender-app.mts`, `entry-server.ts`), the landing page's experiment handling, search, and the publish path in the backend.
- Supersedes the experiment guard added by `prerender-never-blank`, and replaces the member guard's three-second lift: a signed-in visitor's page stays hidden until it is drawn, so they never see the guest's page.
- Builds on `static-rendering`; its renderer and purge (tasks 2.1–2.2) are the server half of regeneration.
