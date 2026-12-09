# Maintenance mode: functions pause while the backend changes, and old pages are offered a reload

## Why

A deploy changes the database in several parts, each its own transaction, then replaces the Edge Functions one at a time. For a minute or two the backend is half old and half new. A checkout, a form or a webhook that lands in that time can meet an inconsistent mix.

Separately, a page opened before a deploy keeps running the old version for as long as it stays open.

## What changes

- **The functions pause while the backend changes.** The deploy writes a small file in the site's storage, `{ "deploying": true }`, before it changes anything in the backend, and `{ "deploying": false }` when the backend step is done. While it says deploying, every Edge Function answers `503` with "retry shortly" before its own code runs. The deploy's own calls, signed with the service key, go through.
- **Nothing can stay paused.** The deploy refreshes the file as it moves through each part; a file not refreshed for 10 minutes counts as not deploying, so a deploy that dies releases the functions on its own. If the file cannot be read, calls go through.
- **The visitor is told, and loses nothing.** A call answered "deploying" never ran, so the site retries it on its own every few seconds for up to a few minutes, showing the site's toast: "Updating the site. This takes about a minute. What you just did will go through on its own." When the call goes through, the toast goes away; when the wait runs out, the usual error is shown.
- **Webhooks are retried by their senders.** A provider that sends a webhook during the pause gets `503` and sends it again later. A provider that does not retry is let through rather than lose its event.
- **Old pages are offered a reload.** Every build writes `/build.json` with its ID. A page checks it when its tab regains focus and when it navigates; when the live build differs from its own, it shows "This site was updated" with a reload button. This needs no backend and works for every site, static ones included.
- **On by default** for every site with a backend; `MAINTENANCE_MODE=0` turns the pause off. The reload offer is always on.

## Non-goals

- Closing a site to readers: that is `LOCKDOWN_MODE`, which keeps its own purpose.
- Sign-in and the page's direct database reads: they do not go through the functions, and database changes already stay backward compatible.
- The short time between the end of the backend step and the platform serving the new site: the backend is consistent then, and a backend change keeps working for the previous build for one deploy, the same rule database changes follow.

## Impact

- `build/deploy.mts`: the file, written before the backend step, refreshed through it, cleared at its end; the build ID passed to the site build.
- `supabase/functions/_shared/serve.ts`: the pause, before each function's own code.
- `src/lib/supabase.ts`: the client's fetch waits and retries a `deploying` answer and shows the toast; the few direct calls to the functions go through the same helper.
- The theme: `/build.json` written by every build, the reload offer, the toast's words as theme strings.
- The deploy that introduces this is not protected by it; every deploy after it is.
