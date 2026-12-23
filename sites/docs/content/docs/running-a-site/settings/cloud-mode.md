---
title: Cloud mode
description: Store editable content in Supabase, publish it from the live admin, and understand what requires a repository or a deploy.
order: 43
sources:
  [
    packages/kit/supabase/functions/reader-content/index.ts,
    packages/kit/src/lib/content-live.ts,
    packages/kit/src/lib/print-index.ts,
    packages/kit/src/lib/bucket-host.ts,
    packages/kit/src/lib/entry.ts,
    packages/kit/build/content-export.mts,
    packages/kit/supabase/functions/admin/index.ts,
    packages/kit/supabase/functions/_shared/github.ts,
    packages/kit/theme/src/components/PublishingPage.vue,
    packages/kit/theme/src/content/ui/publishing.md,
    packages/kit/build/models/index.mts,
    packages/kit/supabase/functions/_shared/compiled.ts,
    packages/kit/supabase/schemas/12-compiled.sql,
    packages/kit/build/catalog.mts,
    packages/kit/modules/funnels/build/funnels.mts,
    packages/kit/build/forms.mts,
    packages/kit/supabase/functions/_shared/mjml.ts,
    packages/kit/build/emails-compile.mts,
    packages/kit/supabase/functions/_shared/content-version.ts,
    packages/kit/theme/src/main.ts,
    packages/kit/theme/src/App.vue,
  ]
reviewed: 2026-12-14
---

Cloud mode stores editable content in Supabase instead of relying on files in a checkout. Use it when editors need to change published content from the live site. It requires a backend and the live admin at `/admin`; a static site cannot use it.

A deployment has three independent settings in `platformkit.config.js`:

- `deployment.backend`: whether the site uses a backend.
- `deployment.content`: `"files"` or `"rows"`. Choose `"rows"` for cloud content. `CONTENT_STORE=cloud` can select rows for a run.
- `deployment.repo`: whether a repository is part of publishing. It defaults to `true`; set it to `false` when the database is the only content store.

These settings describe different choices: content can live in rows while a repository still receives published changes. A repository is optional, but without one there is no Git history or commit-triggered deploy.

## What an editor sees

Sign in at the live site's `/admin` with an account allowed to edit content. In cloud mode, **Save draft** stores a private draft; visitors continue to see the current published version. The preview shows the draft. **Publish** makes it live. A new record remains absent from the site until its first publish. Deleting a record creates a pending removal; visitors keep seeing it until that removal is published. Use **Keep** on Content → Publishing to cancel a pending removal.

There is one draft per record. Saving again replaces that record's previous draft. Publishing a single record makes just that record live; Content → Publishing lets an editor review and publish all pending changes together.

The build records a version of the published content: a digest of the published rows, written to `node_modules/.cache/platformkit/content-version.json` after the content export. When a visitor loads the live site, the page shows the content it was built with; once the page has loaded and the browser is idle, the app asks `reader-content` for the current version. The answer also carries a digest per collection, and when it differs the app reads only the collections whose digest changed and holds them; the page on screen never changes, and the next page the visitor opens is drawn with the edit, so the edit does not require a site build. The one exception is a page that found nothing, such as a form or an address the build did not have: it puts the live content in place as soon as it arrives, so a form written through the Forms API opens at its own link on the first visit. A signed-in visitor always reads the rows, since the content they may see is not the content the page was built with. A visitor receives it through a function that leaves out gated text, and the text of a book that publishes only its summaries; only administrators read the content rows whole. A page that was already open may need a refresh. A small number of machine-only tasks, such as generating spoken-book recordings, still need a checkout or deploy process; the admin indicates when an action cannot run there.

Landing pages use the same section rules as file-built pages: a section marked `hidden: true` stays editable in the admin but is omitted from the page visitors receive.

## What the functions read, where nothing rebuilds

Some Edge Functions use compiled data such as the product catalog, forms, and email or funnel definitions. In cloud mode, publishing updates the function-facing compiled data for the records it supports; saving a draft does not. A function may take a few seconds to refresh after publishing. A funnel or blast with a fault — a session type with no file, a rule that does not exist — is refused when you save or publish it, with the reason, so what the functions read is never a broken funnel.

If publishing uses a repository, the published files are pushed as one commit. A deploy triggered by that commit updates generated pages and other build outputs. If the repository is out of the cycle, those outputs do not update automatically.

## A derived index is a row too

Some files are generated from content rather than edited directly. For example, `content/store/print.json` records the editions prepared for sale. In cloud mode the live version of this index is read from its database row, so publishing a print-edition update can change what the store displays without waiting for a site build. Generated indexes are not edited in the admin as ordinary content records.

## Content → Publishing

Open **Content → Publishing** to review pending records, including new drafts and removals. Check the list before publishing, then enter an optional commit message and choose **Publish everything** to validate and publish the pending changes together.

When a repository is connected, this page also shows the repository and branch, whether a token is configured, the latest push, any files still waiting, and the latest error. The token is stored by the server and is never shown again after it is saved. If a push fails, the published database content remains live and the files stay pending; fix the repository credentials or connection, then use **Push now** to retry. A scheduled retry also runs automatically.

With no repository configured, the page does not offer Git publishing. Use its content archive download to keep an external copy of the database-backed files. An archive is a copy, not version history.

## What waits for the deploy

Publishing updates supported live content and its database projections. A deploy is still needed for build-time outputs, including prerendered HTML and generated share images. Until a deploy runs, crawlers may receive the previous prerendered page even when an interactive visitor sees the new content. A deploy hook can request a rebuild after publishing; configure it on the Publishing page using the URL supplied by your host. Without a hook or another build trigger, schedule a deploy yourself when generated output needs to catch up.

## The deploy in cloud mode

For a repository-backed cloud deployment, a deploy exports the live published content to the checkout before building. The export reconciles the checkout with published database rows and pending publish changes; drafts remain drafts and are not exported as live content. This lets the build use the same content editors published.

Keep the backend connected and the site's deployment settings aligned with the intended arrangement. For an installation with no repository, treat the database as the source of record and maintain a separate archive; an empty checkout is not a backup of cloud content.
