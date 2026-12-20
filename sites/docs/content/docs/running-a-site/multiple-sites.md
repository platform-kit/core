---
title: Several sites on one host
description: Run local and separately owned sites through one development workspace and deploy them from independent repositories.
order: 12
sources:
  [
    packages/kit/build/dev-directory.mts,
    packages/kit/build/dev-directory.css,
    packages/kit/build/dev-directory.test.mts,
    packages/kit/src/lib/seo-head.ts,
    packages/kit/src/lib/seo.ts,
    packages/kit/vite/index.mts,
    packages/kit/theme/src/content/ui/site-directory.md,
    packages/kit/theme/src/pages/SharePage.vue,
    packages/kit/build/sites.mts,
    packages/kit/build/hosts.mts,
    packages/kit/build/dev.mts,
    packages/kit/build/dev-workspace.mts,
    packages/kit/build/dev-runtime.mts,
    packages/kit/build/dev-ports.mts,
    packages/kit/build/dev-stop.mts,
    packages/kit/build/dev-owner.mts,
    packages/kit/build/rewrites.mts,
    packages/kit/build/sites-host.test.mts,
    packages/kit/build/site-boundary.mts,
    packages/kit/build/site-boundary.test.mts,
    packages/kit/build/boundary-review.mts,
    packages/kit/build/boundary-review.test.mts,
    .husky/pre-commit,
    .husky/commit-msg,
    .husky/pre-push,
    packages/kit/build/site-repositories.test.mts,
    packages/kit/build/deploy-pins.mts,
    packages/kit/build/deploy-pins.test.mts,
    packages/kit/build/deploy.mts,
    .github/workflows/kit.yml,
    packages/kit/build/dev-workspace.test.mts,
    packages/kit/build/dev.test.mts,
    packages/kit/build/dev-stop.test.mts,
    packages/kit/build/rewrites.test.mts,
    packages/kit/bin/platformkit.mjs,
    packages/kit/build/runtime-paths.mts,
    packages/kit/build/source-install.mts,
    packages/kit/build/source-cli.test.mts,
    deploy/nginx,
    package.json,
  ]
reviewed: 2026-12-17
---

The workspace root contains PlatformKit's packages and generic fixtures. A separately owned site stays in its own Git repository; it is fetched to `sites/external/<name>` and is not part of the root npm workspaces. The root registry is `platformkit.sites.json`. `platformkit sites` lists both kinds of sites. Use `platformkit sites --json` for their full paths and pin information. A registered repository that has not been fetched is listed with the command needed to fetch it. Site names are DNS labels. `PLATFORMKIT_DEFAULT_SITE` selects the site used by root commands (default `sites/docs`) and accepts either a site name or a path. `PLATFORMKIT_SITES` explicitly selects one or more sites for multi-site development, taking precedence over the default; `PLATFORMKIT_ROOT_SITE` optionally names a configured site at the workspace root.

## Fetch a site for local development

Register and fetch the exact commit you want to use:

```sh
platformkit sites fetch <name> [--url <git-url>] --ref <40-character-commit>
```

The URL may be HTTPS, SSH, or a local Git URL. Instead of `--url`, set `PLATFORMKIT_SITE_<NAME>_GIT_URL`, with the site name uppercased and hyphens changed to underscores. The full commit SHA is required; a moving branch or tag is not a reproducible pin. Fetching checks out that commit and records the remote and pin in `platformkit.sites.json`. The registry is local state, and fetched checkouts under `sites/external/` are gitignored while generic fixtures remain tracked. Fetching does not run the site's package lifecycle scripts. A fetched site's `.env` stays out of its repository even if its `.gitignore` omits it: the kit writes the rule into the checkout's `.git/info/exclude` the first time it runs there. Install its dependencies explicitly from the checkout:

```sh
cd sites/external/<name>
npm ci
```

If the site repository changes, update only after choosing the new full commit SHA:

```sh
platformkit sites update <name> --ref <new-40-character-commit>
```

