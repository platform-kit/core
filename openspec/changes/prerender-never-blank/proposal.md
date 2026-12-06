# Proposal

## Why

On Render a file is served only at its exact address, and the host's fallback rewrites `/x` to `/x/index.html`. A page the prerender could not bake (a timeout, an app that never drew) got no file, so its address answered with an empty 200: a blank page in production, with only a line in the build log. Separately, a page under a running A/B test was baked with whichever variant the build's browser was dealt, so a visitor dealt the other variant saw the baked one first and then watched the app swap it.

## What Changes

- However the prerender ends, every route it was given has a non-empty page or the build fails, so a deploy never publishes an empty address.
- A page the prerender cannot bake is written as the app shell, which draws it in the browser, and the build warns with each address and its error. `PRERENDER=strict` still fails the build.
- A baked page whose landing page shows a variant dealt by a running experiment carries a style that hides `#app` until the landing page has drawn the visitor's own variant, lifted by a timer after three seconds regardless. The baked copy stays in the HTML.
- Every page the app keeps is written whole, body and head, as an anonymous visitor gets it, so search engines and other bots read public pages such as the course catalogue without running a script. A signed-in member's browser keeps that guest page hidden until the app has drawn their own.

**Non-goals:** an address the build cannot know (a mistyped URL) on Render still answers empty; Render's rules cannot fall back on a missing file. Server-side variant assignment.

## Capabilities

### Modified Capabilities

- `build-and-dev`: the prerender never leaves a known address empty, never shows the other variant of a running page experiment first, and writes every public page readable without a script.
