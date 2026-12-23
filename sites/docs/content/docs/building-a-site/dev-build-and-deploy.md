---
title: Dev, build and deploy
description: The dev server and the local stack, the production build, and the deploy — with the environment checks that refuse it whole.
order: 51
sources:
  [
    packages/kit/build/dev-watch.mts,
    packages/kit/build/site-pages-run.e2e.mts,
    packages/kit/theme/src/lib/prefetch.ts,
    packages/kit/theme/src/lib/arrive.ts,
    packages/kit/src/lib/page-data.ts,
    packages/kit/theme/src/components/WaitLines.vue,
    packages/kit/build/page-wait.test.mts,
    packages/kit/build/page-wait.e2e.mts,
    packages/kit/build/prerender-app.mts,
    packages/kit/build/hosts.mts,
    packages/kit/build/nginx.mts,
    packages/kit/build/serve.mts,
    packages/kit/build/deploy-order.mts,
    packages/kit/build/maintenance.mts,
    packages/kit/supabase/functions/_shared/maintenance.ts,
    packages/kit/supabase/functions/_shared/serve.ts,
    packages/kit/supabase/functions/_shared/cors.ts,
    packages/kit/src/lib/deploying.ts,
    packages/kit/src/lib/build-check.ts,
    packages/kit/build/nginx-docker.mts,
    packages/kit/vite/served-rules.mts,
    packages/kit/build/nginx-install.fixture.mts,
    packages/kit/build/steps/served-rules.mts,
    packages/kit/build/dev-module-watch.test.mts,
    packages/kit/build/site-file.mts,
    packages/kit/build/check.mts,
    packages/kit/build/compile.mjs,
    packages/kit/build/workspace-ts.mjs,
    packages/kit/build/is-main.mjs,
    packages/kit/build/typecheck.test.mts,
    packages/kit/tsconfig.json,
    packages/kit/tsconfig.build.json,
    packages/kit/theme/tsconfig.json,
    packages/kit/build/dev-directory.mts,
    packages/kit/build/dev-directory.css,
    packages/kit/build/dev-directory.test.mts,
    packages/kit/src/lib/seo-head.ts,
    packages/kit/src/lib/address.ts,
    packages/kit/vite/page-links.mts,
    packages/kit/build/page-address.test.mts,
    packages/kit/src/lib/seo.ts,
    packages/kit/theme/src/content/ui/site-directory.md,
    .nvmrc,
    packages/kit/build/dev.mts,
    packages/kit/build/dev-workspace.mts,
    packages/kit/build/dev-runtime.mts,
    packages/kit/build/dev-ports.mts,
    packages/kit/build/dev-stop.mts,
    packages/kit/build/dev-owner.mts,
    packages/kit/build/dev-workspace.test.mts,
    packages/kit/build/dev.test.mts,
    packages/kit/build/dev-stop.test.mts,
    packages/kit/build/deploy.mts,
    packages/kit/build/function-uploads.mts,
    packages/kit/supabase/functions/_shared/compiled-catalog.ts,
    packages/kit/supabase/functions/_shared/compiled-rows.ts,
    packages/kit/build/deploy-pins.mts,
    packages/kit/build/deploy-pins.test.mts,
    packages/kit/build/test.mts,
    packages/kit/build/deploy-checks.mts,
    packages/kit/build/prerender.mts,
    packages/kit/build/host-config.mts,
    packages/kit/build/steps/host-config.mts,
    packages/kit/build/prerender-app.mts,
    packages/kit/build/prerender-app.test.mts,
    packages/kit/build/hydration.test.mts,
    packages/kit/build/prerender-member-guard.test.mts,
    packages/kit/theme/src/app.ts,
    packages/kit/theme/src/entry-server.ts,
    packages/kit/theme/src/lib/page-code.ts,
    packages/kit/src/lib/hydration.ts,
    packages/kit/build/site-build-pages.e2e.mjs,
    packages/kit/build/routes.mts,
    packages/kit/build/content-export.mts,
    packages/kit/bin/platformkit.mjs,
    packages/kit/build/verbose.mts,
    packages/kit/build/collections.mts,
    packages/kit/build/collections.test.mts,
    .devcontainer,
    packages/kit/build/rewrites.mts,
    packages/kit/build/steps/rewrites.mts,
    packages/kit/build/rewrites.test.mts,
    packages/kit/deploy/_redirects,
    packages/kit/deploy/_headers,
    packages/kit/build/headers.mts,
    packages/kit/build/headers.test.mts,
    packages/kit/build/service-worker.mts,
    packages/kit/build/steps/service-worker.mts,
    packages/kit/build/service-worker.test.mts,
    packages/kit/src/lib/sw-register.ts,
    packages/kit/src/lib/sw-takeover.ts,
    packages/kit/build/steps,
    packages/kit/build/steps.mts,
    packages/kit/modules/print/build/steps/print.mts,
    packages/kit/build/functions-data.mts,
    packages/kit/build/content-refresh.mts,
    packages/kit/build/content-refresh.test.mts,
    packages/kit/build/sites.mts,
    packages/kit/build/runtime-paths.mts,
    packages/kit/build/hosts.mts,
    packages/kit/src/lib/book-art.ts,
    packages/kit/src/lib/storefront.ts,
    packages/kit/theme/src/components/Book3D.vue,
    packages/kit/theme/src/components/store/StoreHome.vue,
    packages/kit/theme/src/components/store/ProductCard.vue,
    packages/kit/theme/src/components/store/ProductPage.vue,
    packages/kit/vite/index.mts,
    package.json,
    sites/docs/package.json,
    packages/kit/supabase/config.toml.template,
    deploy/README.md,
    .github/workflows/publish.yml,
    deploy/apache,
    deploy/prerender,
    deploy/relay,
    packages/kit/src/lib/page-data.ts,
    packages/kit/src/lib/session.ts,
    packages/kit/src/lib/supabase-env.ts,
    packages/kit/theme/src/components/landing/index.ts,
    packages/kit/build/page-delivery.test.mts,
  ]
reviewed: 2026-12-19
---

## Restarting development

At the workspace root, `platformkit dev` starts selected sites behind the shared front door. If a run ends without cleanup, the next start takes over its recorded site servers and front door; see [multiple-site development](/content/docs/running-a-site/multiple-sites) for what the restart reports and how it protects unrelated listeners.

Some steps exist so a deployment comes up already configured rather than waiting to be clicked into shape: **cloud-config** writes where cloud mode publishes, **webhooks-config** the subscriptions this deployment ships (with **webhooks-push** making them real against the project after the catalog), and **spaces** compiles the rooms a site declares under `content/spaces` (with **spaces-push** projecting them into the tables the surface reads). **bots** compiles the bots, tools and slash commands a site declares into three files — the worker's, which carries each bot's prompt and each command's, and the browser's two, which carry only enough to offer a bot and draw a command's form — with **bots-push** projecting the bots themselves into the table the database asks when somebody summons one (one way; a bot no file declares is removed). **events** does the same for what is on — `content/events` compiled for the site, then **events-push** expanding each repeat into a rolling year of occurrences once the spaces exist to hang them on. See [Declarations and state](/content/docs/building-a-site/declarations-and-state).

## Which engine compiles the content

velite compiles it by default and is the tested path. Three things can say otherwise, asked in this order:

|                                                         |                                                                     |
| ------------------------------------------------------- | ------------------------------------------------------------------- |
| `CONTENT_ENGINE=velite` or `CONTENT_ENGINE=collections` | the run's own say, for trying one against the other                 |
| `content: { engine }` in `platformkit.config.js`        | the site's: either of those names, or a path to a module of its own |
| nothing                                                 | velite                                                              |

**Content Collections** (`collections`) is the kit's second engine, and it is a true 1:1 swap: all 33 collections come out byte-for-byte what velite produces, through velite's own `prepare` hook, into the same `.velite/*.json`. There is no second definition of anything — the collections are declared once, in velite's dialect, in `build/velite.mjs`, and velite's `s` is a patched zod whose `parseAsync(data, { meta })` hands `meta` to every transform. So `s.path()`, `s.raw()`, `s.isodate()`, `s.excerpt()`, `s.metadata()`, `s.image()` and the kit's own body renderer work under either engine, and `s.image()` reaches velite's own `processAsset` so the hashed assets land where they always did. Its singleton check expects the always-present `site` record; optional singleton collections vary with enabled modules and files.

**A site's own engine** is a module exporting `build({ root, config, log })`, where `config` is the velite configuration to realise — the collections and their schemas, the output, the prepare hook. That is the seam for a site that wants its markdown rendered by something else, its images processed its own way, or its content read from somewhere the store does not reach. What it must produce is what both of the kit's engines produce: one JSON per collection under the configured output, through the prepare hook, because that is what `#content` imports and `entry.js` reads. Nobody has to think about any of it — absent a registration and a variable, velite compiles the content as it always has.

**On speed**, on this site: velite ~890ms, Content Collections ~1,150–1,530ms over 114 files. velite is the faster of the two here, partly because it takes a document's plain text off the hast it already holds while the other derives it separately. The flag exists so that "what happens at ten thousand files" is one line rather than a project.