An update refuses a checkout with tracked edits or untracked files and does not reset, clean, or remove them. Commit or otherwise preserve that work, then retry. A fetched site can be worked on here before its commits are pushed: a checkout at its pinned commit with local commits on top runs, and `platformkit sites` and `platformkit dev` say how many commits it is past its pin. Once those commits are pushed, `platformkit sites update <name> --ref <commit>` moves the pin forward to them without touching the checkout. An update that would leave a local commit behind is refused, as is a checkout that is neither at its pin nor built on it; restore the pin, or a commit built on it, first. `platformkit sites` reports the registered revision, how far a checkout is past it, and whether it has local changes. From the workspace root, `platformkit dev` uses `PLATFORMKIT_DEFAULT_SITE` (default `sites/docs`); set it to the fetched site's name to run that checkout. Set `PLATFORMKIT_SITES` explicitly when you want several sites behind the shared front door. A registered but unfetched selected site prevents startup and prints the fetch command.

For a private GitHub HTTPS remote, provide `PLATFORMKIT_GITHUB_TOKEN` (or `GITHUB_TOKEN` / `GH_TOKEN`). The token is passed to Git as temporary process configuration; it is not added to the remote URL or saved in `platformkit.sites.json`. SSH remotes use the machine's SSH agent, and other HTTPS hosts use the configured Git credential helper.

Generic fixtures under `sites/` continue to work without a remote. A fetched site is discovered by its declared local name, receives its own development server and—when enabled—its isolated Supabase project, and remains outside the tracked `sites/*` npm workspace glob. This keeps the workspace lockfile independent of which repositories happen to be fetched on a developer's machine.

`platformkit dev` routes the selected sites through one local front door, using each site name under `PLATFORMKIT_DOMAIN` (for example, `docs.localhost:3000`) while Vite serves the app. Docker must be running for this shared front door; a startup error from it means the named local URLs are not ready, even if a site's Vite server has started. The front-door container only needs the selected site names and their allocated Vite ports; a fetched site does not need to be copied into the container image. Each site has three minutes for its Vite server to answer, counted from when its Supabase stack is up rather than from when the run began, so a first start that pulls images or restores a database from its backup is not cut short. A stack that fails to start, or is still not up after fifteen minutes, stops the run and names the site.

If a run ends without its normal cleanup, the next `platformkit dev` takes over only resources recorded for this checkout. It waits for earlier site servers and their function servers to finish stopping, and its one line names each resource it clears: a site by its port, the front door by its port, or a stale run record if no live resource remains. A second attached run is refused, and any listener the kit cannot verify is left untouched.

The same goes for testing. `npm run test:e2e` gives every registered site with a backend a test stack of its own — built fresh from that site's files, on ports and project names that never meet the development ones — and runs its end-to-end checks there, several sites side by side (`--only <site>` for some). A site's checks reach only its own stack. The run happens in a container built from the workspace's files and each fetched site's, as git lists them: the fetched checkout's pin is verified on the host before the image is built, and inside the container the site is those files, not a checkout.

## Keep a site's name out of the kit

A site fetched into `sites/external/` is a separate project, and its name, address and own words never go into the PlatformKit repository. The workspace checks this at every commit. The words come from the fetched sites themselves, so the kit never lists them: each site gives its name (the `name` in its config file) and the first word of its folder, and it can add more in its own repository, one per line, in `.platformkit/boundary` (a `#` starts a comment).

- **pre-commit** refuses a staged file whose text or path holds one of the words.
- **commit-msg** refuses a commit message that holds one.
- **pre-push** checks every commit being sent, so a commit made with `--no-verify` is still caught.
- `build/site-boundary.test.mts` checks every tracked file, path and link, so the test suite catches a leak too.

To check by hand, run `node --import ./packages/kit/build/workspace-ts.mjs packages/kit/build/site-boundary.mjs` from the workspace root. It prints each file and line that names a site and exits with 1. With no site fetched, as in a clean clone or CI, there is nothing to refuse.

