# Proposal

## Why

A funnel's audience can say "had a coaching session" but not which kind. A follow-up after a free intro call cannot be told apart from one after a paid session or a members' group call, so a sequence written for the end of an intro call reaches the wrong people.

The rule also drops a call as soon as it is over. It counts only bookings still marked accepted, and a finished call is marked ended (by Cal.com's meeting-ended event and by the site's own call room), so "two hours after the call" never matches anyone whose call was recorded as finished.

## What Changes

- A new audience rule, `session-type`, names one or more session types by their file name in `content/sessions/`. It narrows `since-session` to those types, the way `abandoned-offer` narrows `abandoned-checkout`. With `since-session: none`, it means "never had a session of these types".
- A session counts once it is over, accepted or ended, and not marked a no-show. Time since a session is measured from its end.
- Bookings mirrored from Cal.com record their session type, as bookings the site schedules already do.
- The admin's audience editor offers the session types as choices, and the docs describe the rule.

## Capabilities

### Modified Capabilities

- `funnels`: audience rules gain `session-type`; "since session" counts finished sessions.

## Impact

`_shared/emails/rules.ts`, the funnels schema and its sessions glue, the Cal.com webhook, the audience editor, the funnels docs and the frontmatter reference.
