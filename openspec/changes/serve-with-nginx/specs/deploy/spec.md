# Spec Delta

## ADDED Requirements

### Requirement: A deploy can serve the site with nginx

`platformkit deploy --nginx` SHALL build the site and write an nginx configuration for it, and `platformkit serve` SHALL run nginx over the result. The configuration SHALL be the same for every site and every build apart from the rules of its `_redirects`: it SHALL NOT depend on which pages a build wrote.

#### Scenario: a prebuilt page at its clean address

- **WHEN** a visitor opens a page the build wrote, without a trailing slash (`/pricing`)
- **THEN** they are served that page's own HTML at that address, with status 200 and no redirect

Test: `build/nginx.test.mts`

#### Scenario: an address the build did not write

- **WHEN** a visitor opens an address no file answers (`/community/post/abc`)
- **THEN** they are served the app shell with status 200, and the app shows the page or its not-found page

Test: `build/nginx.test.mts`

#### Scenario: a missing file

- **WHEN** a request asks for a file with an extension that the build did not write (`/assets/none.js`)
- **THEN** it answers 404, never the app shell

Test: `build/nginx.test.mts`

#### Scenario: the backend through the site's address

- **WHEN** a request is sent to `/v1/…`
- **THEN** it reaches the project's functions, with the project's host

Test: `build/nginx.test.mts`

#### Scenario: the platform's port

- **WHEN** `PORT` is set in the environment nginx starts in
- **THEN** nginx listens on it, and on 80 when it is not set

Test: `build/nginx.test.mts`

### Requirement: nginx is installed when missing

When no `nginx` is on the path, the deploy SHALL place a pinned official nginx in the project, verified against a recorded checksum, without root and without changing the system.

#### Scenario: a runtime without nginx

- **WHEN** `platformkit deploy --nginx` runs where no `nginx` is on the path
- **THEN** the pinned nginx is placed in `.platformkit/bin/`, the check runs with it, and `platformkit serve` uses it

Test: `build/nginx.test.mts`

#### Scenario: a download that does not match

- **WHEN** the downloaded nginx does not match its recorded checksum
- **THEN** the deploy stops before it changes anything, and nothing is placed in the project

Test: `build/nginx.test.mts`

### Requirement: The served site can be previewed locally

`platformkit serve` SHALL serve a local build exactly as production serves it: with nginx on the path, else with the pinned nginx on a Linux machine, else with the official nginx image in Docker. `platformkit dev` SHALL show the not-found page for an address that is no page, as the served site does.

#### Scenario: a preview on a developer's machine

- **WHEN** a developer without nginx installed runs `platformkit build` then `platformkit serve` on a machine with Docker
- **THEN** the site is served by the official nginx image with the generated configuration, at a local address the command prints

Test: `build/nginx.test.mts`

#### Scenario: a wrong address in dev

- **WHEN** an address that is no page is opened on `platformkit dev`
- **THEN** the not-found page is shown at that address

Test: `build/module-routes.test.mts` (the route census, dev)

### Requirement: Dev follows the same rules

