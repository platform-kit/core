---
title: Dev, build and deploy
description: The dev server and the local stack, the production build, and the deploy — with the environment checks that refuse it whole.
order: 51
sources:
  [
    packages/kit/build/dev-watch.mts,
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
    packages/kit/build/prerender-media.mts,
    packages/kit/build/prerender-app.mts,
    packages/kit/build/prerender-app.test.mts,
    packages/kit/build/prerender-media.test.mts,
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
  ]
reviewed: 2026-11-21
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

Measured on a large site: `vite build` peaks at **4.0 GB resident** over some nine and a half thousand modules, and completes with a **3 GB heap** (3.5 GB resident, ~30s). It dies at 2.5 GB and below with `Ineffective mark-compacts near heap limit`. Node's own default heap is derived from the machine's memory, so a developer's laptop is fine and a 2 GB deploy instance fails about 36 seconds in — which is how this was found.

So `platformkit build` asks for a 3 GB heap itself (`PLATFORMKIT_BUILD_HEAP`, above). **The instance still has to have the memory**: budget 4 GB for the build even though the site serves from static files afterwards.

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

`dev.mjs`: assembles `supabase/`; reads the site's stack from `supabase status`, starting it when it is not up — and, when another project's stack holds the ports `config.toml` names, saying which containers hold them and stopping; uses port `3000` by default and refuses an occupied public port rather than moving implicitly; `--port:auto` opts into searching upward, and runs Vite with `VITE_APP_URL`, `VITE_SUPABASE_URL` and the anon key set for that run, plus `supabase functions serve` on a generated `.env.dev` (`.env` + `APP_URL` for the run) — so a magic link, a checkout's return and the mock's landing all come back to the port the app is actually on, and two projects side by side never fight. The local auth server accepts any localhost port, so the port needs no restart. Flags: `--port N` (exact port), `--port:auto` (opt into automatic port selection), `--no-functions`, `--no-start` (fail rather than start the stack), and `--no-stack` — no Supabase at all, the app alone with its client unconfigured, for a site that has one and wants to work without it for an hour. **A site that has DECLARED it has none needs no flag**: `deployment: { backend: false }` is the static shape, and dev reads it from `deploymentShape` like everything else, so `npm run dev` inside such a site starts the app and nothing else. The docs site is one — `npm run docs:dev` at the workspace root, or `npm run dev` in `sites/docs`, on port `3000` by default (or `--port:auto` when explicitly requested), no Docker needed. (It used to start Supabase for it anyway and die on a compiled emails file that a site with no emails has no reason to hold, so the documented way to run the documentation did not run it.) **The data the functions import is made once the stack’s address is known**, not before: in cloud mode the content is rows, so the steps that read content reach for the store and the store needs that address. Made earlier, the spaces compile died with _supabaseUrl is required_ and took the whole dev server down with it — so the step sits after `supabase status` has answered and still before `functions serve`, which is what the order was always for. A change to `platformkit.config.js` restarts the server; a change to the plugin or a package dependency needs one by hand; after `npm install` every running Vite is stale (_504 Outdated Optimize Dep_) — restart it.

A site's ignored `.env` holds its local values (for example, its mocks, mail relay and API keys); the workspace-root `.env` holds workspace-wide settings. Neither should contain production values, and a site's `.env` leaves out the stack's URL, keys and `APP_URL`, which `dev` sets for each run. The kit keeps a site's `.env` out of its repository whatever its `.gitignore` says (`build/env-guard.mts`): every command writes the rule into the clone's `.git/info/exclude`, and refuses to run while such a file is tracked.