**Two faults worth knowing if you write an engine.** Content Collections answers an _absolute_ `directory` with zero documents and no error at all — the first run of this adapter reported four times velite's speed for having processed nothing. And it transforms documents _concurrently_, which found a real bug in the kit's own markdown renderer: its heading slugger was shared across parses, so two documents parsed at once numbered their headings against each other and every repeated heading became `whats-included-1`. The renderer now builds its own slugger per parse. velite never showed it, because velite parses one document at a time.

## What the build needs of its machine

Measured on a large site: `vite build` peaks at **4.0 GB resident** over some nine and a half thousand modules, and completes with a **3 GB heap** (3.5 GB resident, ~30s). It dies at 2.5 GB and below with `Ineffective mark-compacts near heap limit`. Node's own default heap is derived from the machine's memory, so a developer's laptop is fine and a 2 GB deploy instance fails about 36 seconds in — which is how this was found. Measured again on the demo site as it grew: a 3 GB heap now fills and dies about 55 seconds in, and a **4 GB heap** completes, peaking at **4.45 GB resident**.

So `platformkit build` asks for a 4 GB heap itself (`PLATFORMKIT_BUILD_HEAP`, above). **The instance still has to have the memory**: budget 5 GB for the build even though the site serves from static files afterwards.

Two things that look like they would lower the peak and do not, both measured rather than assumed: rollup's `maxParallelFileOps` (4.01 GB at the default, 3.94 at two, 3.83 at six) and turning the minifier off (2.53 against 2.55 GB under the same conditions). What would lower it is building the admin as its own rollup pass — ag-grid, TipTap and its extensions, Templatical, VueFinder, mjml-browser, pdf.js, page-flip, livekit and wavesurfer are in the same graph as the person's bundle and no reader loads any of them. That is a change rather than a flag, and it has not been made.

## What a run says

A build and a deploy say **what happened, not how**, because the log is the only diagnostic a deploy box has and a host drops a burst rather than truncating it tidily. Two things used to make one. `vite build` lists every emitted file with its size — three hundred of four hundred log lines on a site of this size — and in its place stands one line: how many files, how much altogether, and the largest. And the plan is summarised: how many statements over how many objects, counted by kind (`create function`, `alter table`, `grant`), rather than the diff itself, which on a declaration of three hundred functions is thousands of lines of idempotent `CREATE OR REPLACE` — pg-delta re-emits a function whenever its body differs by a space.

What quiet may never abbreviate is the part somebody has to act on: a refusal, an error, a count, and **every destructive statement, printed whole with its object**, exactly as before. `PLATFORMKIT_VERBOSE=1` in the environment, or `--verbose` on the command, prints the bodies too — a deploy box sets it for one release when something has gone wrong. A command typed to _see_ something is verbose by its own nature and does not wait to be asked twice: `platformkit migrate --plan` prints the plan whole.

## The environment

The project is developed and built inside `.devcontainer/`: a Dockerfile on the devcontainers Ubuntu base with Node 22, ffmpeg and Chromium's system libraries, plus docker-in-docker for local Supabase stacks. `post-create.sh` runs `npm ci` at the workspace root, installs the headless browser and fetches the text-to-speech weights. Workspace-wide values belong in the root `.env`; each site keeps its own ignored `.env` beside its package. Nothing a script needs may depend on the host machine: no Homebrew, no system Python, no path outside the repo. A new tool goes in the Dockerfile or `post-create`. Ports 5173 and the stack's range are forwarded. The repository's `.nvmrc` selects Node 22 for nvm users, and the `platformkit` CLI automatically restarts under Node 22 through nvm when available; otherwise it explains how to select or install Node 22 before running.

## `platformkit check`

`check.mjs` asks everything a site needs in one pass and prints every problem with its fix, failures first: Node 22, Docker, the Supabase CLI and the test browser; the site's config, its modules and the PlatformKit version it pins; the settings its switched-on features need, from the deploy check's own derivation; and whether the local database answers. On a development machine a missing setting is a warning, because the feature runs in practice mode or not at all; `--production` reads `.env.production` and fails on every gap, as the deploy will. `--db` compares the database with its declaration through `migrate --plan`, and `--online` asks Stripe, the mail relay and the AI providers whether they accept their keys, with read-only calls, and warns about any Stripe webhook endpoint on an older API version than the kit's. When `dev` or `test` fails, the CLI points to it.

The Supabase CLI comes with the kit, at one fixed version (`supabase` in its dependencies, 3.1.0). Every `npx supabase` the kit runs (`dev`, the test stacks and `deploy`) uses that installed copy, so a new CLI release reaches a site only when the kit moves to it.

## `platformkit dev`

`dev.mjs`: assembles `supabase/`; reads the site's stack from `supabase status`, starting it when it is not up — and, when another project's stack holds the ports `config.toml` names, saying which containers hold them and stopping; uses port `3000` by default and refuses an occupied public port rather than moving implicitly; `--port:auto` opts into searching upward, and runs Vite with `VITE_APP_URL`, `VITE_SUPABASE_URL` and the anon key set for that run, plus `supabase functions serve` on a generated `.env.dev` (`.env` + `APP_URL` for the run) — so a magic link, a checkout's return and the mock's landing all come back to the port the app is actually on, and two projects side by side never fight. The local auth server accepts any localhost port, so the port needs no restart. Flags: `--port N` (exact port), `--port:auto` (opt into automatic port selection), `--no-functions`, `--no-start` (fail rather than start the stack), and `--no-stack` — no Supabase at all, the app alone with its client unconfigured, for a site that has one and wants to work without it for an hour. **A site that has DECLARED it has none needs no flag**: `deployment: { backend: false }` is the static shape, and dev reads it from `deploymentShape` like everything else, so `npm run dev` inside such a site starts the app and nothing else. The docs site is one — `npm run docs:dev` at the workspace root, or `npm run dev` in `sites/docs`, on port `3000` by default (or `--port:auto` when explicitly requested), no Docker needed. (It used to start Supabase for it anyway and die on a compiled emails file that a site with no emails has no reason to hold, so the documented way to run the documentation did not run it.) **The data the functions import is made once the stack’s address is known**, not before: in cloud mode the content is rows, so the steps that read content reach for the store and the store needs that address. Made earlier, the spaces compile died with _supabaseUrl is required_ and took the whole dev server down with it — so the step sits after `supabase status` has answered and still before `functions serve`, which is what the order was always for. A change to `platformkit.config.js` restarts the server, and in a workspace where the kit is editable a change to one of the kit's Vite plugins (`packages/kit/vite/`) starts the site's Vite again, since Node would otherwise keep the copy it first imported; a change to a package dependency needs a restart by hand; after `npm install` every running Vite is stale (_504 Outdated Optimize Dep_) — restart it.

A site's ignored `.env` holds its local values (for example, its mocks, mail relay and API keys); the workspace-root `.env` holds workspace-wide settings. Neither should contain production values, and a site's `.env` leaves out the stack's URL, keys and `APP_URL`, which `dev` sets for each run. The kit keeps a site's `.env` out of its repository whatever its `.gitignore` says (`build/env-guard.mts`): every command writes the rule into the clone's `.git/info/exclude`, and refuses to run while such a file is tracked.

At the tooling-only workspace root, `npm run dev` starts `PLATFORMKIT_DEFAULT_SITE` (default `sites/docs`) unless `PLATFORMKIT_SITES` explicitly selects a multi-site set. The default may name a local site package or a fetched checkout under `sites/external/`; an unfetched registered selection fails with its fetch command. The root registry is `platformkit.sites.json`. It allocates internal Vite ports per selected site and uses port `3000` for the shared nginx front door by default; an occupied public port fails clearly, and `--front-door-port:auto` explicitly opts into searching. The `--port:auto` option does the same for direct single-site dev. Backend-enabled sites receive isolated Supabase projects with stable IDs: set `dev.projectId` in the site config, or the default is `pk_<site>_local`. Their service ports and credentials are runtime-only; a site declaring `deployment.backend: false` starts without a stack. Each site writes `<site>.stack-ready` once its stack answers (at once when it has none). The run gives that site's Vite three minutes from then, so a cold `supabase start` is never cut short, and gives up on a stack still not up after fifteen minutes. The run records and generated runtime Supabase configuration files are stored under `node_modules/.cache/platformkit`; Docker database volumes remain under Docker's control. Runtime files are cleaned up on shutdown or startup failure; a run killed outright takes its servers with it, and the next `npm run dev` stops any abandoned run before starting. From the workspace, `platformkit stop` stops registered process trees and site stacks without removing database volumes or shared Docker images. A root site is optional and requires both a root config and `PLATFORMKIT_ROOT_SITE`. Running `npm run dev` from one site's directory remains the single-site workflow; use `npm run dev -- --single` at the root with `PLATFORMKIT_DOMAIN` unset for a direct `localhost:<vite-port>` run. In the workspace multi-site workflow, the unqualified `http://localhost:<front-door-port>` is a development-only directory of selected sites. Each card uses its own running homepage's resolved title, description and Open Graph image, and opens that site at its named `.localhost` origin. Production routing is unchanged: an unassigned apex remains a 404.

### Editing a module while dev runs

