# Proposal

## Why

A site's articles are not always articles. On a site whose pieces are mostly videos, audio and playlists, a reader sees "Articles" in the menu and `/content/articles/…` in every address, which describes the collection as written pieces only. The label is already a string a site can change; the address is fixed in the kit.

## What Changes

- A site can name the address segment of its articles: `articles: { path: 'media' }` in `platformkit.config.js` puts the index at `/content/media` and each piece at `/content/media/<slug>`. Without it the segment stays `articles`.
- Every address the kit writes for an article uses the segment: the index, each piece, the hub's lane, links in search results, comment and share records, the head tags, the prerendered routes and the sitemap.
- The old `/content/articles/…` addresses are not kept on a site that renames the segment; no redirect is written.
- The segment is one lowercase word, and cannot be the name of another library kind (`books`, `wiki`, `docs`).
- The admin, the content folder (`content/articles/`) and the module's name are unchanged.

**Non-goals:** renaming the collection inside the kit or the admin; redirects from the old addresses.

## Capabilities

### Modified Capabilities

- `article-index`: where the articles are addressed.

## Trace

| Promise | Where it is required |
| --- | --- |
| A site names the segment; `articles` by default | article-index — The articles' address segment is the site's |
| Every address the kit writes uses it | article-index — The articles' address segment is the site's |
| A segment that is not one word, or names another kind, is refused | article-index — The articles' address segment is the site's |