At the tooling-only workspace root, `npm run dev` starts `PLATFORMKIT_DEFAULT_SITE` (default `sites/docs`) unless `PLATFORMKIT_SITES` explicitly selects a multi-site set. The default may name a local site package or a fetched checkout under `sites/external/`; an unfetched registered selection fails with its fetch command. The root registry is `platformkit.sites.json`. It allocates internal Vite ports per selected site and uses port `3000` for the shared nginx front door by default; an occupied public port fails clearly, and `--front-door-port:auto` explicitly opts into searching. The `--port:auto` option does the same for direct single-site dev. Backend-enabled sites receive isolated Supabase projects with stable IDs: set `dev.projectId` in the site config, or the default is `pk_<site>_local`. Their service ports and credentials are runtime-only; a site declaring `deployment.backend: false` starts without a stack. Each site writes `<site>.stack-ready` once its stack answers (at once when it has none). The run gives that site's Vite three minutes from then, so a cold `supabase start` is never cut short, and gives up on a stack still not up after fifteen minutes. The run records and generated runtime Supabase configuration files are stored under `node_modules/.cache/platformkit`; Docker database volumes remain under Docker's control. Runtime files are cleaned up on shutdown or startup failure; a run killed outright takes its servers with it, and the next `npm run dev` stops any abandoned run before starting. From the workspace, `platformkit stop` stops registered process trees and site stacks without removing database volumes or shared Docker images. A root site is optional and requires both a root config and `PLATFORMKIT_ROOT_SITE`. Running `npm run dev` from one site's directory remains the single-site workflow; use `npm run dev -- --single` at the root with `PLATFORMKIT_DOMAIN` unset for a direct `localhost:<vite-port>` run. In the workspace multi-site workflow, the unqualified `http://localhost:<front-door-port>` is a development-only directory of selected sites. Each card uses its own running homepage's resolved title, description and Open Graph image, and opens that site at its named `.localhost` origin. Production routing is unchanged: an unassigned apex remains a 404.

### Editing a module while dev runs

