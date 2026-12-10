## MODIFIED Requirements

### Requirement: The reader's state is a CRDT, synced to the account

The device's state SHALL be a JSON copy in `localStorage` (the `dl.*` keys: places, marks, settings, shown prompts), each key with the time it last changed, a deletion keeping its time, that stays the offline buffer; for a signed-in reader the cloud copy (`user_docs`) is merged key by key, the later change winning — pulled and merged on sign-in so a guest's work survives their first login, pushed after every change, pulled on focus; a cloud copy in another format is set aside and replaced at the next push; no page loads a WebAssembly store; answers are rows in `answers`, their record of truth; the support token and the analytics anon id live outside the store on purpose; sign-out stops the sync and clears the device.

#### Scenario: a guest's answers on first sign-in

- **WHEN** a guest who answered a round signs in on the same device
- **THEN** the answers are on the account and the sheet reads them

Verified by: NOT VERIFIED — a round may require signing in first, in which case a guest has no answers to carry in; whether the guest path is meant to exist is decided before a check is written.

#### Scenario: two devices merged

- **WHEN** one device changed a key after the account's copy last had it, and the account's copy holds a key the device never had
- **THEN** after the merge the device keeps its later value, gains the other key, and is told which keys changed

Verified by: `build/local-store.test.mts`

#### Scenario: a deletion is not undone

- **WHEN** a device deletes a key after the account's copy last set it
- **THEN** merging the account's copy leaves the key deleted

Verified by: `build/local-store.test.mts`

#### Scenario: a guest's state survives sign-in

- **WHEN** a guest set keys on this device and then signs in to an account whose copy is older
- **THEN** the guest's values are kept, and the copy pushed to the account holds them

Verified by: `build/local-store.test.mts`

#### Scenario: an old Loro copy

- **WHEN** the account's `user_docs` row holds a Loro snapshot
- **THEN** the merge changes nothing on the device and the next push replaces the row

Verified by: `build/local-store.test.mts`

#### Scenario: no WebAssembly store

- **WHEN** the kit's code and its packages are checked
- **THEN** nothing imports `loro-crdt` and the package is not a dependency

Verified by: `build/local-store.test.mts`
