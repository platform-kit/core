# A build asks once

## Why
Writing the pages of a course asked the backend for the same course on every lesson's page, one page after another and with no limit, so a slow backend could hold a build for many minutes. A deploy also read its content twice, uploaded its functions one at a time, and, with content kept in rows, never wrote the list of declared spaces it then projects.

## What Changes
- A question several written pages ask is asked once, and the wait for it has an end.
- The deploy exports the content rows once, and uploads its functions several at a time.
- A build over rows writes the list of declared spaces and checks spaces and teams against the catalog.
- The deploy asks for the read-aloud provider's key, and goes on without it.

## Impact
Specs: page-delivery, cloud-content, deploy. Code: `src/lib/page-data.ts`, `modules/courses/ui`, `build/prerender.mts`, `build/spaces.mts`, `build/teams.mts`, `build/deploy-checks.mts` and the deploy itself.