Every file of a module is edited in its own folder, never in the assembled `supabase/`. Its screens, components, wording and browser logic are Vite's, served from the module's folder and hot-reloaded there. The rest is `dev`'s watcher (`build/dev-watch.mts`): a change to a module's functions, its shared function code or its `build/` folder assembles the tree again, and `supabase functions serve` runs the new code on its next request; a change to its schema, rows or seed assembles again and runs `platformkit migrate` on the dev database, which applies a change that loses nothing and refuses one that would drop or rewrite data, in which case the watcher says what to run; a change to a `module.ts` assembles again and restarts Vite (a function's settings are written into `config.toml`, which the function server reads only at start, so the watcher says to restart it). An edit made in `supabase/` itself is put back from its source, and the watcher names the file to edit (`node build/assemble.mjs --explain <path>` says where any file of the tree comes from). The kit's folders are watched only where the kit is a checkout. `build/dev-module-watch.test.mts` holds each of these, a component's hot update through Vite included.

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

For a separately owned site repository, run commands from the site's root. Install the site's locked dependencies, then build with the Core CLI and packages fetched from GitHub:

```sh
npm ci
npx --yes --package=github:platform-kit/core platformkit build
```

For a production deployment, with the site's production environment configured, run:

```sh
DEPLOY=1 npx --yes --package=github:platform-kit/core platformkit deploy
```

This avoids waiting for a release on npm; npm is still used to install the site's dependencies and fetch the GitHub-hosted CLI. The source route installs the kit and theme into the site's `node_modules` without changing its manifest or lockfile. The GitHub checkout holds the kit's TypeScript uncompiled, so the CLI compiles it beside itself on first run (`build/compile.mjs`) before installing it into the site. A site that declares `platformkit` as a GitHub dependency has that whole checkout at `node_modules/platformkit`; the install copies the kit aside, replaces that folder with it, and the command carries on from the installed kit. So `npx github:platform-kit/core build` and `npx github:platform-kit/core deploy` run from the site's root with nothing before them. A host needs Node 22 (`.node-version` or `NODE_VERSION=22`); `dev` starts the development server and never finishes, so a build command is `build` or `deploy`. A CLI run from `node_modules` (`npx`, or the site's dependency) always treats the folder it is run in as the site; the workspace's default site (`PLATFORMKIT_DEFAULT_SITE`, `sites/docs`) is only for a PlatformKit workspace's own CLI.

## `platformkit build`

The build resolves `deployment.content` before running export or compiling the browser bundle: row-backed sites build with the CMS enabled, while file-backed sites build without it. If the site registers admin models and has a backend, a file-backed build is refused; it cannot silently produce an admin with only the live-data views.

Installs Playwright's Chromium, runs the content export when the site is in cloud mode (below), velite, the `prepare` steps, `vite build`, then the `site` steps — the form embed, the models' JSON and `prerender.mjs`: every public route (`routes.mjs`) rendered in headless Chrome over `vite preview` into `dist/<route>/index.html` with `data-prerendered` on the root, plus `sitemap.xml` when the site has a public address — after `share-images.mjs` has photographed every share card and the icon on the same browser, so the baked pages point at files that exist. `PRERENDER=0` skips the prerender, `SHARE_IMAGES=0` the images; `PLAYWRIGHT_CHROMIUM_PATH` names a browser where the bundled one is not installed. Then **the app's own pages** (`prerender-app.mjs`): every address the app draws that the content list does not name — the community and its places, the courses and their lessons, each offer's checkout, the account, billing, the diagnostics — found by following the links the app draws on every baked page, from a few seeds (the fixed pages, the community's address and its places, each product's `/checkout/<sku>`), and written to `dist/<address>/index.html` as the shell with that page's own head (title, description, canonical, share card). Only the head is baked: what these pages show depends on who is signed in, and a body drawn for the build's anonymous visitor would show a member the guest's page until the app started. An address the app sends elsewhere (an old address, a place the visitor may not open) gets the plain shell, so the app starts there and forwards as it always has, and where it was sent is followed too; the kit's community places are all seeded, the Inbox's among them, since those are linked only for a member; an address made after the build — a post, a member's page — reaches the app through the host's fallback. So a host that serves only files at their exact address (Render) answers every page the build could know with a file of its own. Last, **every picture a baked page names is a file**: a page names `/share/<kind>/<id>.png` whatever it is — a landing page, a product, a person — and the cards photographed first are only the default's, the articles' and the books', so every picture a baked page names is made a file — photographed from its card where it is not one yet (`completeShareImages` in `share-images.mjs`) — and the page is rewritten to name that file; a page whose card cannot be drawn names the default picture. A host therefore needs no `/share` rule. `main.js` clears baked markup that belongs to another route.

The prerender preserves the muted state of audio and video in the HTML itself, so muted media remains silent before the app starts.

## `platformkit deploy`

`deploy.mjs`, run with `DEPLOY=1` (or by CI) with the production environment. In order:

1. **The environment checks** (`deploy-checks.mjs`): what the content switches on decides what must be set, and the deploy is refused before a single command runs, with every missing or wrong setting named at once. Which variables a module can be asked for is declared by [its own manifest](/content/docs/building-a-site/modules); _when_ each is owed stays here, because that turns on the content. **A feature that is off asks for nothing, and that includes the backend itself.** A site that declares `deployment.backend: false` is asked for no database, no shadow, no relay and no push pair — it is asked for its own https origin, which the sitemap and every absolute link need whatever is behind the page — and a static site that switches on something needing a backend is refused **by the feature**: "the store is on and there is nowhere to keep an order", never "SUPABASE_URL is missing". A backed site is asked for the two Supabase keys, the production database's connection and the shadow database's, the mail relay where anything actually sends, and the VAPID pair while push is on. Anything for sale needs the selected payment provider's server credentials; with no provider selected, Stripe remains the default and needs its live key and webhook secret, while another provider needs the secrets declared for it. Preflight recognizes the four `HYPERSWITCH_*` settings and validates its declared profile capabilities, but the built-in Hyperswitch adapter file is not yet present, so selecting it currently fails assembly; those settings alone do not make it a usable checkout option. A book in print needs a printer for every printed format; a published session needs cal.com's secret and API key. A site whose providers may sell their own sessions needs the selected payment provider and terms for them to agree to — and the arrangement where the site itself collects on their behalf and files the reporting is **refused by name**, because that makes the operator a payment facilitator, which is a compliance programme rather than a setting. Every build step that is on asks for its `needs` — a variable, a tool on the path, a package the site installed — with the step named as the reason (the spoken books: the service key, git-lfs, the runtime and ffmpeg — and nothing at all while `TTS` is unset). A mock switched on is refused; `CONTENT_STORE` set to anything but `git` or `cloud` is refused (cloud is noted: the service key it needs is asked for always); a shadow that is production is refused; a wrongly shaped value (an origin with a path, a port that is not a number) is refused. **Some things can only be said, not checked.** An offer asking Stripe to work out tax needs Stripe Tax switched on with a registration for every place the shop sells — there is no key for it, nothing here can see it, and unconfigured Stripe returns _no tax_ rather than an error. So the deploy names the offers that asked and says to go and look, rather than refusing over a setting it cannot verify: a note, because blocking a deploy on a guess is worse than telling somebody where to check. `node build/deploy-checks.mjs --env .env.production` gives the same report by hand; `--test` runs its cases.
2. `assemble`, then `supabase link`.
3. **The plan** against production through the shadow database: computed, guarded, printed, applied — see [The database](/content/docs/building-a-site/the-database). In cloud mode, the **content export** next (`content-export.mjs`): every row of `public.content` written out as a file before anything reads `content/` — a pending row (an edit not yet pushed) over the file; a pending deletion removing the file; the assets the checkout lacks pulled from the bucket. Three more rules **reconcile against the repository, and run only where one is in the cycle**: a file the repository holds wins over a row that is not pending (a developer's push over a stale row), a file with no row becomes one, and a row not pending with no file is removed. With `cloud: { repo: false }` none of them runs — a checkout that holds no content is not evidence that anything was deleted, and reading it as such would empty the database. `--dry` says what it would do. `npm run build` runs it again, idempotent.
4. The `prepare` and `functions` steps: the words and designs the functions carry (`chat-email-strings`, `emails`, `funnels` compiled beside them); **print** — Chromium first, then `print.mjs --all` — runs only with `PRINT_BUILD=1`. Unset or any other value leaves the step off (`PRINT_BUILD is not 1`): no edition render or upload, print-index or printer-registry update, and no generated listing art on a fresh deploy box. `Book3D` places the cover from the book's markdown `cover` beneath the generated print sheet, so it remains visible when that generated art is absent. This gate affects deploy-time generation only; published printed offers still require printer credentials for live order fulfillment. **print-type** remains separate: it puts the type into the `print` bucket so `print-render` can set a book where there is no machine (only what the bucket lacks; the type changes almost never); the catalog is written beside the functions; the printer's webhook is registered when Lulu's keys are set.
5. `functions deploy`; the function secrets set from the environment. First every function's upload is measured as the Supabase CLI walks it — every file named on an import or export line of a file it reaches, comments and JSON included (`build/function-uploads.mts`) — and the deploy stops, naming the function, its size and its largest files, when one is over 4.4 MB: a host with no Docker bundles on Supabase's servers, which refuse a function over 5 MB with a 413 that names none. `function-uploads.test.mts` holds the same budget in the test lane. A function that needs one compiled artefact reads it alone (`compiled-catalog.ts`) rather than through `compiled.ts`, which carries all four; both put the `public.compiled` row over the file through `compiled-rows.ts`.
6. The `after` steps: the auth settings written to the hosted project (`auth-config.mjs`: the site url, the redirect list, the two email designs); the catalog synchronized with the selected payment provider when its registration declares `catalog.sync`; the declared rooms projected (`spaces-push`), the calendar with them (`events-push`) and what can be earned beside it (`achievements-push`: the achievements and the trait rules, never anybody's badges); a dry run of the funnels' runner, which writes the hosted project's own url and key into `app_settings` on its first authorised call; **the spoken books**, only with `TTS=1` (speaking a library takes hours; a deploy is allowed minutes), then the voice's weights mirrored to the models bucket.
7. The site built (`npm run build` — the `prepare` steps again, the bundle, the `site` steps) and published by the host.

The spine — the guards, assemble, link, the plan, `functions deploy`, the secrets — is the deploy's own; everything else is a step, and a step that fails stops the deploy there.

**What a destructive plan costs, and who says yes.** The plan asks the database it is about to change what each destructive statement would actually lose — the rows a table holds, and for a column how many rows hold a value differing from that column's own _default_ (`role text default 'member'` whose every row says `member` holds nothing anybody wrote). A statement that would lose nothing is applied with no consent asked for, the same answer a generated column already gets, and the log says what it counted. A statement that would lose values is refused whole with the count beside it, and a count that could not be taken is `unknown` and refuses too — reading an error as "nothing to lose" would make this a trap rather than a net.

Consent is `PLATFORMKIT_ALLOW_DESTRUCTIVE`, and the refusal prints the value to set:

- **a digest** — eight hex over the plan's own destructive statements, so the allowance names _these_ statements and expires the moment they change. A later deploy bringing a different drop gets a different digest and refuses, which is why a variable left on the host permits nothing. `<digest>:<object>,<object>` narrows it further, to allow one drop and refuse another in the same plan.
- **a commit sha** — matched against the commit being deployed (git HEAD, else RENDER_GIT_COMMIT, GITHUB_SHA, VERCEL_GIT_COMMIT_SHA, `PLATFORMKIT_COMMIT`), for a deployment that would rather tie consent to a release.
- **`1`** — a standing permission, still honoured everywhere, for a real case like a first declared deploy against years of drift. The log says that is what it is, and prints the digest that would have scoped it.

The digest is over the statements rather than the commit because a removal has two sources and only one is a commit of the site's: a kit upgrade can drop a column with no site commit at all, and consent tied to a sha would admit it silently. `PRINT_COMMIT=1` lets a title made at the printer be committed back (a build box needs `PRINT_GITHUB_TOKEN`).

## Nothing reaches production by accident

`dev`, `build` and the tests never link, push or deploy: only `deploy.mjs` with `DEPLOY=1`, a remote `VITE_SUPABASE_URL` and the allow-listed project ref may. A local run reads the local stack or `.env` and never a production key.

## The production host

The whole of it — what a host must do, the one file of rewrites, Netlify, Render, your own nginx — is [Hosting and the rewrites](/content/docs/building-a-site/dev-build-and-deploy); the short form:

The site is a static build served by the host (Render today), and everything else it needs from the host is a handful of **rewrite rules** to the project's Edge Functions, written once in the site's `deploy/_redirects` — Netlify's format (`source destination status`, `:splat`, 200 a rewrite), `$SUPABASE_URL` standing for the project's address — the one place the rules live: `/api/media/*` to the images function, `/api/scheduling/v2/*` to `scheduling-api` (the Scheduling API, with `sessions` on), `/api/*` to `storefront-api` (the Store API, with `store` on — and the doors it tells apart and hands on: `/api/desk/api/v1/*` to `support-api`, `/api/content/spaces/*` and `/api/content/content/v1/*` to `content`, which is where the content API answers because `/spaces` on the site is the community's own address), `/api/desk/public/*` to `support-api` (the Support API's Client door, with `support` on), `/v1/*` to the functions (the emails' links and pixels, the analytics door at `/api/events`, the Forms API at `/api` — always), `/share/*` to the `share-image` function (the share pictures, where a host cannot run a browser — a redirect applies only where no file matches, so the build's own photograph wins and only a record published since it reaches the function), and `/* /index.html 200` last (a prerendered page as it is, else the shell). `build/rewrites.mjs` reads it and writes the nginx template under `deploy/nginx`. **The host's rules are made by the kit and put on the host by the build, never typed in or committed** (`build/host-config.mjs`, the `host-config` build step, after the pages): **as few as the site needs**: its own pages need one rule to the backend, `/v1/*` (every function on the site's domain: the app's calls, its analytics, the links in mail), and none for `/share/*` in any shape: a page names its picture at the `share-image` function on `/v1` (`src/lib/seo.ts`), so a record published since the build — cloud mode never rebuilds — has its picture drawn on request, and a page the build bakes names the file it drew (below); nginx's sidecar answers the function's address with its own photograph; every other rule of this file gives outside software another product's API shape (Contentful's, cal.com's, Typeform's, Chatwoot's, Shopify's, PostHog's, atproto's) and is the host's only where `deployment.apis: true` says the site serves them. So the list is that one, then every enabled module's `shellRoutes` — the addresses its manifest says are made after the build, such as `/spaces/*` (the spaces and every post in them), `<community>/post/*` and `/p/*` (the network's threads and people's pages), `/certificates/*` (courses) and `/cart/*` (the store) — to `/shell.html`, where the app draws them, then the host's fallback. `HOST_CONFIG=netlify` writes `dist/_redirects` with the address filled, the fallback the shell (Netlify finds a page's `index.html` itself). `RENDER_API_KEY` in a Render service's environment has each build replace that service's rules through Render's API (`PUT /v1/services/{RENDER_SERVICE_ID}/routes`, the whole list in order; Render sets `RENDER_SERVICE_ID`, and a rule set by hand that the list lacks is removed), the fallback `/*` → `/*/index.html`: Render serves a file only at its exact address, so `/pricing` reaches `dist/pricing/index.html` only through that rule, and the prerender writes a file for every page the build can know. A refused call fails the build with Render's answer. **Every build lists the rules the host needs**, numbered in the order the host applies them, for the host it runs on (the one `HOST_CONFIG` names, else Netlify where `NETLIFY` is set, else Render's shape), so a site whose host is set by hand reads them in the build log; listing them never stops a build. `platformkit host-config --print render` shows the same list, and names the outside tools' rules a site would add with `deployment.apis`. The rules proxy to `HOST_SUPABASE_URL`, else `VITE_SUPABASE_URL`. The shell is `dist/shell.html`, the app as built before any page was baked into `index.html` (prerender keeps it, with or without `PRERENDER=0`). `--check` in `npm test` refuses a rule a module needs and the file lacks, one for a module that is off, an order a first-match host would get wrong, a missing fallback, or a stale template, so the file is never behind the code. `PUBLIC_FUNCTIONS_URL` and `VITE_PUBLIC_FUNCTIONS_URL` then say `https://<domain>/v1`; without the rewrites the site's shell forwards the paths before anything loads (the open pixel alone cannot). A PostHog SDK with `api_host` set to the bare domain needs PostHog's eight paths rewritten too — optional, so not in the file; the deploy's notes say them. **Anywhere else**, `deploy/nginx/` is the site on nginx: a Dockerfile over `nginx:1.27-alpine` with the static build and the file's rules as a generated `location` per rule (`rewrites.inc.template`, filled from `SUPABASE_URL` at start), the fallback last — which hands an unmatched path to `@page` rather than straight to the shell, because that is where the crawler branch lives ([the prerender sidecar](/content/docs/building-a-site/dev-build-and-deploy)); a rule nginx implements its own way is left out of the generated include and says so (`NGINX_OWN` in rewrites.mjs — today the share pictures, which prerender.inc serves file-first and photographs with the sidecar, and rendering the rule twice would be a second `location ^~ /share/` and a refusal to start); `build/rewrites.test.mts` builds and runs it in Docker against the local stack and proves each rule reaches its function. The deploy runs as the host's build. A push to `main` deploys, so **the push is a decision**: commit locally, and push when the change is meant to go live.
