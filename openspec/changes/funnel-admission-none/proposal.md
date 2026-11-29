# Proposal

## Why

A funnel can reach people whose application is open, waiting or declined, but not people who have never applied. A sequence for everyone who took a site's diagnostic and has not yet applied would also reach applicants, so it overlaps the sequences that follow an application.

## What Changes

- The `admission` audience rule accepts `none`: the person has no application for any offer that gates its checkout, or for the offers `abandoned-offer` names.
- `none` may be listed beside the other states, any of which matches.
- The admin's audience editor offers it, and the rule reads back as "never applied".

## Capabilities

### Modified Capabilities

- `funnels`: the `admission` rule gains `none`.

## Impact

The funnels schema's audience predicate, `_shared/emails/rules.ts`, the audience editor and the funnels docs.
