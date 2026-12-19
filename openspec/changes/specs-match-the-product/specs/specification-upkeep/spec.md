# specification-upkeep Specification

## Purpose

The main specifications can be trusted as a description of the product, and a change's task list as a description of what is left.

## ADDED Requirements

### Requirement: A finished change is filed

A change whose tasks are all done SHALL be filed into the main specifications. The kit's own test suite SHALL name each change that is finished and not filed.

#### Scenario: a finished change is left unfiled

- **WHEN** every task of a change is ticked and the change is not filed
- **THEN** the suite fails and names the change

Verified by: `spec-upkeep.test.mts`

#### Scenario: a change still in progress

- **WHEN** a change has a task left
- **THEN** the suite says nothing about it

Verified by: `spec-upkeep.test.mts`

### Requirement: A task list says what is left

A task SHALL be ticked only with the evidence that it is done. A task that moved to another change SHALL be closed with the name of that change. A task the design no longer calls for SHALL be closed with the reason.

#### Scenario: work that moved

- **WHEN** a task's work is carried by another change
- **THEN** the task names that change and is not counted as left

Verified by: reading each change as it is settled

### Requirement: A specification describes what the product does

When a change is settled or filed, its requirements SHALL match the product's behavior. Where they differ, the product SHALL be corrected or the requirement changed, and the change SHALL say which.

#### Scenario: a requirement the product does not meet

- **WHEN** a settled change requires something the product does not do
- **THEN** the fault is fixed, or recorded as a task left, before the change is filed

Verified by: reading each change as it is settled
