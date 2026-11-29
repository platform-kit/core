# Proposal

## Why

An audience says only who is in. There is no way to say who is out, so the people who run a site — who take its quiz, buy to test, apply to see the flow — receive its sales sequences like any customer. A rule per exclusion would multiply the grammar; what is needed is the same rules, read the other way.

## What Changes

- An audience may carry `exclude`, a set of the same rules. A person who matches every rule in it is left out, whatever else they match. `exclude: { role: [admin, editor] }` leaves out the site's staff; any other rule works the same way.
- It applies wherever an audience does: funnels, blasts and chat prompts. An `exclude` inside an `exclude` is refused.
- The audience editor has an Except section built from the same controls, and the rules read back with what is excepted.

## Capabilities

### Modified Capabilities

- `funnels`: an audience can leave people out by the same rules.

## Impact

`_shared/emails/rules.ts`, the audience predicate in `60-emails.sql`, the funnel compiler's checks, the audience editor, and the funnels docs.
