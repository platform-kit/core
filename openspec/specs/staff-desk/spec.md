# staff-desk Specification

## Purpose
What the staff desk lists: every open conversation, answered or waiting, until somebody resolves it.

## Requirements

### Requirement: An answered conversation stays open on the desk

The desk's first tab SHALL be Open and SHALL list every conversation of its queue that is not finished with, those waiting on a reply first by how long they have waited. Its count SHALL be the number waiting. A support conversation SHALL stay under Open once the staff have answered it, until it is resolved.

#### Scenario: the staff answer a conversation

- **WHEN** a member of staff replies to a support conversation that was waiting
- **THEN** it stays under Open, below the conversations still waiting, and the Open count drops by one

Test: `build/desk.test.mts`

Verified by: `packages/kit/build/desk.test.mts`

#### Scenario: the contact writes again

- **WHEN** the contact of an answered, open conversation writes again
- **THEN** it is among the waiting again, by how long it has waited

Test: `build/desk.test.mts`

Verified by: `packages/kit/build/desk.test.mts`

#### Scenario: resolved

- **WHEN** a support conversation is resolved
- **THEN** it is under Done and not under Open

Test: `build/desk.test.mts`

Verified by: `packages/kit/build/desk.test.mts`
