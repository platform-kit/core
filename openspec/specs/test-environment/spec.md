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
