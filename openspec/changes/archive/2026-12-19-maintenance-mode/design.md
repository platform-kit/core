# Design: maintenance mode

## The file

`maintenance.json` in the site's private `deploy` storage bucket (`supabase/data.sql`), which only the service key reads or writes:

```json
{ "deploying": true, "build": "<the deploy's build ID>", "at": "<time of the last refresh>" }
```

- The deploy writes it with `deploying: true` just before the backend step: the database plan, the functions and their secrets, the after steps and the content's writes. It rewrites `at` before each part, and writes `deploying: false` when the step ends, whether it succeeds or fails.
- It is always written with `Cache-Control: no-cache`.
- A file that cannot be written (a first deploy, before the bucket exists) never stops the deploy; nothing is paused.
- With `MAINTENANCE_MODE=0` the deploy does not write it.
- A site without a backend has no file and no check.

## The pause in the functions

Every function starts in `serve()` (`supabase/functions/_shared/serve.ts`; a test refuses a function that does not), so the pause is there, once:

1. Read the file with the service key the runtime already holds (never through the CDN, so no copy is stale), kept for 5 seconds per function instance.
2. Let the call through when the file cannot be read, says `deploying: false`, or was last refreshed more than 10 minutes ago.
3. Let the call through when it is signed with the service key (the deploy's own calls, such as the catalog push).
4. Let the call through when it reaches a webhook whose sender does not retry (each module's webhook declares whether its sender retries).
5. Otherwise answer `503`, `Retry-After: 15`, `{ "error": "deploying" }`, with the CORS headers so a browser can read it, before the function's own code runs.

`OPTIONS` requests are always answered as today.

## The site during the pause

The kit's Supabase client is created with its own `fetch` (`src/lib/supabase.ts`). For a call to the functions answered `503 deploying`:

- show the site's toast (`SiteToast.vue`): "Updating the site" / "This takes about a minute. What you just did will go through on its own.";
- send the same request again every `Retry-After` seconds, for up to 3 minutes;
- when it goes through, hide the toast and hand the answer to the caller as if nothing had happened;
- when the time runs out, hand the caller the error, which it shows as it does today.

A retry is safe because a `deploying` answer is given before the function runs. The few calls that reach the functions without the client (analytics, for example) use the same helper. The words are theme strings a site can override.

## The reload offer

- Every build writes `/build.json`: `{ "build": "<ID>" }`. The same ID is in the bundle.
- The page fetches `/build.json` without the cache when its tab regains focus and on navigation, at most once a minute.
- When the ID differs from its own, it shows the toast: "This site was updated", with a Reload button. It never reloads by itself, and it never signs anybody out.
- The host serves `/build.json` with `no-cache` in every option (it is not a hashed file).

## Unchanged

`LOCKDOWN_MODE`. Sign-in. The page's direct database reads.

## Which senders retry

Each webhook function says so where it starts: `serve(handler, { webhook: { sender, retries } })`. `retries` may be decided per request, for a function with several senders. A function whose sender is not known to retry is let through during the pause.

| Function | Sender | Retries a 5xx |
|---|---|---|
| `payment-provider-webhook` | Stripe | yes, up to three days in live mode |
| | Hyperswitch | yes, over the following day |
| | a site's own provider | as its registration's `webhookRetries` says; unsaid, no |
| `social-webhook` | Instagram, Threads | yes, over 36 hours |
| | LinkedIn | yes, five times, five minutes apart |
| | a managed backend | not documented: no |
| `livekit-webhook` | LiveKit | for seconds only: treated as no |
| `cal-webhook` | Cal.com | not documented: no |
| `lulu-webhook`, `print-webhook` | Lulu, Mixam | not documented: no |
