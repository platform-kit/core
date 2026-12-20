# two-factor-auth Specification

## Purpose
Two-step sign-in: a code from an authenticator app as well as a password. The site's policy says who may turn it on, and who must use it where.

## Requirements

### Requirement: The site's policy says who may and who must

With the two-factor module on, a site SHALL hold one policy, edited in the admin and kept with the site's content: as a file, or as rows in cloud mode. The policy SHALL say two things:

- **Who may turn it on**: everyone, nobody, or a list of audience rules.
- **What is required**: a list of requirements. Each one names who it covers, as audience rules, and where it applies. "Where" is one or more site addresses, a server function, or nothing, which means everywhere the person is signed in.

Audience rules SHALL be written in the grammar the site's other audiences use: signed in, role, tier, paid, bought (with a time window), booked, enrolled and entitlement. An address or a function name SHALL match exactly or by a trailing `*` pattern (`/admin/*` matches `/admin` and everything under it).

A rule naming a tier, an offer or a booking type the site does not have SHALL be refused when the site is built, never left to match nobody. With the module on and no policy, it SHALL be offered to everyone and required of nobody. With the module off, nothing SHALL ask for a second step.

#### Scenario: three sites

- **WHEN** one site has the module off, one requires it of administrators at `/admin/*`, and one offers it to everyone and requires it of nobody
- **THEN** the first never asks for a code; the second asks an administrator for one in the admin and nowhere else; the third shows the setting on every account page and asks nobody who has not turned it on

Verified by: `two-factor-policy.test.mts` (the policy read, the rules compiled, the patterns matched) and `two-factor-db.test.mts`

#### Scenario: a rule that cannot match

- **WHEN** a requirement names a tier no membership declares
- **THEN** the build stops and names the rule

Verified by: `two-factor-policy.test.mts`

### Requirement: A person turns it on, keeps a backup and removes it

Where the policy offers two-step sign-in to a person, or requires it of them, their account page SHALL have a two-step sign-in section. In it they SHALL be able to:

- turn it on by scanning a code or entering a key, then confirming with a code from the app;
- add a second app as a backup;
- remove it, unless a requirement covers them, in which case the section SHALL say it is required.

A person the policy neither offers it to nor requires it of SHALL see no section.

#### Scenario: turning it on

- **WHEN** a person turns it on and confirms a correct code
- **THEN** their next sign-in asks for a code, and a wrong code is refused

Verified by: `two-factor-db.test.mts` (against the platform's multi-factor sign-in, codes computed in the test)

#### Scenario: the section, seen

- **WHEN** the section is shown off, during setup, on, and required
- **THEN** it is inspected at 1280 and 390 wide, light and dark

Verified by: rendered screenshots of the four states

### Requirement: What is required cannot be walked round

A person a requirement covers, whose session has not passed the second step, SHALL be refused in three places:

- **Pages**: on a page the requirement names, the browser SHALL show the code screen, or setup first when they have no app yet, before the page.
- **Server functions**: every server function the requirement names SHALL refuse the request with a clear "two-step sign-in required" answer, whatever the browser shows.
- **Staff data**: where a requirement covers any address of the admin, the database's staff checks SHALL treat that person as not staff until the second step is passed, so the admin's data cannot be read directly with a password alone.

Passing the second step SHALL last for that session.

#### Scenario: an administrator with a password alone

- **WHEN** a site requires it of administrators at `/admin/*`, and an administrator signed in with a password alone opens the admin, calls an admin server function, and reads a staff-only table directly
- **THEN** the admin shows the code screen, the function refuses, and the table read returns nothing; after a correct code, all three work

Verified by: `two-factor-db.test.mts` (the function and the table read) and `two-factor.test.mts` (the code screen, headless)

#### Scenario: outside what is required

- **WHEN** the same administrator, with a password alone, opens a public page or their own account
- **THEN** nothing asks for a code

Verified by: `two-factor.test.mts`

#### Scenario: the code screen, seen

- **WHEN** the code screen and required setup are shown
- **THEN** they are inspected at 1280 and 390 wide, light and dark

Verified by: rendered screenshots

### Requirement: A caller who could not be checked is neither signed in nor signed out

Every server function that asks who is calling SHALL tell three outcomes apart: signed in, not signed in, and not known because the sign-in service or the database gave no answer. The question SHALL be asked once more before it counts as not known. A request whose caller is not known SHALL be answered `503` with code `sign_in_unchecked` and `Retry-After`. It SHALL NOT be served as a guest's, and the second step SHALL NOT be taken as not needed. A reading that failed SHALL NOT be remembered.

#### Scenario: the sign-in service is down

- **WHEN** a signed-in person calls a server function while the sign-in service does not answer
- **THEN** the function answers `503 sign_in_unchecked`, and the same request succeeds once the service is back

Verified by: `caller-check.test.mts` and `serve-reports.test.mts`

#### Scenario: a token the service refuses

- **WHEN** a request carries a token the sign-in service refuses
- **THEN** it is treated as nobody signed in, without asking again

Verified by: `caller-check.test.mts`

#### Scenario: the two-step policy cannot be read

- **WHEN** the policy, or what the person owes, cannot be read
- **THEN** the request is answered `503`, and the next request reads it again

Verified by: `caller-check.test.mts`

### Requirement: A client's kept session outlives an outage

A session the server keeps for an outside client SHALL be ended only when the sign-in service refuses it. When the sign-in service or the database gives no answer, the session SHALL be kept and the request answered `503` with `Retry-After`, in the client protocol's own error shape. A sign-in that got no answer SHALL NOT be reported as a wrong password, and SHALL NOT count towards the sign-in cap.

#### Scenario: a Matrix client asks during an outage

- **WHEN** a signed-in Matrix client makes a request while the sign-in service does not answer
- **THEN** it is answered `503` with `errcode` `M_UNKNOWN`, and the same token works once the service is back

Verified by: `caller-check.test.mts`, `matrix-api.test.mts`, and a run on the test stack with the sign-in service stopped

#### Scenario: a Matrix sign-in during an outage

- **WHEN** a person signs in from a Matrix client while the sign-in service does not answer
- **THEN** they are told to try again, not that the password is wrong, and no attempt is counted

Verified by: a run on the test stack with the sign-in service stopped

### Requirement: A lost phone is recoverable by a person, not a password

An administrator SHALL be able to reset a person's two-step sign-in from the person's page in People, after confirming. The reset SHALL remove every app they set up and be recorded with who did it and when. Nobody SHALL be able to reset their own from there. A person who is required to use it SHALL set it up again at their next required page.

#### Scenario: a reset

- **WHEN** an administrator resets a coach's two-step sign-in
- **THEN** the coach's apps are gone, the reset is recorded, and the coach is asked to set it up again on their next required page

Verified by: `two-factor-db.test.mts`
