# Proposal

## Why

A pricing card's words are written into every page that shows it, so the same offer is described several times and the copies drift: a site's pricing page and its landing pages already disagree on names, lines and buttons, and both disagree with the offer file the checkout and the store read. An offer should be described once, where it is defined, and every card should read it there.

## What Changes

- An offer file MAY carry what its pricing card says beyond its title and subtitle: `features` (plain-text lines, markdown allowed) and `cta` (the button's words).
- A Pricing rung that names a `sku` and writes no words of its own takes its name from the offer's `title`, its line from `subtitle`, its lines from `features`, its button from `cta`, and its price from the offer (terms as before; otherwise `price` and `period`). Anything the rung writes still wins, so existing pages are unchanged.
- A rung with no offer (a free plan, say) that several pages show MAY be written once in the store's settings file (`store/storefront.md`, under `rungs.<name>`) and named on a page as `use: <name>`.
- The card derives nothing else: no line is generated from any other field of the offer (a reply time, a session count). What a card says is text the site wrote.

Non-goals: sharing whole sections between pages; changing checkout, the store or Stripe sync.

## Capabilities

### New Capabilities

- None.

### Modified Capabilities

- `store-pricing`: a pricing card reads its offer.

## Impact

`packages/kit/build/velite.mts` (two optional offer fields), `packages/kit/theme/src/components/landing/LandingPricing.vue` (rungs resolved through a tested `lib/pricing-rungs`), the landing schema and the docs page for the Pricing section. Sites that write their rungs in full see no change.