`platformkit dev` SHALL apply the same merged rule list the build writes to `_redirects` (the kit's rules and the site's own, the site's winning): a file first, then each rule, a missing file as 404, every other address to the app.

#### Scenario: a rule in dev

- **WHEN** a site's `_redirects` proxies `/api/tool/*` to a function, and `/api/tool/x` is opened on `platformkit dev`
- **THEN** it reaches that function on the local stack, as the served site would

Test: `build/nginx-dev.test.mts`

#### Scenario: a missing file in dev

- **WHEN** a file with an extension that does not exist is requested on `platformkit dev`
- **THEN** it answers 404, never the app

Test: `build/nginx-dev.test.mts`

### Requirement: One rule file

Every build SHALL write one `_redirects` file in Netlify's format into its output: the kit's rules for the site's enabled modules, merged with the site's own `_redirects` when its repository has one. nginx's configuration SHALL be generated from that file.

#### Scenario: a site without its own rules

- **WHEN** the site's repository has no `_redirects`
- **THEN** the output's `_redirects` holds the kit's rules for its enabled modules, ending with `/* /shell.html 200`

Test: `build/nginx.test.mts`

#### Scenario: a site rule that conflicts with a kit rule

- **WHEN** the site's `_redirects` names an address the kit's rules also name
- **THEN** the site's rule replaces the kit's, in the output file and in nginx's configuration

Test: `build/nginx.test.mts`

#### Scenario: a prebuilt page under a rule

- **WHEN** a rule's address is also a file the build wrote
- **THEN** the file is served

Test: `build/nginx.test.mts`

#### Scenario: a rule nginx cannot express

- **WHEN** the merged rules hold a rule nginx cannot express
- **THEN** the build stops and names the rule

Test: `build/nginx.test.mts`

### Requirement: The backend is changed last

Every deploy SHALL build the site, and with `--nginx` verify the served result, before it changes the database, the functions, the secrets or the content bucket. Content SHALL only be read during the build; its writes SHALL run with the backend.

#### Scenario: the build fails

- **WHEN** the site build fails
- **THEN** the deploy stops, and the database, the functions, the secrets and the content bucket are unchanged

Test: `build/nginx-deploy.test.mts`

#### Scenario: the check fails

- **WHEN** any request of the check gets an answer other than the one required
- **THEN** the deploy stops before the backend step, naming the request and the answer

Test: `build/nginx-deploy.test.mts`

#### Scenario: content read during the build

- **WHEN** a site whose content lives in the database is built
- **THEN** its content is read and nothing is written to the repository, the database or the bucket until the backend step

Test: `build/content-export.test.mts`

#### Scenario: the order without the flag

- **WHEN** `platformkit deploy` runs without `--nginx` for a site with a backend
- **THEN** it builds the site first and changes the backend last, and a failed build changes nothing

Test: `build/modes.test.mts`

### Requirement: One deploy changes the backend at a time

The backend step SHALL hold a lock in the database for its whole length, and SHALL release it when it ends, whether it succeeds or fails.

#### Scenario: two deploys at once

- **WHEN** a second deploy reaches the backend step while the first holds the lock
- **THEN** it waits until the lock is released, then applies its own changes

Test: `build/nginx-deploy.test.mts`

#### Scenario: a deploy that fails

- **WHEN** the backend step fails
- **THEN** the lock is released, and the next deploy can take it

Test: `build/nginx-deploy.test.mts`

### Requirement: An image carries no key

`platformkit deploy --nginx --docker` SHALL write a two-stage Dockerfile and a `.dockerignore` when the repository has none. The first stage SHALL run the deploy with the keys as build arguments the kit generates; the shipped image SHALL hold the built output, its configuration and nginx, and nothing else.

#### Scenario: the shipped image

- **WHEN** the image is built with every key supplied, and its layers, history and environment are inspected
- **THEN** no key's value is found, and no Node or source code is in it

Test: `build/nginx-docker.test.mts`

#### Scenario: a module that needs a key is enabled

- **WHEN** a site enables a module that needs a key, and `--docker` runs again
- **THEN** the Dockerfile the kit wrote declares that key, and the site wrote nothing by hand

Test: `build/nginx-docker.test.mts`

#### Scenario: a key is missing on the platform

- **WHEN** the image is built without a key the deploy needs
- **THEN** the deploy names the key and stops before it changes anything

Test: `build/nginx-docker.test.mts`

#### Scenario: the site's own Dockerfile

- **WHEN** the repository has a Dockerfile the kit did not write
- **THEN** `--docker` leaves it and the `.dockerignore` unchanged

Test: `build/nginx-docker.test.mts`

### Requirement: An address that is no page shows the not-found page

An address no page claims SHALL show the not-found page at that address, never another page under it, and the not-found page SHALL tell search engines not to index it. A site SHALL be able to replace the page by name.

#### Scenario: a wrong address

- **WHEN** an address that is no page is opened, directly or by a link
- **THEN** the not-found page is shown, the address stays as it was typed, and the page carries `noindex`

Test: `build/module-routes.test.mts` (the route census), `build/nginx.test.mts`

#### Scenario: a site's own not-found page

- **WHEN** a site names `NotFoundPage` in its `overrides`
- **THEN** its own page is shown for every address that is no page

Test: `build/module-routes.test.mts`

### Requirement: The static deploy keeps its host rules

`platformkit deploy` without `--nginx` SHALL write the host's rules from `build/host-config.mts` as before.

#### Scenario: a static deploy

- **WHEN** a site deploys without `--nginx`
- **THEN** the existing host-rule tests pass unchanged

Test: `build/modes.test.mts`, `build/host-config.test.mts`

### Requirement: The kit names no hosting vendor in this option

The `--nginx`, `--docker` and `serve` code SHALL use only Docker's and nginx's own conventions (`PORT`, build arguments, a Dockerfile) and SHALL NOT name or call a hosting vendor.

#### Scenario: the option's files

- **WHEN** the option's files are searched for a vendor's name or API
- **THEN** none is found

Test: `build/nginx.test.mts`