Every file of a module is edited in its own folder, never in the assembled `supabase/`. Its screens, components, wording and browser logic are Vite's, served from the module's folder and hot-reloaded there. The rest is `dev`'s watcher (`build/dev-watch.mts`): a change to a module's functions, its shared function code or its `build/` folder assembles the tree again, and `supabase functions serve` runs the new code on its next request; a change to its schema, rows or seed assembles again and runs `platformkit migrate` on the dev database, which applies a change that loses nothing and refuses one that would drop or rewrite data, in which case the watcher says what to run; a change that could not be applied for any other reason is reported with the reason. While a dev server is running for a site, `platformkit migrate` in that site's folder works on the database that server started; a change to a `module.ts` assembles again and restarts Vite (a function's settings are written into `config.toml`, which the function server reads only at start, so the watcher says to restart it). An edit made in `supabase/` itself is put back from its source, and the watcher names the file to edit (`node build/assemble.mjs --explain <path>` says where any file of the tree comes from). The kit's folders are watched only where the kit is a checkout. `build/dev-module-watch.test.mts` holds each of these, a component's hot update through Vite included.

## The data the functions import is made, not committed

The Edge Functions run on Deno and cannot read `content/`, so the build flattens what they need
into thirteen JSON files inside the functions tree: the catalog of offers, the compiled email
designs and their subjects, the funnels, the bots and their commands, the spaces, the teams, the
forms, the content index. Each is read by a **static import**, so a missing one does not degrade —
the worker fails to boot, answers 503, and takes every function sharing that module with it.

They used to be committed. That was wrong twice over. A generated file in git is a second source
of truth that can disagree with the first, and two of these had: the catalog by 55 price entries,
and the email subjects by three that existed in the content and were absent from what the
functions would read. Nothing noticed, because the checks validated each file's contents and never
asked whether it was what a fresh build would write. They also taxed every offer change with a few
hundred lines of regenerated JSON that no one can review and two branches cannot merge — and
`_shared/content/index.json` was already ignored, so the line was arbitrary as well as harmful.

`build/functions-data.mjs` makes all thirteen, from nothing, in about a second. It runs in the
three places that matter: `npm run dev` calls it after assembling `supabase/` and before
`supabase functions serve`; `platformkit test` calls it first, so a fresh clone has them before
any test reads one; and the deploy already ran those steps before `supabase functions deploy`. A file whose module is off is written empty, in its own shape (a list or an object), since the functions import every one whether or not the module is on.

It runs the steps that write those files and no others — not a whole phase, since `prepare` holds
the search index and `functions` holds three steps that are not data at all (`print` renders
books with Typst, `print-type` uploads a typeface, `lulu-webhook` registers a webhook with a
printer). `steps.test.mts` holds the division honest: every path `assemble` knows as the build's
own must exist after it runs, and none of them may be tracked by git. A new generated file that
nobody adds to the list fails the suite instead of answering 503 on somebody's machine a week later.

## The build steps

