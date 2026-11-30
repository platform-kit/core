# Tasks

## 0. Confirm with Meta

- [x] 0.1 Confirm against Meta's Conversions API and Marketing API reference: the event fields (event_id, action_source website, user_data em/external_id/fbp/fbc/client_ip_address/client_user_agent, custom_data value/currency), the batch limit, the test_event_code field, and the insights action names for leads, applications and purchases. Confirm whether an ad made from an existing Instagram post can take a website call to action with a promoted Pixel event. Verified by recording the findings and the source pages in this task; the website goal is declared only if the last point is confirmed.

  Findings (2026-11-29), from developers.facebook.com: Conversions API "Using the API" and "Customer information parameters"; Instagram Ads API "Use posts as ads".
  - Endpoint: `POST /{pixel-id}/events` with the access token; up to 1,000 events in `data` (500 a request here); `event_time` at most 7 days old, or the whole request is refused.
  - Each event: `event_name`, `event_time`, `event_id` (deduplication with a browser event), `action_source`, `event_source_url`, `user_data`, `custom_data`. A website event needs `client_user_agent`; a conversion with no browser behind it is sent as `system_generated`.
  - `user_data`: `em` must be SHA-256 of the trimmed, lower-cased email; `external_id` hashing is recommended (done); `fbp`, `fbc`, `client_ip_address` and `client_user_agent` must not be hashed.
  - `test_event_code` sits at the top level beside `data`, for testing only.
  - Insights action names: `lead` / `offsite_conversion.fb_pixel_lead`, `submit_application` / `offsite_conversion.fb_pixel_submit_application`, `purchase` / `offsite_conversion.fb_pixel_purchase`, with `action_values` for purchase value.
  - Not confirmed: Meta's "Use posts as ads" guide documents an existing post with a `call_to_action` link, but not optimising such an ad for a Pixel event. So the website goal is not declared.

## 1. Consent (core)

- [x] 1.1 Region detection (country header, else time zone; unknown counts as opt-in; `tracking.consent` config) and the one consent answer, including GPC. Verified by a Node test of fixed time zones, headers and GPC.
- [x] 1.2 The answer kept in the analytics client's store beside `dl.optout`, sent through the ingest door, which writes the consent table row (its own record, deleted with the account, grants declared) for a signed-in person. Verified by `declarations.test.mts` and `meta-conversions-db.test.mts`.
- [x] 1.3 The banner, the footer link and the opt-out page, with words in the theme strings, shown only while a module using advertising tags is on and configured. Verified by rendered screenshots at 1280 and 390, light and dark, of the banner, the opt-out page and the GPC state.
- [x] 1.4 A consent check `App.vue` uses to mount advertising components, beside `moduleOn()`. Verified by `tracking-consent.test.mts` (headless, Meta hosts recorded: an opt-in visitor before and after Accept and Decline, an opt-out visitor before and after opting out, GPC).

## 2. Conversions recorded (analytics and owning modules)

- [x] 2.1 Each module writes its conversion event once per record: commerce `purchased` (with value and currency), applications `applied`, sessions `booked`, forms `form_lead` (only a form marked `#! lead = true`, written by the `form` function), profiles `signed_up`; `subscribed` unchanged. Each only while its module is on. Verified by `conversion-events-db.test.mts`, including a replayed webhook and a module off.
- [x] 2.2 The new types as dashboard goals beside sign-ups, purchases and memberships. Verified by the analytics dashboard test and a rendered Overview.
- [x] 2.3 The ingest door keeps match data (`_fbp`, `_fbc` from `fbclid`, IP address, user agent) only when the browser reports yes, in its own table, and deletes it on send or after seven days. Verified by `meta-conversions-db.test.mts` (declined visitor keeps nothing, eight-day-old rows gone) and `analytics.test.mts` (the events record still has no IP address).

## 3. Meta (social-publishing)

- [x] 3.1 Tracking settings: the Pixel ID, the selected events and the test event code in a settings row (design decision 7), and the access token in Vault, write-only. Verified by `declarations.test.mts` and `meta-conversions-db.test.mts`.
- [x] 3.2 The queue, filled from the selected conversion events when configured and consented, and the `social-conversions` function with its every-minute schedule: batches, SHA-256 hashing of email and account id, the stable event id, three retries, then failed with Meta's message. Verified by `meta-conversions.test.mts` (payload under Node: hashing, no plain email, ids, values) and `meta-conversions-db.test.mts` (served flow with the mock: one send per record across a retry, nothing when unconfigured, nothing after an opt-out).
- [x] 3.3 `MetaPixel` exported from the social-publishing `index` and mounted in `App.vue` behind `moduleOn` and consent, like `SupportWidget`: page view only. Verified by `tracking-consent.test.mts`.
- [x] 3.4 The Tracking tab in Paid ads with sent and failed counts and the last error. Verified by rendered screenshots at 1280 and 390, light and dark, empty and with sends and a failure.
- [x] 3.5 Promotion results with leads, applications, purchases and purchase value from Meta's actions, and the website goal if 0.1 confirmed it. Verified by `social-promotion-db.test.mts` with the mock returning those actions, and a rendered Promotions tab.
- [x] 3.6 Rename `SOCIAL_PROMOTION_MOCK` to `META_MOCK` across dev, end-to-end runs, the deploy refusal, `.env.example` and the docs. Verified by `social-promotion.test.mts`, `deploy-checks` refusing `META_MOCK`, and a repo search finding no old name.

## 4. Docs

- [x] 4.1 Update `running-a-site/marketing/social-promotions.md` (Tracking tab, Events Manager test code, the privacy policy disclosure the site must write), add a consent page under `running-a-site/settings/`, update the analytics docs for the conversion goals, and update `reference/environment-variables.md` for `META_MOCK`. Verified by `docs-check.mjs`.

## 5. Verify

- [x] 5.1 Run every scenario in this change's specs and report each as passed, failed or not verified, with the reason. Also run the cross-cutting checks that apply: `declarations.test.mts`, function upload sizes, `db-types --check`, type checks, and the existing analytics and social stack tests. A real send to Meta's test events with an owner's Pixel is not verified here unless the owner supplies one.
