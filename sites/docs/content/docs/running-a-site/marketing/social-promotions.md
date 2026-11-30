---
title: Social promotions
description: Turn a published Instagram post into a paid ad from the admin, with the most it can spend confirmed first, spending limits and optional approval.
order: 50.2
sources:
  [
    packages/kit/modules/social-publishing/ui/admin/SocialPromotions.vue,
    packages/kit/modules/social-publishing/functions/social-promote,
    packages/kit/supabase/functions/_shared/social/meta-promotion.mts,
    packages/kit/supabase/functions/_shared/social/facebook-login.mts,
    packages/kit/supabase/functions/_shared/social/promotion-rules.mts,
    packages/kit/supabase/functions/_shared/social/adapter.mts,
    packages/kit/supabase/functions/_shared/social/direct-sdk.mts,
    packages/kit/modules/social-publishing/schema/99-social.sql,
    packages/kit/modules/social-publishing/module.ts,
    packages/kit/modules/social-publishing/strings/social.md,
    packages/kit/modules/social-publishing/tests/social-promotion.test.mts,
    packages/kit/modules/social-publishing/tests/social-promotion-db.test.mts,
    packages/kit/build/deploy-checks.mts,
    packages/kit/build/e2e.mts,
    packages/kit/build/dev.mts,
  ]
reviewed: 2026-11-29
---

When a post does well, staff can put money behind it from **Social → Insights → Paid ads**. The post runs as an ad on the network, paid from the network's own ad account. The site never handles card details: the network charges the ad account's payment method.

Instagram is the first network that can promote. A network can promote only if its adapter declares a `promotion` capability. The server refuses a promotion on any other network before it calls anything.

## Connect Instagram with Facebook login

Promotion needs the **Instagram (Facebook login)** provider, which is separate from the Instagram Login provider used for publishing alone. One Facebook consent screen grants everything needed to publish to the account and to promote its posts.

1. In Meta for Developers, create a Business app and add **Facebook Login for Business**.
2. In **Social → Manage → Settings → Provider setup**, choose **Instagram (Facebook login)**. Copy the redirect URL shown there into the app's **Valid OAuth Redirect URIs**, then save the app ID and app secret.
3. Under **Social → Manage → Accounts**, choose **Connect Instagram (Facebook login)** and log in with Facebook.

The Instagram account must be a professional account linked to a Facebook Page. The Page must belong to a Meta business portfolio with an ad account that has a payment method. The login asks for `instagram_basic`, `instagram_content_publish`, `instagram_manage_comments`, `instagram_manage_insights`, `pages_show_list`, `pages_read_engagement`, `business_management`, `ads_management` and `ads_read`. The token kept is Meta's long-lived token, extended on refresh.

Before an account's posts can be promoted, an account manager chooses which ad account pays for them, from the prompt at the top of **Paid ads**. The server refuses an ad account that cannot advertise as that Instagram account.

## Promote a post

The **Posts** tab lists published posts on accounts that can promote, with the most engaging first. **Promote** opens a form:

- **Goal**: more engagement or more reach.
- **Audience**: countries and an age range (18 to 65+).
- **Budget and schedule**: a daily or total budget, with start and end dates.

The summary beside the form shows the most the promotion can spend. A daily budget counts for every day it runs; a total budget counts once. **Review** asks the server to check the site's limits and whether the network will promote the post. The person then ticks that they understand the amount and starts the promotion. Confirming sends back the exact figure shown, and the server refuses any other figure. Nothing reaches the network before this step. The network creates the campaign, ad set, creative and ad paused, then sets them running.

## Limits and approval

On the **Limits** tab, an account manager can set:

- the most one promotion may spend;
- the most all promotions together may spend in a day, where a total budget counts as an even share of each day it runs;
- whether every promotion needs an account manager's approval before it starts.

A promotion that would pass a limit is refused, and the refusal names the limit. Limits are checked when a promotion is drafted, confirmed and approved. An account that requires approval for its posts also requires approval for its promotions.

## Who may promote

Account managers may promote on every account. A publisher may promote only on accounts where they were given **Promote posts with paid ads** under publisher access. Only an account manager chooses the ad account, sets the limits, and approves or rejects a promotion.

## Results

The **Promotions** tab lists every promotion with its status, what it has spent against the most it can spend, and its impressions, reach and clicks. A running promotion can be paused and resumed there. Every half hour the schedule (`social-promotions`, `run_social_promotions()`) collects the results of running and paused promotions, and marks a promotion finished once its end has passed. Every call to the network is kept as an attempt.

## Testing

`SOCIAL_PROMOTION_MOCK=1` answers every Meta call with made-up ids and figures, so no ad is made or paid for. The end-to-end run and `npm run dev` set it unless `.env` sets it. The deploy refuses it in production. `social-promotion.test.mts` covers the contract, the money rules, what is sent to Meta and the Facebook login, under Node. `social-promotion-db.test.mts` covers the served flow against the test stack.