Everything the build does beyond compiling the content and the bundle is a **build step**: a record in `packages/kit/build/steps/` — `{ key, title, phase, after, module, when, inputs, needs, backend, run }` — that says where it runs, what it follows, which module it belongs to, a condition on the environment, the files it reads, what it needs (variables, tools on the path, npm packages) and the work. Four phases: `prepare` after the content is compiled (dev, build, deploy: the icons the pages name, the colours each look names — read from the stylesheets, so Site settings can offer every one of them — the search index, the sales report, the funnels); `functions` what the functions carry, before they are deployed (the words, the email designs, the printed books, the catalog, the analytics events and sources for the `ingest` door, the content index for the content API, the forms compiled for the form function and the Forms API, the printer's webhook); `deploy-checks` notes the host rewrites the APIs want (`/spaces`, `/content/v1`, `/images`, `/v2`) and carries `CAL_API_BASE` to the functions when it is set; `site` the bundle and the pages (the form embed, the analytics script, the models' JSON, the prerender); `after` once the functions are live, deploy only (the auth settings, the offers pushed to Stripe, the funnels' runner, the spoken books). A step also says whether it **needs a backend**, which is inferred from its own declared needs — anything asking for a Supabase key is asking for one — so a step added later cannot quietly break the static shape; a step the inference reads wrong says `backend: true | false` outright, as `auth-config` does, since its only declared need is the site's address while it writes to the hosted project's auth settings. In a static deployment such a step is off, with that as the reason — and the deploy's **checks** ask the same question, so a step that will not run does not have its variables demanded. Those two have to agree: while only the runner knew the shape, a static site was asked for `SUPABASE_SERVICE_ROLE_KEY` six times over, once per projection step that would never have run. A module that cannot work without another **declares it**, and the deploy refuses a configuration where a live module needs one that is off, naming both and saying why — one rule over the manifests rather than an `if` per coupling, so a coupling added later is a manifest line. Today there is one: the instrument runs on the forms module’s runner. A step’s `module` must be one a **manifest declares** (`build/modules/`): `loadSteps` refuses one that is not, naming the step and the module it asked for, because a step gated on a switch nobody can set runs always while whoever wrote it believes it is off for sites that switched the feature off — a one-letter typo used to be silent and now stops the build. `build/steps.mjs` is the runner: it orders a phase by `after` (the declaration's order otherwise; a cycle or an unknown key refused), skips a step that is off and can say why, awaits each step's full work before proceeding, and stops at the first failure. That includes asynchronous compilers writing files imported by the functions; deployment cannot begin bundling until those artefacts exist. It never skips a step on its own account — tts and print know their own work is done, the runner does not guess.

A site adds steps in `platformkit.config.js` — `build: { steps: ['./build/steps/my-step.mjs'] }` beside `tests` — and a theme in its manifest (`steps`); they run in their phase among the kit's. The demo's `build/steps/books-csv.mjs` writes `dist/data/books.csv` after the models' JSON, and nothing but its record and that line names it. `platformkit steps` lists every step with its phase, on or off and why, and its needs; `--check` (in `npm test`) refuses when an on step's tool or package is missing; `platformkit run <key>` runs one alone.

### Markdown edits during development

The Vite watcher reruns the declared outputs for a changed content file, rather than requiring a
manual build or projection command. Once Velite has rebuilt, it matches the path against step
`inputs` and runs the matching `prepare`, function-data and `site` work. Inputs naming a directory
must use a recursive glob such as `content/bots/**` to include nested Markdown. It then runs only
`after` steps marked `localProjection: true`, and only against a local Supabase URL. Remote
projections and paid deploy work never run from this watcher. Each step failure is logged and stops
the remaining refresh phases for that edit.

**A step brings its own packages.** The kit's heavy, module-bound packages — `onnxruntime-node` and `ffmpeg-static` (tts), `mjml` (emails), `@myriaddreamin/typst-ts-node-compiler` (print) — are optional peers of the kit, not dependencies: the site that switches the module on names them in its own `package.json`, and a site with the module off installs none of them. A step names them in `needs.packages`, imports them only when it runs, and `npm test`, `platformkit steps --check` and the deploy checks refuse a module on without its packages, naming the step and the package.

## Optional host components

The Apache example uses a `.htaccess` fallback so deep links reach the single-page app; backend sites also need the host rewrites described above. The optional prerender sidecar uses a browser to return rendered pages and fresh share cards for records published after a static build. Sites with calls that cannot connect directly may run an optional TURN relay; it is not required for most calls.

## The kit's TypeScript

The kit's source is converted to TypeScript (openspec: `typescript-throughout`): the engine, the CLI's modules, the libraries, the Vite plugin, the theme's modules, every component (`<script setup lang="ts">`), the Edge Functions, the voice agent, the tests and the workspace's sites. Much of it is typed `any` so far (see below), so the files are TypeScript and most of the types are still to write. Still JavaScript on purpose: the conversion tools, the vendored code, `_shared/recurrence.js` (a placeholder `assemble` overwrites), the fixture that proves a site's JavaScript payment adapter works, and the generators that write a site's own files. Four bootstraps stay JavaScript for good, because they run before anything can read TypeScript: the CLI's own entry (`bin/platformkit.mjs`), the publish build (`build/compile.mjs`), the resolve hook (`build/workspace-ts.mjs`) and `build/is-main.mjs`, which every script asks whether it is the one Node was asked to run (by its path without the extension, since in the workspace `node build/plan.mjs` runs `plan.mts`). A file that runs in Node is `.mts` and compiles to the `.mjs` name it had as JavaScript, so a published path does not change; a library shared with the browser is `.ts`; a component is `<script setup lang="ts">`. Every import names the file a site gets — `./site.mjs`, `platformkit/build/plan.mjs` — which is TypeScript's own convention: while it checks, `./site.mjs` is read as `site.mts`. So a JavaScript file and a TypeScript one import a converted module the same way, and the package's exports do not change.

- **In the workspace, nothing is built.** Node 22 strips the types and runs the source as it is, and Vite compiles the theme. Node never looks for a module under another extension, so `build/workspace-ts.mjs` — a resolve hook, loaded with `--import` — resolves a `.mjs` that is not there to the `.mts` beside it. The CLI puts it on `NODE_OPTIONS`, so every process it starts has it — the test run, the dev server, the deploy, and every npm script, since each runs through the CLI; a file run with plain `node` from the workspace takes `--import platformkit/build/workspace-ts.mjs`. In a site's `node_modules` the `.mjs` is there and the hook is never asked. The same rule holds where the kit copies its own modules into the Edge Functions (the content pipe, `build/pipe-closure.mjs`): a module kept as TypeScript is copied with its types stripped, under the `.mjs` name its importers use, and the code generator reads a TypeScript file (`build/modules/kit.mts`) with its types blanked out so its edits land where they belong.
- **For a site, the JavaScript is emitted.** Node never strips types inside `node_modules`, so `build/compile.mjs` compiles the kit with `tsconfig.build.json` before it is packed (`prepack`) and before a source install, and copies the output beside each source: `x.mts` gives `x.mjs` and `x.d.mts`. Where TypeScript is not installed, as in a source install from GitHub, it strips each file with Node's own `module.stripTypeScriptTypes` instead. What it copied is listed in `.compiled.json`, and `--clean` (`postpack`) removes exactly that.
- **The Edge Functions are TypeScript too, and name their real files.** Deno has no resolve hook, so an import inside `supabase/functions` says `./gate.ts`, while the engine, which Node runs, imports the same module as `gate.js`. A site's Node cannot read TypeScript inside `node_modules`, so `compile.mjs` emits the JavaScript of each shared module the engine reaches beside its source, and `assemble` leaves those copies behind, because Deno reads the source. A site's own function that imports a kit module names the `.ts` (or `.mts`). `_shared/recurrence.js`, a placeholder `assemble` overwrites, and the vendored wasm stay as they are.
- **`npm run typecheck`** runs `tsc` over the engine (`packages/kit/tsconfig.json`) and the functions (`packages/kit/tsconfig.functions.json`, which reads Deno's globals and `npm:` imports as `any` through `supabase/functions/deno-shim.d.ts`), and `vue-tsc` over the theme (`packages/kit/theme/tsconfig.json`), and CI runs it. It does not read the real types of the functions' npm packages; only the Deno tests do, so a function's comment for such a line is `@ts-ignore`, not `@ts-expect-error`. JavaScript not yet converted is allowed and not checked. `typecheck.test.mts` runs both and hands each config a planted type error it must refuse: both once passed while reading nothing, because `npx` runs from the workspace package's root. It also puts every converted module through Node's own type stripper, because a passing check does not prove a file runs: an expect-error comment can hold a syntax Node refuses.
- **Nothing is held back from the check.** The conversion from JavaScript was mechanical (two scripts, since removed, made the strict check pass by marking every error they did not fix); every one of those marks has since been read and the error under it typed. What still tells the checker to look away says why on its line: `@ts-ignore` where a function's npm package has types only Deno can read, and three `@ts-expect-error`s, each with its reason. A value a test needs present is asserted (`x!`) rather than read as `any`, since a missing row there is the test failing. `any` itself is still written where a value's shape is open (a record from a site's content, a row the kit passes through whole); narrowing those is ordinary work, file by file.
- **The theme is published as TypeScript and as JavaScript.** Vite reads the `.ts` and the components; a site's Node reads the theme's manifest and schemas at build time, so `compile.mjs` strips the theme's TypeScript to `.js` beside it when the kit is packed, and `loadTheme` reads a manifest path a site has as `.js` from its `.ts` in the workspace. It strips the theme after `tsc` has run, because a `.js` beside a `.ts` is what TypeScript reads, and the engine would then be checked against the untyped copy.
- **A site may be TypeScript or JavaScript.** `platformkit.config.ts` is read where it is there and `platformkit.config.js` otherwise (`build/site-file.mts`), and the same goes for `velite.config`. Node strips a site's TypeScript itself, since a site's files are not in `node_modules`, which takes Node 22.18 or later. The workspace's sites are TypeScript and are checked by `tsconfig.sites.json`. A test that copies a site puts the copy in the workspace's `.cache`, for the same reason.
- **New tests are `node:test` files** (`*.test.mts`), which run every case and report every failure.

## Package releases and site deployment ownership

PlatformKit maintainers publish one package, `platformkit` (the engine with its theme inside it), from the PlatformKit repository. The manually triggered `Publish PlatformKit packages` workflow requires the exact version declared by `packages/kit/package.json`, runs the kit test suite, then publishes it to the public npm registry. It requires the repository secret `NPM_TOKEN`; it does not publish automatically on every commit. A site must not pin a version until it is available from npm. The same package runs from GitHub without a release: `npx github:platform-kit/core#<branch-or-tag> dev`.

Each site maintainer owns the site repository, its exact PlatformKit package versions, and its committed lockfile. To upgrade, change the package versions and lockfile together, then run `npm ci`, `platformkit test`, and `platformkit build` from the site repository before merging. The production host checks out and builds the site repository commit; the machine-local site registry only supports developer workflows and is not part of production deployment. For a backend deployment, the host runs `platformkit deploy` from that same checkout with its production environment and explicit deployment confirmation.

Before any production-facing deploy step, `platformkit deploy` checks that `package.json` directly pins both `platformkit` and `platformkit/theme` to exact versions and that `package-lock.json` resolves those same versions from an HTTPS package registry with integrity hashes. A missing lockfile, range, stale resolution, workspace link, or local package source refuses the deploy; release the packages and regenerate the site's lockfile before trying again. The other accepted route is the GitHub source: a site that declares `platformkit` as an exact version, or as the Core repository's GitHub address (`github:platform-kit/core#<ref>`), passes when the kit installed in its `node_modules` matches the receipt the source install recorded.

### Render build commands

When Render checks out the Core repository itself, set the repository root as its root directory and build the docs site with:

```sh
npm ci && npx platformkit --site sites/docs build
```

With Render's Root Directory set to the repository root, set its Publish Directory to `sites/docs/dist`; Render resolves that path relative to its Root Directory. The root install provides the workspace CLI, so this command does not require PlatformKit packages to be published to npm.

For a separately owned site repository, run commands from the site's root. Nothing needs installing first: the CLI fetched from GitHub installs the site's dependencies, and the kit and theme into them, before it runs the command. Build with:

```sh
npx --yes --package=github:platform-kit/core platformkit build
```

For a production deployment, with the site's production environment configured, run:

```sh
DEPLOY=1 npx --yes --package=github:platform-kit/core platformkit deploy
```

The log names what took the time: the versions installed, each command's and each step's time, and the whole deploy's. A read of the content rows that is not answered within 60 seconds stops the build, naming the address that did not answer. While the pages are written, a question several of them ask (a course's outline, on each of its lessons) is asked once; a page waits at most 20 seconds for an answer, then is written with its placeholder and the browser asks when it is opened. After three in a row the build stops asking and says so, and the pages that took over a second are named.

This avoids waiting for a release on npm; npm still installs the site's dependencies and fetches the GitHub-hosted CLI, run by the CLI itself, so a host's build command is the one line above. The source route installs the kit and theme into the site's `node_modules` without changing its manifest or lockfile. The GitHub checkout holds the kit's TypeScript uncompiled, so the CLI compiles it beside itself on first run (`build/compile.mjs`) before installing it into the site. A site that declares `platformkit` as a GitHub dependency has that whole checkout at `node_modules/platformkit`; the install copies the kit aside, replaces that folder with it, and the command carries on from the installed kit. So `npx github:platform-kit/core build` and `npx github:platform-kit/core deploy` run from the site's root with nothing before them. A host needs Node 22 (`.node-version` or `NODE_VERSION=22`); `dev` starts the development server and never finishes, so a build command is `build` or `deploy`. A CLI run from `node_modules` (`npx`, or the site's dependency) always treats the folder it is run in as the site; the workspace's default site (`PLATFORMKIT_DEFAULT_SITE`, `sites/docs`) is only for a PlatformKit workspace's own CLI.

## `platformkit build`

The build resolves `deployment.content` before running export or compiling the browser bundle: row-backed sites build with the CMS enabled, while file-backed sites build without it. If the site registers admin models and has a backend, a file-backed build is refused; it cannot silently produce an admin with only the live-data views.

Installs Playwright's Chromium, runs the content export when the site is in cloud mode (below), velite, the `prepare` steps, `vite build`, then the `site` steps — the form embed, the models' JSON and `prerender.mjs`: every public route (`routes.mjs`) rendered on the server — the theme's `entry-server.ts`, the same App the browser runs, loaded through the site's own vite config and rendered with Vue's `renderToString` — and written into the shell as `dist/<route>/index.html`: the page's markup in `#app`, its title, description, canonical and share card in `<head>`, `data-prerendered` and the look on the root, and whatever the page teleported to `<body>` as the body's first child. The browser takes that markup over (hydration) instead of drawing the page again. Plus `sitemap.xml` when the site has a public address. No browser renders pages: the whole step takes seconds, not minutes. The one browser step left is the share pictures — `share-images.mjs` photographs every share card and the icon first, so the written pages point at files that exist. `PRERENDER=0` skips the step, `SHARE_IMAGES=0` the pictures; without a browser the pages are still written and only the pictures wait; `PLAYWRIGHT_CHROMIUM_PATH` names a browser where the bundled one is not installed. Then **the app's own pages** (`prerender-app.mjs`): every address the app draws that the content list does not name — the community and its places, the courses and their lessons, each offer's checkout, the account, billing, the diagnostics — found by following the links in every rendered page, from a few seeds (the fixed pages, the community's address and its places, each product's `/checkout/<sku>`), and written to `dist/<address>/index.html` whole, body and head, as an anonymous visitor gets it, so a crawler reads the course catalogue, a lesson's outline or an offer with no script; a page that is somebody's own (the inbox, billing) is baked as the sign-in prompt a stranger is shown. A browser holding a session keeps that guest page hidden until the app knows who is signed in and has drawn their own (`memberGuard` in `prerender-app.mjs`, lifted in `app.ts`; shown after three seconds regardless). An address the app sends elsewhere (an old address, a place the visitor may not open) gets the plain shell, so the app starts there and forwards as it always has, and where it was sent is followed too; the kit's community places are all seeded, the Inbox's among them, since those are linked only for a member; an address made after the build — a post, a member's page — reaches the app through the host's one catch-all. Every page the build could know is a file at its slash address, which every host serves before any rule ([A page's address ends in a slash](#a-pages-address-ends-in-a-slash)). Last, **every picture a baked page names is a file**: a page names `/share/<kind>/<id>.png` whatever it is — a landing page, a product, a person — and the cards photographed first are only the default's, the articles' and the books', so every picture a baked page names is made a file — photographed from its card where it is not one yet (`completeShareImages` in `share-images.mjs`) — and the page is rewritten to name that file; a page whose card cannot be drawn names the default picture, or keeps the `share-image` function's address where the default was not drawn either. A card is photographed as soon as it is drawn, whatever else its page is still asking the backend for, and after three failures in a row the build stops trying and says so. A host therefore needs no `/share` rule. `app.ts` takes a written page over only at the address it was written for (`data-prerendered` matches the path); anywhere else it clears `#app` and mounts afresh.

Every page is written from the app's shell (`shell.html`, kept before the home is written over `index.html`), so nothing of one page reaches the next. Each render starts from clean shared state: a page's hold on the shared chrome (the site footer) is released before the next render, since nothing unmounts on the server. A reader's saved theme is set by a small script first in `<head>`, so a dark reader never sees the page paint light.

**What the server draws is what the browser takes over.** Anything the browser would draw differently is drawn the server's way first and changed after the take-over: the session starts once the page is taken over (the server drew the guest's page), and the page's own code chunk is fetched before the mount on both sides (`lib/page-code.ts`), so its teleported markup and the app's overlays are matched in the same order. The data a page reads is part of that match: a page asks for it through `usePageQuery` (TanStack Query, `src/lib/page-data.ts`), the server render waits for those queries and writes them into the page as `<script id="pk-data">`, and the browser loads them into its query cache before it mounts, so the take-over draws the same data without asking for it again. The app starts without loading the content rows first; a site in cloud mode checks for newer content after the page has loaded (see [cloud mode](/content/docs/running-a-site/settings/cloud-mode)). A component that touches `document` or `window` while rendering fails that page's render, the page is written as the shell, and the warning names it. `build/hydration.test.mts` builds the site with Vue's mismatch details on, renders it, opens every written page in a browser, and fails on any mismatch or page error.

**A page the prerender cannot bake still answers.** A page whose server render throws is listed in a warning (`[prerender] N page(s) could not be baked and are served as the app shell`, with each address and its error) and written as the shell (`keepAddress` in `prerender-app.mjs`), so the app draws it in the browser. On Render, where the fallback rewrites `/x` to `/x/index.html`, a page with no file would otherwise answer with an empty 200. `PRERENDER=strict` fails the build on such a page instead. **However the prerender ends** (every page baked, some failed, `PRERENDER=0`, no browser), its last act is to check every route it was given: each must have a non-empty `index.html`, a missing or empty one gets the shell (`ensureEveryAddress`), and a route that still has none fails the build, so a deploy never publishes an address that answers empty. The build log ends with `every route has a page (N)`. `platformkit test --e2e --only <site> --run packages/kit/build/site-build-pages.e2e.mjs` runs a site's whole production build on its test stack and checks every address in its sitemap.

**A build beside the dev server leaves it working.** `platformkit build` can run while `npm run dev` serves the same site. The prerender's own Vite server keeps its dependency cache in `node_modules/.vite-prerender`, apart from the dev server's `node_modules/.vite`; sharing one, the build rewrote it under the running server, and every page then answered `504 Outdated Optimize Dep`. The build also cleans and rewrites `public/static`, which loses the covers from the dev server's list of public files, so the dev server serves `/static/*` straight from that folder (`vite/index.mts`).

**A page under a running A/B test shows only the visitor's variant.** The prerender writes every variant into the page: the first in `#app`, which search engines read, and each other one in a `<template>`. A script in `<head>` reads the visitor's variant, or deals one by the test's weights, and when it is not the one in `#app`, a second script directly after `#app` puts that variant's markup in place before anything paints (`variantChooser` and `variantSwap` in `prerender-app.mts`). The app then takes over the variant it finds.

**Each page version keeps a copy, for heatmaps.** On a site that reports events (`analytics.sources` set), the prerender writes `page-versions.json` beside the pages — each address's version, a hash of its rendered content and variants — and, beside `dist/`, a copy of each page with its scripts removed and the styling files it uses. The backend step uploads them to the private `heatmaps` bucket, insert-only, so an unchanged page costs nothing. The dev server answers versions page by page and keeps copies in the local stack alone. See [Heatmaps](/content/docs/building-a-site/heatmaps).

**A signed-in visitor never sees the guest's page.** Every written page is the page a guest gets. A browser holding a Supabase session hides `#app` before the first paint, and the app shows it once it knows who is signed in and has drawn their page. A returning member is known at once: their identity is saved by the session (`src/lib/session.ts`, [the session API](/content/docs/reference/session-api)) and used while it is younger than `auth.session.maxAge`, refetched behind the page once stale, so the page is shown as soon as the app has drawn it. With nothing saved, the reads start while the app's code downloads. The page is shown early only when the app cannot come (a script that fails to load, an error before the app mounts), and after thirty seconds as the last resort.

**A page loads only what it shows.** Each route's code is its own chunk, and a landing page loads the chunks of its own sections, skins and hero stage before the take-over (`preloadSections` in `theme/src/components/landing/index.ts`). The app's overlays (sign-in, cart, call-to-action, the command palette, the footer) load after the page is up; a click or ⌘K before then is kept and answered when they arrive. UI strings load per scope with the code that reads them (see [strings](/content/docs/building-a-site/strings)), and content reaches a page through queries, answered in the page file and in a data file beside it (see [the content pipeline](/content/docs/building-a-site/content-pipeline)). The Supabase client is its own chunk too, loaded on first use (`getSupabase()` in `src/lib/supabase-env.ts`, beside the settings every caller reads first). The build fails when a list collection is part of a page's code, inside a chunk or imported statically by one, naming the collection and the chunk (`contentCheck` in `vite/entry-split.mts`).

**The next page is fetched before the click.** Every link the app opens itself has its page data file and code fetched ahead: when the link scrolls into view, while the browser is idle, and at once when the pointer rests on it or it takes focus (`startPrefetch` in `theme/src/lib/prefetch.ts`, using the same link rules as the router, `appLink` in `src/lib/router.ts`). Nothing is prefetched when the connection asks to save data or is 2G, and a link marked `data-no-prefetch` is left alone. A page may also start the signed-in reader's own queries in its `preload` option, with `prefetchReader(options)` (`src/lib/page-data.ts`) and the same options its setup passes to `pageQuery`: they are started, never waited on, and by the press their answers are usually in (the courses library does this). The build's own files (`/assets/`, `/_fonts/`) are kept by the browser for a year: their names carry a hash of their content, so a deploy that changes one gives it a new name, and the page names the new one. Every other file, whose name stays when it is replaced (a picture under `/img/` or `/uploads/`), and every page and data file, is kept but checked again on each visit (`Cache-Control: no-cache` in `build/hosts.mts`), so a deploy never pairs an old page with new code.

**A page is never shown half drawn, and never waits on a reader's own data.** A written page links the stylesheets of every component it draws (`stylesOf` in `build/prerender-app.mts`, from the build's `ssr-manifest.json`), so it paints styled before any script runs. Every page renders inside `<Suspense>` (`App.vue`). Content arrives as the route's payload (`/_data/<route>.json`, written by the build and made on request by the dev server, `devPayloads` in `vite/entry-split.mts`) and is drawn at once. What belongs to the signed-in reader (their courses, orders, bookings, a member panel) is read with `await pageQuery({ queryKey, queryFn })` or, for a screen with its own loader, `const pending = await firstLoad(load)` (`src/lib/page-data.ts`), and the page waits for it at most `GRACE_MS` (300 ms). An answer in by then is drawn with the page, once; a later one fills a placeholder of the part's size (`q.isPending` or `pending`, drawn with `WaitLines` from `theme/src/components/WaitLines.vue`), so the layout does not move, and no part says the reader has nothing before the backend has answered. A promise a page's setup waits on for any other reason goes through `briefly(p)`: whole on the server, at most `GRACE_MS` in the browser. An answer the reader saw earlier in the visit is drawn at once and asked for again behind the page once it is 30 seconds old. While a page change takes longer than 150 ms, for its code, its data file or this wait, a thin bar runs along the top (`App.vue`). The header and the first page wait for who is signed in at most the same 300 ms (`authShown` in `src/lib/auth.ts`); a slower account read fills in the header's links and buttons after. A page drawn where no payload carried its answers (an address made after the build) is held out of sight until what it read has arrived (`contentSettled` in `src/lib/content-query.ts`). Once a page resolves, the one-off entrances of its parts are taken to their end (`arriveWhole` in `theme/src/lib/arrive.ts`), so it arrives as it stays. The backend client is fetched while the browser is idle after the page has loaded (`theme/src/main.ts`), so the first page that reads from it does not wait for its download. `build/page-wait.test.mts` mounts pages under `<Suspense>` against a backend that answers after 2 seconds, and `build/page-wait.e2e.mts` does the same in a browser on the test run's app: a member presses a link to the courses and to the community, each is shown within 1.5 seconds with its placeholders, and they fill in once the backend answers.

