# Proposal

## Why

The site's fonts came from Google's servers through a stylesheet link. The browser painted every page in a system face first and swapped to the site's type when the files arrived, so the text visibly changed font on every load.

## What Changes

- Every Google Fonts stylesheet link in the page head (the kit's own, for the faces chosen in the site's settings, and any a site adds) is fetched once by the dev server and the build, and its font files are kept in a cache.
- The links are replaced by their `@font-face` rules, written into the head and pointing at the site's own `/_fonts/` address, which the dev server answers and the build copies into its output.
- The upright latin file of each chosen face (display, body, mono) is preloaded, so the type arrives with the page.
- Nothing names a font: the faces come from the site's settings and its own links. If Google cannot be reached, the links stay as they were.

**Non-goals:** metric-matched fallback faces; subsetting beyond what Google serves.

## Capabilities

### New Capabilities

- `site-fonts`: how the site's typefaces reach the page.

## Trace

| Promise | Where it is required |
| --- | --- |
| The fonts are served from the site, with their rules in the head | site-fonts — The site serves its own fonts |
| The chosen faces are preloaded | site-fonts — The site serves its own fonts |
| Offline, the links stay | site-fonts — The site serves its own fonts |
