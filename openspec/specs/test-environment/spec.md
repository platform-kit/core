# test-environment Specification

## Purpose
Where tests that need a backend run: on a stack made for the run, never on one a person is working with, in a container of their own, and side by side without meeting.

## Requirements

### Requirement: A test never reaches any stack but the run's own

A test SHALL reach a database, a function or a stack's API only inside the end-to-end run, and only on the stack that run built for it from the site's files. Before a test may use a stack, its API and its database SHALL be shown by Docker to be end-to-end containers (`…_e2e`). This SHALL hold however the test is started and whatever its environment names, for the test helper, the storage helpers and every process a test starts. Outside the run there SHALL be no stack, and a stack test SHALL skip.

#### Scenario: a test started by hand with a dev stack in its environment

- **WHEN** a stack test is started outside the end-to-end run with a dev run's addresses and keys in its environment
- **THEN** it is given no stack, the storage helpers give it no address or key, and it skips without touching the dev database

Verified by: `build/test-stack.test.mts`

#### Scenario: a dev stack named as the run's

- **WHEN** a test inside the end-to-end run is given an address whose port Docker shows belongs to a dev stack, or to nothing
- **THEN** the test ends, naming what answered on that port, before it reaches it

Verified by: `build/test-stack.test.mts`

### Requirement: A deploy can be rehearsed on a failing connection

`platformkit rehearse --slow` SHALL run the rehearsal with the functions' data and the build reaching the run's own stack over a connection where each read of the rows takes three seconds and a call to a function is never answered. The rehearsal SHALL pass only when the build finishes.

#### Scenario: a build that would wait for ever

- **WHEN** a step waits on a function's answer
- **THEN** the rehearsal shows it, and no host is needed to find it

Verified by: `build/rehearse.test.mts`; `platformkit rehearse --slow`

### Requirement: The end-to-end run happens in a container built from the project's files

The end-to-end run SHALL build an image from the project's files as git lists them, with each fetched site's and the site registry, and none that `.gitignore` names. The image SHALL install the packages from scratch and pin the runtime and browser. The run and every test in it SHALL happen inside a container of that image, and the stacks SHALL run on a Docker daemon of the run's own, in a separate container on the run's own network, never the machine's; nothing of the checkout SHALL be mounted into either but its settings files, read-only. The same image SHALL run locally and in CI.

#### Scenario: the code under test is the image's

- **WHEN** a run over two sites probes each from its tests
- **THEN** the probe and the functions each stack serves are the image's files in the run's own volume, nothing of the checkout is mounted but settings files, and the stacks run on the run's own Docker daemon

Verified by: `build/e2e-runner.test.mts`

#### Scenario: nothing an earlier build left

- **WHEN** a run starts from an image with no installed leftovers, no compiled content and no built drop-in scripts
- **THEN** the run compiles and builds them itself and reaches its tests

Verified by: `build/e2e-runner.test.mts`

#### Scenario: the container is removed with everything in it

- **WHEN** a run ends, passing or failing, without `--keep`
- **THEN** its container and every stack in it are gone, and its logs are in `node_modules/.cache/platformkit/e2e/`

Verified by: `build/e2e-runner.test.mts`

### Requirement: Two end-to-end runs of one checkout run side by side

A run SHALL take the first slot of its checkout that no live run holds, and its containers, network, volumes, image tag and image cache SHALL be that slot's. Slot 0's names SHALL be the checkout's own. A run SHALL never remove the containers of a run that is still going. A slot whose run has ended without giving it back SHALL be taken over, and what that run left in it SHALL be removed first. A run SHALL give its slot back however it ends.

#### Scenario: a second run while the first goes

- **WHEN** a run of the checkout is going and a second is started
- **THEN** the second takes the next slot, under names of its own, and both runs reach their tests

Verified by: `build/e2e-slots.test.mts`

#### Scenario: a run that crashed

- **WHEN** a slot's lock names a process that has gone
- **THEN** the next run takes that slot, and a slot a live run holds is never taken

Verified by: `build/e2e-slots.test.mts`

### Requirement: The end-to-end run passes

The end-to-end run over the demo and the club fixture SHALL pass. A failing test SHALL be fixed where its cause lies, in the product or in the test, and never skipped or loosened to pass. A check that needs a setting on an outside account SHALL say which setting.

#### Scenario: the run over both fixtures

- **WHEN** `e2e.mjs --only demo,club` runs with a Stripe test key whose account has Connect
- **THEN** every test passes

#### Scenario: an outside account lacks a setting

- **WHEN** the Stripe test account has no Connect
- **THEN** only the checks that create connected accounts fail, each naming Connect

### Requirement: End-to-end tests run in their own environment

`platformkit test --e2e` SHALL run every test that needs a database, the functions or a browser in a test environment of its own, and SHALL NOT start, stop, read or write a development stack, its ports or its data. The same command SHALL run locally and in CI.