## `platformkit deploy`

`deploy.mjs`, run with `DEPLOY=1` (or by CI) with the production environment. In order:

1. **The environment checks** (`deploy-checks.mjs`): what the content switches on decides what must be set, and the deploy is refused before a single command runs, with every missing or wrong setting named at once. Which variables a module can be asked for is declared by [its own manifest](/content/docs/building-a-site/modules); _when_ each is owed stays here, because that turns on the content. **A feature that is off asks for nothing, and that includes the backend itself.** A site that declares `deployment.backend: false` is asked for no database, no shadow, no relay and no push pair — it is asked for its own https origin, which the sitemap and every absolute link need whatever is behind the page — and a static site that switches on something needing a backend is refused **by the feature**: "the store is on and there is nowhere to keep an order", never "SUPABASE_URL is missing". A backed site is asked for the two Supabase keys, the production database's connection and the shadow database's, the mail relay where anything actually sends, and the VAPID pair while push is on. Anything for sale needs the selected payment provider's server credentials; with no provider selected, Stripe remains the default and needs its live key and webhook secret, while another provider needs the secrets declared for it. Preflight recognizes the four `HYPERSWITCH_*` settings and validates its declared profile capabilities, but the built-in Hyperswitch adapter file is not yet present, so selecting it currently fails assembly; those settings alone do not make it a usable checkout option. A book in print needs a printer for every printed format; a published session needs cal.com's secret and API key. A site whose providers may sell their own sessions needs the selected payment provider and terms for them to agree to — and the arrangement where the site itself collects on their behalf and files the reporting is **refused by name**, because that makes the operator a payment facilitator, which is a compliance programme rather than a setting. Every build step that is on asks for its `needs` — a variable, a tool on the path, a package the site installed — with the step named as the reason (the spoken books: the service key, git-lfs, the runtime and ffmpeg — and nothing at all while `TTS` is unset). A mock switched on is refused; `CONTENT_STORE` set to anything but `git` or `cloud` is refused (cloud is noted: the service key it needs is asked for always); a shadow that is production is refused; a wrongly shaped value (an origin with a path, a port that is not a number) is refused. **Some things can only be said, not checked.** An offer asking Stripe to work out tax needs Stripe Tax switched on with a registration for every place the shop sells — there is no key for it, nothing here can see it, and unconfigured Stripe returns _no tax_ rather than an error. So the deploy names the offers that asked and says to go and look, rather than refusing over a setting it cannot verify: a note, because blocking a deploy on a guess is worse than telling somebody where to check. `node build/deploy-checks.mjs --env .env.production` gives the same report by hand; `--test` runs its cases.
2. **The site**, before anything in the backend changes. `assemble` (local files only); in cloud mode, the **content export** (`content-export.mjs`): every row of `public.content` written out as a file before anything reads `content/` — a pending row (an edit not yet pushed) over the file; a pending deletion removing the file; the assets the checkout lacks pulled from the bucket. Three more rules **reconcile against the repository, and run only where one is in the cycle**: a file the repository holds wins over a row that is not pending (a developer's push over a stale row), a file with no row becomes one, and a row not pending with no file is removed. With `cloud: { repo: false }` none of them runs — a checkout that holds no content is not evidence that anything was deleted, and reading it as such would empty the database. `--dry` says what it would do. The export runs in two halves: the build's (`--files-only`, or `PLATFORMKIT_EXPORT=files`) writes the published rows out as files and writes nothing to the database or the bucket (the deploy runs it once, and tells the build it starts so with `PLATFORMKIT_EXPORT=done`), and the backend step's (`--database-only`) brings the rows and the bucket to the checkout and touches no file. On a first deploy, before the table exists, the build reads the checkout's own files.

   The `prepare` and `functions` steps: the words and designs the functions carry (`chat-email-strings`, `emails`, `funnels` compiled beside them); **print** — Chromium first, then `print.mjs --all` — runs only with `PRINT_BUILD=1`. Unset or any other value leaves the step off (`PRINT_BUILD is not 1`): no edition render or upload, print-index or printer-registry update, and no generated listing art on a fresh deploy box. `Book3D` places the cover from the book's markdown `cover` beneath the generated print sheet, so it remains visible when that generated art is absent. This gate affects deploy-time generation only; published printed offers still require printer credentials for live order fulfillment. **print-type** remains separate: it puts the type into the `print` bucket so `print-render` can set a book where there is no machine (only what the bucket lacks; the type changes almost never); the catalog is written beside the functions; the printer's webhook is registered when Lulu's keys are set.

   Every function's upload is measured as the Supabase CLI walks it — every file named on an import or export line of a file it reaches, comments and JSON included (`build/function-uploads.mts`) — and the deploy stops, naming the function, its size and its largest files, when one is over 4.4 MB, before anything is pushed: a host with no Docker bundles on Supabase's servers, which refuse a function over 5 MB with a 413 that names none. `function-uploads.test.mts` holds the same budget in the test lane. A function that needs one compiled artefact reads it alone (`compiled-catalog.ts`) rather than through `compiled.ts`, which carries all four; both put the `public.compiled` row over the file through `compiled-rows.ts`.

   Then the build itself (`npm run build` — the `prepare` steps again, the bundle, the `site` steps). A build that fails stops the deploy with the database, the functions, the secrets and the bucket unchanged.

3. **With `--nginx`, the served site checked** (`build/nginx.mts`): nginx found or placed (below), the configuration tested by `nginx -t`, then nginx started on a free port over `dist/` and asked what production will be asked — `/` and a prebuilt page without a trailing slash answer 200 with that page's own HTML, an address the build did not write answers the app shell, `/assets/__platformkit-check.js` answers 404, and `/v1/` reaches the backend. Any other answer stops the deploy before the backend step, naming the request and the answer.
4. **The backend, last, under the deploy lock** (`build/deploy-order.mts`): a Postgres advisory lock taken on the deploy's own connection to `SUPABASE_DB_URL` and held for the whole step, so a second deploy that reaches this point waits for the first; it is released when the step ends, fails or dies (the connection closes), with no table to clean. Then `supabase link`, and from here to the end of the step the functions are paused (below); **the plan** against production through the shadow database: computed, guarded, printed, applied — see [The database](/content/docs/building-a-site/the-database); in cloud mode, the export's database half; `functions deploy`, six at a time; the function secrets set from the environment; and The `after` steps: the auth settings written to the hosted project (`auth-config.mjs`: the site url, the redirect list, the two email designs); the catalog synchronized with the selected payment provider when its registration declares `catalog.sync`; the declared rooms projected (`spaces-push`), the calendar with them (`events-push`) and what can be earned beside it (`achievements-push`: the achievements and the trait rules, never anybody's badges); a dry run of the funnels' runner, which writes the hosted project's own url and key into `app_settings` on its first authorised call; **the spoken books**, only with `TTS=1` (speaking a library takes hours; a deploy is allowed minutes), then the voice's weights mirrored to the models bucket.

The host publishes the build. `build/nginx-deploy.test.mts` holds the order (the build failing, the check failing, the lock taken for the backend alone and released when it fails) and the lock itself against the test stack; `build/content-export.test.mts` holds the two halves of the export.

The spine — the guards, the build, the check, the lock, link, the plan, `functions deploy`, the secrets — is the deploy's own; everything else is a step, and a step that fails stops the deploy there.

**What a destructive plan costs, and who says yes.** The plan asks the database it is about to change what each destructive statement would actually lose — the rows a table holds, and for a column how many rows hold a value differing from that column's own _default_ (`role text default 'member'` whose every row says `member` holds nothing anybody wrote). A statement that would lose nothing is applied with no consent asked for, the same answer a generated column already gets, and the log says what it counted. A statement that would lose values is refused whole with the count beside it, and a count that could not be taken is `unknown` and refuses too — reading an error as "nothing to lose" would make this a trap rather than a net.

Consent is `PLATFORMKIT_ALLOW_DESTRUCTIVE`, and the refusal prints the value to set:

- **a digest** — eight hex over the plan's own destructive statements, so the allowance names _these_ statements and expires the moment they change. A later deploy bringing a different drop gets a different digest and refuses, which is why a variable left on the host permits nothing. `<digest>:<object>,<object>` narrows it further, to allow one drop and refuse another in the same plan.
- **a commit sha** — matched against the commit being deployed (git HEAD, else RENDER_GIT_COMMIT, GITHUB_SHA, VERCEL_GIT_COMMIT_SHA, `PLATFORMKIT_COMMIT`), for a deployment that would rather tie consent to a release.
- **`1`** — a standing permission, still honoured everywhere, for a real case like a first declared deploy against years of drift. The log says that is what it is, and prints the digest that would have scoped it.

The digest is over the statements rather than the commit because a removal has two sources and only one is a commit of the site's: a kit upgrade can drop a column with no site commit at all, and consent tied to a sha would admit it silently. `PRINT_COMMIT=1` lets a title made at the printer be committed back (a build box needs `PRINT_GITHUB_TOKEN`).

## While the backend changes

For the length of the backend step, after `supabase link`, the deploy keeps `maintenance.json` in the private `deploy` bucket: `{ "deploying": true, "build": "<the build's ID>", "at": "<time>" }`. It is written before the first part, `at` is rewritten before each part (the plan, the content's writes, `functions deploy`, the secrets, the `after` steps), and `deploying: false` is written when the step ends, whether it succeeds or fails (`build/maintenance.mts`). A file that cannot be written, as on a first deploy before the bucket exists, never stops the deploy; nothing is paused.

Every function starts in `serve()` (`supabase/functions/_shared/serve.ts`), which reads the file with the service key, keeps it 5 seconds, and before the function's own code runs answers `503`, `Retry-After: 15`, `{ "error": "deploying" }` with the CORS headers. It lets a call through when:

- the file cannot be read, says `deploying: false`, or was last refreshed more than 10 minutes ago (a deploy that died pauses nothing for long);
- the call is signed with the service key (the deploy's own calls, the cron, one function calling another);
- the call is an `OPTIONS` request;
- the call is a webhook whose sender does not retry.

**Webhooks.** A function that receives a webhook says who sends it and whether they retry a `5xx`: `serve(handler, { webhook: { sender, retries } })`, where `retries` may be decided per request. A sender that retries is paused and comes back; one that does not, or is not known to, is let through, so its event is not lost. Stripe, Hyperswitch, Instagram, Threads and LinkedIn retry; LiveKit, Cal.com, Lulu, Mixam and a managed social backend are let through. A site's own payment provider says so with `webhookRetries` in its registration; unsaid, it is let through. `build/maintenance.test.mts` refuses a webhook function without the declaration.

**The visitor.** The Supabase client is made with `deployingFetch` (`src/lib/deploying.ts`), and the few direct calls to the functions use it too. A call answered `deploying` is sent again every `Retry-After` seconds for up to 3 minutes, with a toast: "Updating the site". When it goes through, the toast goes and the caller gets the answer as if nothing happened; when the time runs out, the caller gets the `503` and shows its usual error. The analytics batches wait the same way without a toast. The words are theme strings (`pages`, `site-update`) a site can override.

**The reload offer.** Every build writes `/build.json` (`{ "build": "<ID>" }`) and carries the same ID in its bundle (`PLATFORMKIT_BUILD_ID`, set once by the deploy and generated when unset). A page fetches `/build.json` without the cache when its tab regains focus and when it navigates, at most once a minute (`src/lib/build-check.ts`). When the ID differs, it shows "This site was updated" with Reload and Later. It stays until one is pressed, is shown once per page (Later does not bring it back at the next focus), never reloads by itself and never signs anybody out. A static site gets the offer too, and nothing is paused because it has no functions.

**One deploy of overlap.** The new site goes live before the backend changes, and a page open from the previous build keeps calling the functions until it reloads. So a backend change keeps working for the previous build for one deploy: add the column or function the new build needs in one deploy, and remove what the old build used in the next.

`MAINTENANCE_MODE=0` turns the pause off: the deploy writes no file and every call goes through. It is not `LOCKDOWN_MODE`, which closes the site to everyone but the staff for as long as it is set. The pause lasts only for the backend step and closes nothing to anybody.

`build/maintenance.test.mts` holds the pause, the file, the declarations, the client's retry and the build check. `build/maintenance-stack.test.mts` holds them on the test stack and in a browser: a visitor's form submitted during the pause goes through once when the pause ends, and a page from an earlier build is offered a reload.

## Serving with nginx

`build/nginx.mts` makes the two files a site needs to be served by nginx instead of a static host. `outputRules` and `outputRedirects` give one `_redirects` in Netlify's format: the kit's rules for the enabled modules, merged with the site's own `_redirects` where it keeps one (a site rule naming a kit rule's address replaces it), ending with the app, `/* /shell.html 200`. `nginxConfig` turns that list into a whole nginx configuration, the same for every site: a file the build wrote always answers first, then the folder's page (`/pricing` → `pricing/index.html`, with no redirect), then the app shell; a missing file with an extension is a 404; each path answers with the headers of the merged `_headers` (below). A rule nginx cannot express (a named placeholder such as `/:id`, a `*` that is not a trailing `/*`, another status) stops it, naming the rule. `build/nginx.test.mts` runs the configuration in the official nginx image over a stand-in build. Every build writes that `_redirects` into `dist/` (the `served-rules` step; where `HOST_CONFIG` names netlify, the host's own file is left in its place).

`platformkit serve` serves a build that way: `platformkit build`, then `platformkit serve` (`--port`, or `PORT`, default 8080; `--dist`, default `dist`) shows exactly what production will serve. It uses nginx on the path; on Linux without one, it places the pinned official nginx in `.platformkit/bin/nginx` (nginx.org's Debian package and Debian's OpenSSL 3, unpacked without root, each checked against its recorded SHA-256; glibc 2.34 or later); elsewhere, where Docker runs, the official nginx image with the build mounted. A platform runs it as its start command.

**Dev follows the same rules.** `platformkit dev` applies the same merged list (`vite/served-rules.mts`, read again when a `_redirects` changes): a file first, then each rule — a proxy to the local stack's functions, a path, a 301 or 302 — a missing file with an extension as 404, and every other address to the app, which shows the not-found page for an address that is no page. Dev builds no pages, so prebuilt HTML is seen with `platformkit build` then `platformkit serve`. `build/nginx-dev.test.mts` runs a real Vite dev server with it.

**Three ways to deploy.**

|                   | Build command                        | Start command                   |
| ----------------- | ------------------------------------ | ------------------------------- |
| A static host     | `npx platformkit deploy`             | none: the host serves the files |
| nginx             | `npx platformkit deploy --nginx`     | `npx platformkit serve`         |
| nginx in an image | the platform builds the `Dockerfile` | the image starts nginx          |

All three run the deploy in the order above; `--nginx` adds the served-site check before the backend step. **What each needs from a platform:** the static option, a host that publishes a folder and reads `_redirects` or the rules `host-config` writes; the nginx option, a Node 22 build with the prerender's browser libraries (the same as the static build) and a start command, with the port in `PORT` (nginx is placed in the project when the runtime has none; glibc 2.34 or later); the image option, a platform that builds a Dockerfile and passes its environment variables to the build as build arguments of the same names. A platform that does not pass them by itself takes them as `--build-arg` flags on its deploy command.

**nginx on a platform with a build command and a start command**, step by step:

1. Create the platform's long-running service type (a web service), not its static-site type, from the site's own repository, with the repository root as its root directory and Node 22 (`NODE_VERSION=22` or `.node-version`).
2. Build command: `DEPLOY=1 npx --yes --package=github:platform-kit/core platformkit deploy --nginx`. Nothing runs before it.
3. Start command: `npx platformkit serve`. The build installed the kit into the site's `node_modules`, so this starts nginx over `dist/` without fetching anything.
4. Put every key the deploy asks for in the platform's environment; there is no `.env` file in production. A site with a backend also needs the backend's address, the same variable the build reads, while the service runs and not only while it builds: `serve` forwards the functions rule, `/v1/`, to it.
5. Leave `PORT` to the platform; `serve` listens on it.
6. Set the health check to `/`.

A push then builds and checks the site, changes the backend last, and starts nginx. A build or check that fails leaves the backend unchanged, and the platform keeps the previous version running.

**The image.** `npx platformkit deploy --nginx --docker` writes a `Dockerfile` and a `.dockerignore` (`.env*`, `node_modules`, `.git`, `dist`, `.platformkit`) and deploys nothing; commit them, and the platform builds the image on every push. Stage 1 is Node with the prerender's browser: it installs the dependencies, declares the deploy's keys as build arguments and runs `platformkit deploy --nginx`, then writes the nginx configuration as a template. Stage 2 is the official nginx image with the built output and that template, which the image fills with `PORT` (80 when unset) as it starts; it holds no Node, no source and no key, because build arguments stay in the stage that declares them. **The key list is the kit's**: the deploy's guards and the deployment's own keys, the functions' secrets, the bundle's public keys, each enabled module's keys, the payment provider's, every key an enabled step needs, and the site's `deployment.env`. Running `--docker` again refreshes both files while they carry the kit's marker line, so a module switched on brings its keys with it; delete the marker line and the files are the site's own, and are never touched again. A key the deploy needs and the platform did not pass stops the deploy by name before anything changes. `build/nginx-docker.test.mts` builds the generated file and searches the image's layers, history and environment for each key.

## Caching

Two parts keep a returning reader from waiting on files they already have, and both change the moment a deploy does.

**The response headers.** The kit's `deploy/_headers` (Netlify's format: a path, then its headers indented under it) holds the defaults; a site adds or overrides any of them in a `_headers` beside its `platformkit.config.js`, merged by path and header name, the site's value winning, the catch-all `/*` read last (`build/headers.mts`). The defaults:

| Paths                                                                       | `Cache-Control`                                                                                                |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `/assets/*`, `/_fonts/*`                                                    | `public, max-age=31536000, immutable`: the build names these by their content, so a changed file is a new name |
| `/sw.js`, `/build.json`, `/_redirects`, `/_headers`                         | `no-cache`: what says which build is current is asked for every time                                           |
| `/form.js`, `/form.css`, `/analytics.js`, `/static/array.js`, `/packs/js/*` | `public, max-age=300, stale-while-revalidate=86400`: scripts other sites embed at a fixed address              |
| `/*`                                                                        | `public, max-age=0, must-revalidate`: every page, answered "not modified" when nothing changed                 |

Every build writes the merged list to `dist/_headers` (the `served-rules` step), which Netlify and Cloudflare Pages read themselves; `platformkit serve` and the nginx image make a `location` per path from it, the most specific winning (an exact path, then the longer prefix, then `/*`), and set no header on an error answer, so a missing file is never kept a year. With `RENDER_API_KEY` set, the build also replaces the Render service's headers through its API (`PUT /v1/services/{RENDER_SERVICE_ID}/headers`); a refusal is said in the log and does not stop the build. Every build lists the headers beside the rewrite rules.

**The service worker.** The build writes `dist/sw.js` with Workbox (`build/service-worker.mts`, the `service-worker` step after the pages). It precaches the app's core: the scripts and styles `shell.html` loads, every file the entry preloads, their static imports, the fonts, and the shell itself. A hashed file carries no revision (its name is its version); the shell carries its content hash. After a deploy, the browser fetches only the entries whose name or hash changed, and deletes the ones no longer listed. A route's own chunk is kept the first time it is opened. Navigations go to the network first, falling back to the cached page after three seconds or offline, else to the shell. Images are answered from the cache and refreshed behind, at most a hundred for seven days. `/v1/`, `/api/`, `/xrpc/`, `/.well-known/`, other origins, anything but a GET, and files over 2 MB are never kept.

The app registers `/sw.js` in a production build with `updateViaCache: 'none'`, so the browser checks the worker on every load (`src/lib/sw-register.ts`). A new worker waits rather than take over an open page. While one is waiting, the next navigation inside the site activates it and loads that address in full (`takeNavigation` in `src/lib/router.ts`), so the reader sees the page they asked for once, from the new build, and no page runs files from two builds. `serviceWorker: false` in `platformkit.config.js` registers nothing and ships a `sw.js` that deletes the caches an earlier worker made and unregisters itself. `build/headers.test.mts` and `build/service-worker.test.mts` hold each case.

## A page's address ends in a slash

The build writes each page as `<address>/index.html`. Every host serves that file at `<address>/`, before any rule, but some find no file at `<address>` without the slash. So every page address the site publishes ends in a slash (`src/lib/address.ts`, `pageAddress`):

- **Links.** A template's `href`, written or bound, gets the slash form as the template is compiled (`vite/page-links.mts`). So do the links inside a `v-html`, which covers every document's markdown. The browser's build and the server render compile the same way, so a baked page is taken over with no difference. A site's own components get it too.
- **The head and the sitemap.** The canonical address, `og:url` and every sitemap entry end in a slash.
- **The address bar.** The router writes every address in the slash form, and corrects one reached without it in place, with no reload. Routes inside the app stay without the slash: `/pricing` is the page, `/pricing/` its address.

Left as they are: the root, files (a last segment with an extension), and the backend's, the share pictures', the build's and the API shapes' addresses (`/v1/`, `/share/`, `/assets/`, `/_…`, `/api/…`).

After the site's own rules, every host then has one more rule: `/*` → `/shell.html`.

- A page the build wrote is served as its file at its slash address: to a person, a search engine and a link preview alike.
- Every other address reaches the app, which draws it or the not-found page. That includes a post made after the build, a person's page, a page reached without the slash, and an address that is no page.
- No host is told a page's address, and no module lists its own. Analytics record a page's path without the slash, so `/pricing` and `/pricing/` are one page in the figures.

`build/page-address.test.mts` holds the rule, the links, the head, and the transform in both compiles.

## Nothing reaches production by accident

`dev`, `build` and the tests never link, push or deploy: only `deploy.mjs` with `DEPLOY=1`, a remote `VITE_SUPABASE_URL` and the allow-listed project ref may. A local run reads the local stack or `.env` and never a production key.

## The production host

The whole of it — what a host must do, the one file of rewrites, Netlify, Render, your own nginx — is [Hosting and the rewrites](/content/docs/building-a-site/dev-build-and-deploy); the short form:

The site is a static build served by the host (Render today), and everything else it needs from the host is a handful of **rewrite rules** to the project's Edge Functions, written once in the kit's own `deploy/_redirects` (inside the package, so a site built from its own repository reads it too; a site adds its own rules in a `_redirects` beside its config) — Netlify's format (`source destination status`, `:splat`, 200 a rewrite), `$SUPABASE_URL` standing for the project's address — the one place the rules live: `/api/media/*` to the images function, `/api/scheduling/v2/*` to `scheduling-api` (the Scheduling API, with `sessions` on), `/api/*` to `storefront-api` (the Store API, with `store` on — and the doors it tells apart and hands on: `/api/desk/api/v1/*` to `support-api`, `/api/content/spaces/*` and `/api/content/content/v1/*` to `content`, which is where the content API answers because `/spaces` on the site is the community's own address), `/api/desk/public/*` to `support-api` (the Support API's Client door, with `support` on), `/v1/*` to the functions (the emails' links and pixels, the analytics door at `/api/events`, the Forms API at `/api` — always), `/share/*` to the `share-image` function (the share pictures, where a host cannot run a browser — a redirect applies only where no file matches, so the build's own photograph wins and only a record published since it reaches the function), and `/* /shell.html 200` last (the app, for every address with no file of its own). `build/rewrites.mjs` reads it and writes the nginx template under `deploy/nginx`. **The host's rules are made by the kit and put on the host by the build, never typed in or committed** (`build/host-config.mjs`, the `host-config` build step, after the pages): **as few as the site needs**: its own pages need one rule to the backend, `/v1/*` (every function on the site's domain: the app's calls, its analytics, the links in mail), and none for `/share/*` in any shape: a page names its picture at the `share-image` function on `/v1` (`src/lib/seo.ts`), so a record published since the build — cloud mode never rebuilds — has its picture drawn on request, and a page the build bakes names the file it drew (below); nginx's sidecar answers the function's address with its own photograph; every other rule of this file gives outside software another product's API shape (Contentful's, cal.com's, Typeform's, Chatwoot's, Shopify's, PostHog's, atproto's) and is the host's only where `deployment.apis: true` says the site serves them. So the list is that one, then the app: `/*` to `/shell.html`, the same on every host, since every page the build wrote is a file at its slash address and is served before any rule. `HOST_CONFIG=netlify` writes `dist/_redirects` with the address filled. `RENDER_API_KEY` in a Render service's environment has each build replace that service's rules through Render's API (`PUT /v1/services/{RENDER_SERVICE_ID}/routes`, the whole list in order; Render sets `RENDER_SERVICE_ID`, and a rule set by hand that the list lacks is removed). A refused call fails the build with Render's answer. **Every build lists the rules the host needs**, numbered in the order the host applies them, for the host it runs on (the one `HOST_CONFIG` names, else Netlify where `NETLIFY` is set, else Render's shape), so a site whose host is set by hand reads them in the build log; listing them never stops a build. `platformkit host-config --print render` shows the same list, and names the outside tools' rules a site would add with `deployment.apis`. The rules proxy to `HOST_SUPABASE_URL`, else `VITE_SUPABASE_URL`. The shell is `dist/shell.html`, the app as built before any page was baked into `index.html` (prerender keeps it, with or without `PRERENDER=0`). `--check` in `npm test` refuses a rule a module needs and the file lacks, one for a module that is off, an order a first-match host would get wrong, a missing fallback, or a stale template, so the file is never behind the code. `PUBLIC_FUNCTIONS_URL` and `VITE_PUBLIC_FUNCTIONS_URL` then say `https://<domain>/v1`; without the rewrites the site's shell forwards the paths before anything loads (the open pixel alone cannot). A PostHog SDK with `api_host` set to the bare domain needs PostHog's eight paths rewritten too — optional, so not in the file; the deploy's notes say them. **Anywhere else**, `deploy/nginx/` is the site on nginx: a Dockerfile over `nginx:1.27-alpine` with the static build and the file's rules as a generated `location` per rule (`rewrites.inc.template`, filled from `SUPABASE_URL` at start), the fallback last — which hands an unmatched path to `@page` rather than straight to the shell, because that is where the crawler branch lives ([the prerender sidecar](/content/docs/building-a-site/dev-build-and-deploy)); a rule nginx implements its own way is left out of the generated include and says so (`NGINX_OWN` in rewrites.mjs — today the share pictures, which prerender.inc serves file-first and photographs with the sidecar, and rendering the rule twice would be a second `location ^~ /share/` and a refusal to start); `build/rewrites.test.mts` builds and runs it in Docker against the local stack and proves each rule reaches its function. The deploy runs as the host's build. A push to `main` deploys, so **the push is a decision**: commit locally, and push when the change is meant to go live.
