# Tasks

## 0. Verify before building

- [x] 0.1 For each module that receives webhooks, its sender's documented retry behaviour on a `5xx`; record it in the module's webhook declaration.

## 1. The pause

- [x] 1.1 `build/maintenance.test.mts`: every scenario of "Functions pause while the backend changes", "Nothing stays paused" and "Webhooks are not lost", shown failing on the current code first.
- [x] 1.2 `build/deploy.mts`: the file written before the backend step, refreshed before each part, cleared at its end in success and failure; `MAINTENANCE_MODE=0`.
- [x] 1.3 `_shared/serve.ts`: the check (the file kept 5 seconds, the 10-minute limit, the service key, the webhook declarations, `503` with CORS); the CORS headers in one list shared with `_shared/lib.ts`.

## 2. The site

- [x] 2.1 `src/lib/supabase.ts`: the client's fetch retries a `deploying` answer for up to 3 minutes and shows the toast; the direct calls to the functions use the same helper.
- [x] 2.2 `/build.json` written by every build; the build ID in the bundle; the check on focus and navigation; the reload toast.
- [x] 2.3 The toast's words as theme strings.
- [x] 2.4 `build/maintenance-stack.test.mts`: "The visitor is told and loses nothing" and "Old pages are offered a reload", in a browser.

## 3. The docs

- [x] 3.1 Docs: the pause, the toast, the reload offer, `MAINTENANCE_MODE`, how it differs from `LOCKDOWN_MODE`, and the rule that a backend change keeps working for the previous build for one deploy; the environment variables reference; `docs-check` passes.
