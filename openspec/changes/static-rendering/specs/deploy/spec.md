# Spec Delta

## REMOVED Requirements

### Requirement: A cloud deployment may run a prerender sidecar

**Reason:** it rendered pages for crawlers only, by recognising them, while people got the shell, and it saved what Chrome showed, including runtime state. Both are replaced by one renderer that serves every visitor.

**Migration:** the on-demand renderer below answers the addresses the sidecar did. A share picture for a record published after the build comes from the `share-image` function, which was already the fallback.

## ADDED Requirements

### Requirement: A cloud deployment renders unbuilt pages on request

In the cloud shape, a request for a public address with no file SHALL be answered by rendering the page with the same `render(url)` the build uses, after loading that record's current rows from the backend, for every visitor alike. The result SHALL be cached by address and served from the cache until purged. The build's pages SHALL fill the cache at deploy.

#### Scenario: a record published after the last build

- **WHEN** anyone requests the page of a record published after the deploy
- **THEN** they are served HTML with that record's content and head, rendered by the kit's renderer, and the browser hydrates it

Verified by: `build/render-cache.test.mts`, over the compose stack

#### Scenario: the same page again

- **WHEN** the page is requested a second time with no publish in between
- **THEN** it is served from the cache without rendering

Verified by: `build/render-cache.test.mts`

### Requirement: Publishing clears what it changes

Publishing, editing or unpublishing a record SHALL purge the cached pages it affects (its own page, the index it appears in, the sitemap) through an authenticated purge endpoint called by a database webhook. A host that serves files only SHALL instead have the webhook call its deploy hook, so the site rebuilds.

#### Scenario: an edited article

- **WHEN** an editor publishes a change to an article
- **THEN** the next request for that article and its index is rendered fresh with the change

Verified by: `build/render-cache.test.mts`

#### Scenario: a files-only host

- **WHEN** a record is published on a site whose host serves files only
- **THEN** the host's deploy hook is called once

Verified by: `build/render-cache.test.mts`

#### Scenario: an unauthenticated purge

- **WHEN** the purge endpoint is called without the shared secret
- **THEN** it is refused and nothing is purged

Verified by: `build/render-cache.test.mts`
