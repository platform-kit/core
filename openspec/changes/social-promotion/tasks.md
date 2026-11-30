# Tasks

- [x] 0.1 Confirm against Meta's current reference: the ad creative fields for an existing Instagram post, the campaign objective and ad set fields, and the access level an owner's own ad account needs.
  - Confirmed from Meta's reference: the creative from an existing post (`object_id`, `instagram_user_id`, `source_instagram_media_id`), `special_ad_categories` required, `bid_strategy` LOWEST_COST_WITHOUT_CAP, Instagram placement names, and the ad account fields. Sent explicitly because Meta's examples send it: `is_adset_budget_sharing_enabled: false`.
  - Not confirmable from the reference alone: whether POST_ENGAGEMENT needs a `destination_type` (ON_POST is in limited beta) and whether Instagram-only `publisher_platforms` is accepted for every account. The first live promotion will show either; Meta's error is shown to the person word for word.
- [x] 1.1 The promotion capability in the adapter contract and the capability matrix; refusal where undeclared.
- [x] 1.2 Tables: promotions, attempts, snapshots, each with its grants; the metrics run collects snapshots.
- [x] 1.3 The Meta Marketing API adapter: campaign, ad set, ad from the post; pause, resume, results.
- [x] 1.4 The business login for Instagram with the ads permissions; choosing the ad account.
- [x] 1.5 The permission, the confirmation, the caps (site configuration), optional approval.
- [x] 1.6 The admin: Promote on the post list, the promotion form, its page with spend and results; rendered at 1280 and 390, light and dark.
- [ ] 1.7 Docs; tests for each scenario; a real test-mode promotion where Meta allows one.
  - Done: the docs page, `social-promotion.test.mts` (Node) and `social-promotion-db.test.mts` (served flow, Meta mocked).
  - Open: a real promotion. Meta's Marketing API has no sandbox that delivers an ad from an Instagram post, so this needs a real ad account with a payment method and a small, paused-then-started promotion by the site owner.
