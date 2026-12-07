# Tasks

## 1. Offer fields

- [x] 1.1 Add optional `features` (string list) and `cta` to the products schema in `build/velite.mts`, and `rungs` (named rungs) to the storefront's; verify a site's offer files with and without them build.

## 2. Rungs resolved from offers

- [x] 2.1 Add `lib/pricing-rungs` (resolve a rung against the offers and the storefront's `rungs`) with `pricing-rungs.test.mts` covering every scenario.
- [x] 2.2 Use it in `LandingPricing.vue`; the schema and the Pricing docs page name `sku`-only and `use` rungs; `docs-check` passes.

## 3. Other Sites

- [x] 3.1 Offer files carry the approved landing wording; `pricing.md`, `leap.md` and `leap-path.md` list rungs by sku (and `use: free`, written once in the storefront); render all three at 1440 and 390 in light and dark, and confirm the cards match.

