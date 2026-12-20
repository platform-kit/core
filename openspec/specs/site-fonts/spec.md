# site-fonts Specification

## Purpose
Where a site's fonts are served from: its own address, so that a reader's browser asks Google for nothing.

## Requirements

### Requirement: The site serves its own fonts

The dev server and the build SHALL replace every Google Fonts stylesheet link in the page head with its `@font-face` rules pointing at files served from the site's own `/_fonts/` address, and SHALL preload the upright latin file of each face chosen in the site's settings. When Google cannot be reached, the links SHALL stay as they were.

#### Scenario: A page loads

- **WHEN** a reader opens any page
- **THEN** the browser makes no request to fonts.googleapis.com or fonts.gstatic.com, and the chosen faces are preloaded from `/_fonts/`

Verified by: `packages/kit/build/font-host.test.mts`, and the demo's page read for a Google address (none) and its preloaded faces

#### Scenario: Google is unreachable at build

- **WHEN** the font stylesheet cannot be fetched
- **THEN** the page keeps its Google Fonts links and still renders in its faces

Verified by: the page transformed with every fetch failing: it is left as it was
