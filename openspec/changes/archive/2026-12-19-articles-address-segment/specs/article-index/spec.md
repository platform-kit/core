## ADDED Requirements

### Requirement: The articles' address segment is the site's

The articles SHALL be addressed at `/content/<segment>` and `/content/<segment>/<slug>`, where the segment is the site's `articles.path` and `articles` when the site names none. Every address the kit writes for an article SHALL use the segment, and a segment that is not one lowercase word, or that names another library kind, SHALL be refused at build.

#### Scenario: A site renames the segment

- **WHEN** a site sets `articles: { path: 'media' }`
- **THEN** the index answers at `/content/media`, a piece at `/content/media/<slug>`, and the index's cards, the hub's lane, search results and the sitemap link there

Verified by: `packages/kit/build/articles-path.test.mts`

#### Scenario: A site names no segment

- **WHEN** a site sets no `articles.path`
- **THEN** the articles are at `/content/articles` as before

Verified by: `packages/kit/build/articles-path.test.mts`

#### Scenario: A segment that cannot be used

- **WHEN** a site sets `articles: { path: 'wiki' }` or `articles: { path: 'Media Library' }`
- **THEN** the build stops and says the segment is one lowercase word that no other library kind uses

Verified by: `packages/kit/build/articles-path.test.mts`
