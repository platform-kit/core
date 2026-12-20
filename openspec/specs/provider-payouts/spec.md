# provider-payouts Specification

## Purpose
How and when each person a site pays receives what they have earned.

## Requirements

### Requirement: Each person is paid by hand or automatically

An administrator SHALL be able to set, for each person the site pays, whether they are paid by hand or automatically, and for how long their earnings are held after the money comes in. A person with no setting SHALL be paid by hand, on the site's hold. Two people on one site SHALL be able to have different settings.

Paid by hand, nothing SHALL be sent until an administrator sends it. Paid automatically, what is payable SHALL be sent without anybody pressing Send, once it may be sent and their payout account is ready. A failed automatic send SHALL be kept with the processor's message and tried again. Nothing SHALL be sent to an account that is not ready. Nobody SHALL set their own.

#### Scenario: John by hand, Susie automatically

- **WHEN** John is paid by hand and Susie automatically after 30 days, and each has a session paid for 31 days ago
- **THEN** the schedule sends Susie hers and leaves John's payable until an administrator sends it

Verified by: `payout-arrangements-db.test.mts` (the schedule run directly, the payment provider mocked)

#### Scenario: an account not ready

- **WHEN** a person paid automatically has something payable and an account the processor has not finished with
- **THEN** nothing is sent, and it is sent on the first run after the account is ready

Verified by: `payout-arrangements-db.test.mts`

### Requirement: A person's own hold

A person's hold, when set, SHALL decide when their earnings become payable, in place of the site's. A changed hold SHALL apply to earnings recorded after the change; earnings already recorded SHALL keep the date they were given. A person SHALL see on their own payouts page how they are paid and how long earnings are held.

#### Scenario: a shorter hold

- **WHEN** Susie's hold is 7 days on a site whose hold is 30, and she runs a paid session
- **THEN** her line is payable 7 days after the money came in, and a colleague's on the same day 30

Verified by: `payout-arrangements-db.test.mts`

#### Scenario: the screens, seen

- **WHEN** the setting on a person in Sales → Payouts and the person's own payouts page are shown, paid by hand and automatically
- **THEN** they are inspected at 1280 and 390 wide, light and dark

Verified by: rendered screenshots
