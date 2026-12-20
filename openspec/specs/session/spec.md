# session Specification

## Purpose
Who is signed in, as every part of a site reads it: how it is known at once, kept fresh, and cleared.

## Requirements

### Requirement: One session API

The kit SHALL offer one way to ask who is here, `useSession()`, answering the user, their roles, entitlements, face and whether their address is proven, a `status` of `loading`, `authenticated` or `guest`, whether the answer is stale, and a way to refresh it. The kit's own auth exports SHALL be views of it.

#### Scenario: a component asks who is here

- **WHEN** a component calls `useSession()` for a signed-in admin whose identity is known
- **THEN** it gets `status: 'authenticated'`, the user, `roles` including `admin`, and `isAdmin` from the kit's auth exports agrees

Test: `build/session.test.mts`

### Requirement: A saved identity is used at once and refreshed behind the page

The identity SHALL be kept in the browser's local storage, per person, with the time it was answered. On load, a saved identity for the person whose session the browser holds, younger than the configured maximum age, SHALL settle the session without waiting on the network, the person's id read from the stored session; a saved identity older than the configured stale time SHALL be refetched behind the page and a changed answer SHALL replace it. A missing identity, one past its maximum age, one saved for another person, or one saved by a release that saves a different shape SHALL be fetched before the session settles.

#### Scenario: a returning member

- **WHEN** a member with a fresh saved identity opens a page
- **THEN** the session settles with no network read, and the page the build wrote is shown once the app has drawn it

Test: `build/session.test.mts`

#### Scenario: a stale identity

- **WHEN** the saved identity is older than the stale time and younger than the maximum age, and the member's role has changed on the server
- **THEN** the session settles at once from the saved identity, the identity is refetched, and the new role replaces it

Test: `build/session.test.mts`

#### Scenario: nothing usable saved

- **WHEN** nothing is saved, the saved identity is past its maximum age, or it belongs to another person
- **THEN** the session settles only once the identity has been fetched

Test: `build/session.test.mts`

### Requirement: The session's limits are configured by the site

`platformkit.config.js` SHALL set the session's maximum age and stale time under `auth.session` (`maxAge`, `staleTime`, as milliseconds or a duration such as `'24h'`), by default 24 hours and 5 minutes. A value that is not a duration SHALL be refused when the config is loaded.

#### Scenario: a site shortens the maximum age

- **WHEN** a site sets `auth: { session: { maxAge: '1h' } }` and a member's saved identity is two hours old
- **THEN** it is fetched before the session settles

Test: `build/session.test.mts`

### Requirement: Signing out, another person and every tab

Signing out SHALL remove the saved identity. A session for another person SHALL never be answered from the first person's saved identity. A changed identity SHALL reach every open tab of the site.

#### Scenario: sign-out

- **WHEN** a member signs out
- **THEN** nothing of their identity remains saved

Test: `build/session.test.mts`

#### Scenario: another tab

- **WHEN** a member's identity is refetched in one tab and has changed
- **THEN** every other open tab shows the new identity without a reload

Test: `build/session.test.mts`

### Requirement: Modules add their own per-person fields

A module SHALL be able to add a per-person answer to the session with `defineSessionField(name, fetch)`, saved, refreshed, cleared and shared between tabs under the same rules as the kit's own fields.

#### Scenario: a module's field

- **WHEN** a module defines a field and a member opens a page with that field saved and fresh
- **THEN** `useSession().fields[name]` answers it with no network read

Test: `build/session.test.mts`

### Requirement: The server render stays the guest's

The server render SHALL answer `status: 'guest'` and carry nothing about a person. The browser SHALL take a written page over as the guest's, and the signed-in person's identity SHALL follow as an ordinary change after the take-over.

#### Scenario: a written page taken over by a member

- **WHEN** a member with a fresh saved identity opens a page the build wrote
- **THEN** the page is taken over with no hydration mismatch, and their identity is drawn after

Test: `build/hydration.test.mts`