#### Scenario: a dev stack is running

- **WHEN** `npm run dev` is running a site and `platformkit test --e2e` is run for the same site
- **THEN** the tests run against a separate stack on separate ports, and the dev stack's database, functions and data are exactly as they were before the run

Verified by: the runner's own test, which records a dev stack's row counts and ports before a run and compares them after

### Requirement: Every site has its own stack

The environment SHALL give every site under test its own stack — its own database, functions, mail catcher and ports — and SHALL run several sites side by side in one run. A site's tests SHALL be given only that site's stack.

#### Scenario: two sites in one run

- **WHEN** a run selects two sites with different modules
- **THEN** each site's tests run against its own stack, a record one site's tests make never appears in the other's database, and the run reports each site separately

Verified by: the runner's own test over the demo and a second fixture site

### Requirement: Every stack is built from the site's files on every run

Before any test runs, each site's stack SHALL be built from scratch: the site's declared schema, its data and its seed, then the seed steps a reset runs. Nothing left from an earlier run or an earlier stack SHALL survive into it.

#### Scenario: a schema change

- **WHEN** a schema file changes and `platformkit test --e2e` runs
- **THEN** the tests see the changed schema, with no migration or reset run by hand

Verified by: the runner's own test, which adds a column to a fixture's schema and finds it on the next run's stack

#### Scenario: a crashed run

- **WHEN** a run was interrupted and left its stacks up
- **THEN** the next run removes them and builds new ones rather than reusing their data

Verified by: the runner's own test

### Requirement: The run supplies everything the tests need

Each stack's functions SHALL be served with a test environment the run owns: a known value for every webhook secret, mail delivered to that stack's own catcher, and the provider services the site's configuration names started inside the environment. A live payment key or a production address in the site's environment SHALL refuse the run.

#### Scenario: a webhook test

- **WHEN** the webhook tests run for a site
- **THEN** every forged, altered, stale and replayed event check runs against a real secret, and none is skipped for want of one

Verified by: `webhook-doors.test.mts` under `platformkit test --e2e`, reporting no skipped check

#### Scenario: a live key

- **WHEN** a site's environment holds a live payment key
- **THEN** the run refuses before starting any stack, naming the key

Verified by: the runner's own test

### Requirement: Tests take their stack from the run

A test SHALL find its site's stack — its addresses, keys, database and mail catcher — only from what the run gives it, never from the folder it was started in or from a fixed port.

#### Scenario: a test started from another folder

- **WHEN** a stack-backed test runs under `platformkit test --e2e`
- **THEN** it uses the stack the run gave it, whatever stack the current folder's own configuration would have named

Verified by: a check in the runner's own test that no stack-backed test reads `supabase status` or a fixed port

### Requirement: A skipped check fails the end-to-end run

In the end-to-end run, a test that cannot run — no stack, no service, no secret — SHALL fail the run and name what was missing, rather than pass as skipped.

#### Scenario: a missing service

- **WHEN** a test needs a service the environment did not provide
- **THEN** the run fails and names the test and the service

Verified by: the runner's own test, with a service withheld

### Requirement: The environment is removed afterwards

When the run ends, by success, failure or interruption, every stack and service it started SHALL be stopped and its data removed, unless the run was asked to keep them.

#### Scenario: an interrupted run

- **WHEN** a run is interrupted
- **THEN** its stacks and services are stopped and their data removed

Verified by: the runner's own test

### Requirement: Nothing is untested by construction

The kit SHALL make an untested function or a silently skipped check a failure rather than a convention to remember: every Edge Function SHALL be named by at least one test; every function SHALL be called during an end-to-end run over every site with a backend; a test SHALL leave before its end only by the helper's skip (a failure in the end-to-end run) or its declared not-on-this-site; and every "Verified by" in a specification SHALL name a test that exists and is run.

#### Scenario: a new function with no test

- **WHEN** a function is added under the kit's or a site's functions and no test names it
- **THEN** `npm test` fails, naming the function

Verified by: `build/test-coverage.test.mts`

#### Scenario: a function no test calls

- **WHEN** an end-to-end run over every site with a backend finishes and a function any site served was never called by any site's tests
- **THEN** the run fails, naming the function; a run over some of the sites names it without failing, since the others' tests are the ones that call it

Verified by: the runner's coverage gate, read from the functions' own log

#### Scenario: a test that stops early with a pass

- **WHEN** a test exits successfully before its end other than through the helper's skip or not-on-this-site
- **THEN** `npm test` fails, naming the test and the line

Verified by: `build/test-coverage.test.mts`

#### Scenario: a claim with no test behind it

- **WHEN** a specification's scenario names a test that does not exist or is not run
- **THEN** `npm test` fails, naming the scenario

Verified by: `build/test-coverage.test.mts`
