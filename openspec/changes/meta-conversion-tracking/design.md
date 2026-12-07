# Design

## Context

- Paid ads (social-promotion) live in the social-publishing module. They create ads from Instagram posts with engagement or reach goals and read results from Meta's insights, which already return an `actions` list.
- The site keeps its own analytics record through one ingest door. That door sees each request's IP address and user agent but never stores them. Server-side, only one conversion is written today: `subscribed`, from the entitlement trigger. Purchases, applications, bookings and form submissions live in their own modules' tables.
- Public pages mount module code directly. `App.vue` imports a module's exported component and shows it behind `moduleOn()`, as it does `SupportWidget`. The core slots (`admin-screen`, `admin-rail`) are for the admin only.
- The analytics client already keeps the browser's choices in its own store (`dl.optout` beside the anonymous id), and the ingest door is the one channel from browser to server. It takes the signed-in user from the session.
- Public site identity, such as the name and the Twitter handle, lives in `content/site.md`, edited through the admin's content pipeline. Server secrets and settings for social live in Vault and in the module's own rows, reached through its functions.
- A managed site is hosted on Render, which sends no country header, so region detection cannot rely on one.
- Meta credentials for social are entered in the admin and kept in Vault, not in environment variables. Tracking follows the same pattern.

## Goals / Non-Goals

**Goals:** server-side conversions that survive ad blockers and respect consent; one consent answer any advertising code reads; conversion results on each promotion.

**Non-Goals:**
- Browser-side conversion events. The Pixel sends page views only. Server event ids are stable, so browser events could be added later without double counting.
- Meta's automatic advanced matching in the Pixel. Only the server sends hashed identifiers.
- Consent rules for the site's first-party analytics or its fingerprint. That is a separate question with its own legal reading.
- Other networks' pixels, and a general consent-management platform.

## Decisions

1. **Owning modules write conversions as events; social-publishing only forwards them.** Commerce writes `purchased`, applications writes `applied`, sessions writes `booked`, forms writes `form_lead`, auth/profiles writes `signed_up`, and `subscribed` stays as it is. Each comes from a trigger on the record, keyed by the record, except `form_lead`: only a form marked `#! lead = true` is a lead (a contact form, never a quiz, a workbook or an application), and only the form document knows that, so the `form` function writes it through `record_conversion` when it closes such a response. A trigger on every finished response was the first version and was wrong: course quizzes and workbooks finish as form responses too, and would have been reported to Meta as leads. Every write is keyed by the record, so a webhook replay cannot write a second one. *Alternative:* social-publishing reads every module's tables. Rejected: it couples one module to five, and the conversions would not exist as first-party goals.
2. **Conversions are sent from the server only.** A queue table holds one row per event to send, filled by a trigger on `events` for the selected types when tracking is configured and the person's consent answer is yes. A cron (every minute) calls a new `social-conversions` function, which sends up to 500 events per request to `POST /{pixel-id}/events`. Failures are retried three times with backoff, then marked failed with Meta's message. A separate function keeps the `social` function's upload size flat. The server reads the answer from the person's latest consent row. With no row, it reads the match data the door kept for them, which exists only if their browser said yes. With neither, nothing is queued. *Alternative:* fire from the browser on success pages. Rejected as the primary path: ad blockers and pages closed early lose events.
3. **The event id is `<type>:<record id>`.** It is stable across retries, and a future browser event can reuse it for Meta's deduplication.
4. **Match data is captured by the ingest door, with consent only.** When the browser reports consent yes, it sends the `_fbp` cookie and a `_fbc` value built from `fbclid` on arrival. The door stores those with the request's IP address and user agent in a match table keyed by the anonymous id (and the user once signed in). Rows are deleted once sent, or after seven days, which is the oldest event Meta accepts. *Alternative:* store hashed IPs. Rejected because Meta requires the raw value.
5. **Consent is core; the Pixel is the module's, mounted the way public module code already is.** The theme gets the banner, the footer link and the opt-out page. Social-publishing exports a `MetaPixel` component from its `index`, and `App.vue` mounts it behind `moduleOn('social-publishing')`, the way it mounts `SupportWidget`. The component asks the module's `social-conversions` door once a session whether tracking is set up; if so it tells the consent code that advertising is in use (which shows the banner and the footer link) and loads Meta's script only once the answer is yes. The same answer carries the host's country header, which the region rule reads before the time zone. *Alternative:* a new `site-script` core slot. Rejected: slots are the admin's mechanism today, and public pages already have a pattern. The answer is kept in the analytics client's store, beside `dl.optout`, and reaches the server through the ingest door, which writes the consent row for a signed-in person. That row records user, choice, region, how it was given (banner, link or GPC) and when. It is its own record, not columns on the profile.
6. **Region comes from the country header, else the browser's time zone.** The opt-in time zones are Europe/* (except Europe/Istanbul, Europe/Moscow, Europe/Minsk and similar), Atlantic/Reykjavik, Atlantic/Canary, Atlantic/Madeira and Atlantic/Azores. A visitor whose region cannot be told counts as opt-in. Config `tracking.consent: by-region | opt-in` defaults to `by-region`. GPC always means no.
7. **The Pixel ID, the selected events and the test code are one settings row; the token is in Vault.** All are saved from the Tracking tab through the `social-conversions` function, and the token is write-only. Public pages read the Pixel ID from the same function's `config` answer, once a session. *Alternative (planned first, changed during implementation):* the Pixel ID in `content/site.md` beside the Twitter handle. Rejected: the server needs the Pixel ID for every send, the Pixel may only load after consent (so prerendered pages gain nothing from carrying it), and writing `site.md` from a module's tab would need the content pipeline's save path for one field. Status counts come from the queue.
8. **Promotion results map Meta's actions.** `offsite_conversion.fb_pixel_lead` or `lead` count as leads, `submit_application` as applications, and `purchase` (with `action_values` for value) as purchases. The website-conversion goal would be an optional entry in the promotion capability. Task 0.1 did not confirm that an ad made from an existing post can optimise for a Pixel event, so no network declares it and promotions keep the engagement and reach goals.
9. **One mock for all Meta calls.** `SOCIAL_PROMOTION_MOCK` is renamed `META_MOCK` and covers the Marketing API and the Conversions API. Dev, end-to-end runs and the deploy refusal move with it.

**Language and controls.** The banner sits at the bottom, with Accept and Decline the same size and weight and no pre-ticked choice. It is not a modal and does not block reading. It fades in once and respects reduced motion. Copy is in the proposal. All words live in strings; a site overrides only what it changes.

**Data ownership.** Consent rows belong to the person and are deleted with their account. The queue and match tables are state, granted only to `service_role`.

## Risks / Trade-offs

- [The site's privacy policy must disclose Meta] → the docs say so plainly; each site's own policy text is the site's to write.
- [Time-zone region detection misclassifies some visitors] → unknown counts as opt-in, and a site can choose opt-in for everyone.
- [Keeping IP and user agent conflicts with the analytics rule] → kept in a separate table, only with consent, deleted within seven days; the analytics spec states the exception.
- [Meta rejects a field] → Meta's message is kept on the failed row and shown on the Tracking tab; the test event code lets an owner check in Events Manager before going live.

## Migration Plan

Additive. Tracking stays off until a Pixel ID and token are set, so existing sites see no banner and send nothing. Renaming the mock variable affects only local and test environments.

## Open Questions

- Whether Meta's Event Match Quality score can be read through the API, so the Tracking tab could show it. If not, the tab shows counts only. This changes no spec.
