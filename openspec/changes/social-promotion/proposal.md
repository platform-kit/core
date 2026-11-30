# Proposal

## Why

A site can publish to eight networks and see how each post does, but it cannot put money behind the posts that work. Promoting a post today means leaving the admin for each network's ads manager, losing the link between the post, what was spent on it and what it brought in. A business that publishes from the admin should be able to promote a post that did well from the same place, with the spending held to limits it sets.

## What Changes

- **Promotion is an optional adapter capability**, beside publishing: what can be promoted, check a promotion, create it from a published post, pause and resume it, read its results. A network declares it in its capability manifest; the capability matrix refuses it everywhere else. Instagram implements it first, through Meta's Marketing API (a campaign, an ad set with the budget, dates and audience, and an ad made from the existing post). Other networks add their own adapter later with nothing else changing.
- **A promotion is its own record**: the post it promotes, the ad account, the budget (daily or total, in the ad account's currency), the start and end, the audience, the status (draft, awaiting approval, active, paused, finished, rejected, failed), who made it and who approved it, every attempt, and the network's own ids. Its results — spend, impressions, reach, clicks, and the network's actions — are kept as snapshots by the metrics run that already collects the posts'.
- **An ad account connection**: Meta's business login (Facebook Login for Business) with `ads_management` and `ads_read`, the ad account chosen once, its tokens in Vault like every provider's. The Instagram connection moves to the same login, which Meta recommends for new integrations, so publishing and promoting share one account.
- **Money is held to limits.** Promoting is its own permission, apart from publishing. Nothing is spent until a person confirms the most it can spend; a site sets a cap per promotion and per day across all of them, and the build refuses a promotion over either; an account may require an approver. Spend is billed by Meta to the ad account's own payment method — the site never handles card details.
- **From the post that did well**: the post analytics rank posts by engagement and offer Promote on any post a network can promote; a promotion's page shows what it cost and what it brought, beside the post's own numbers. Nothing is ever promoted without a person.

## Capabilities

### Modified Capabilities

- `social-publishing`: paid promotion of published posts, Instagram first.

## Impact

The social adapter contract and capability matrix, a Meta Marketing API adapter, the Instagram connection's login, new tables for promotions, their attempts and their snapshots (each declaring its grants), the metrics run, the social admin (the post list's Promote, the promotion form and page, the confirmation), site configuration for the caps, the social docs, and tests for the capability refusal, the caps, the confirmation, the record and a real test-mode promotion where Meta allows one.

## Open before building

- The exact Marketing API fields for an ad made from an existing Instagram post (the creative's media field and the Instagram account field) are confirmed against Meta's current reference as the first task.
- Whether an app that manages only its owner's ad account needs Meta's app review, or its lower access level suffices, is confirmed with Meta.