To check the whole history, add `--history` (or `--history <rev>`). Every commit's message, paths and added lines are checked against the sites' names and against the titles, slugs, authors and names in each fetched site's compiled content (`.velite`, so build the site first). A word one of the kit's own sites also holds, or that the kit's files hold today, is left out: the tree check judges the tree, and an everyday phrase is not a leak.

A word check only finds a site's name. It misses a site's book used as sample data, a spec that explains what one site needs, and a feature worded in purely technical terms that only one site wanted. So **pre-commit** also has a model review the staged change (`build/boundary-review.mts`). It reads what each fetched site is from `sites/external/` (its config, readme and the titles of its compiled content) and refuses three things:

- a site's content anywhere in the kit, sample data and fixtures included;
- a site's motivation in a spec, doc or comment;
- a capability shaped around one site, including a new export whose only caller is in a fetched site.

Each refusal names the file and what to move. The review runs the `claude` CLI headless, with no tools or settings. Where the CLI is not installed it is skipped with a note. A person may skip it for one commit with `PLATFORMKIT_SKIP_BOUNDARY_REVIEW=1`.

An assistant working in the workspace splits a request that touches both sides in its OpenSpec proposal, and the person approves the split with the proposal (see Claude Code hooks). For an assistant the review is never skipped.

**pre-push** checks the commits being pushed, as Git names them to the hook, not the branch that happens to be checked out.

## Build and deploy a site independently

A production build starts from the site's own repository and commit. Install the site's other dependencies there, then run its documented build and test commands. A site may use exact PlatformKit package versions from its lockfile or invoke the Core CLI from GitHub with `npx github:platform-kit/core build` and `DEPLOY=1 npx github:platform-kit/core deploy` (or the equivalent `npx --yes --package=github:platform-kit/core platformkit deploy`); neither needs a branch or version pin. A site that depends on `platformkit` as `github:platform-kit/core` has the whole Core checkout at `node_modules/platformkit`; the install copies the kit aside and replaces that folder with it. A CLI run from `node_modules` always takes the folder it is run in as the site, so a site repository never needs `PLATFORMKIT_DEFAULT_SITE`. The kit package carries its default email designs, so a site that has not drawn every email kind still builds from the source route. The source route installs the kit and theme from the Core repository into the site's `node_modules`, without changing its manifest or lockfile. The receipt compares each installed package with the exact file list npm packs from that Core checkout, so development-only files do not create a false mismatch; deploy verifies the receipt against the public Core repository before deployment steps begin. The CLI then runs the deploy script from those installed packages, so it uses their dependencies rather than assuming the transient `npx` package has the whole workspace installed. No Core source is copied into the site repository. Changing a local site pin does not publish packages or deploy anything.

For a multi-site host, build each selected site from its own repository, then configure the host with `PLATFORMKIT_DOMAIN`, `PLATFORMKIT_SITES`, and `PLATFORMKIT_SITES_MODE=files`. Backend URLs are supplied per site using `SUPABASE_URL_<SITE>`; replace hyphens in the site name with underscores and uppercase it. A selected site that requires a backend but has no URL is refused before nginx starts. Each server block serves that site's build and generated rewrites. `PLATFORMKIT_APEX` optionally names the site that also answers on the bare domain. TLS certificates are mounted at `/etc/nginx/certs/fullchain.pem` and `/etc/nginx/certs/privkey.pem`; the host, not the image, obtains them.

A single-site host can continue to build and deploy directly from that site's repository with the site's own deployment settings. The selected payment provider and its server secrets are resolved from that site's config and environment; one site's provider selection is not shared with another. Package publication is a PlatformKit release action; it is not triggered by a site fetch, pin update, or site deployment. After the kit CI passes, a `kit-v<version>` tag publishes both `platformkit` and `platformkit/theme` to npm and GitHub Packages; a site updates both exact pins and its lockfile in a separate change.
