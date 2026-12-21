# The defaults make no pitch

## Why
Some of the framework's default words are one site's sales copy: what its editions promise, what its membership includes, how its coaches speak, and its shipping and refund policy. A new site gets those words, and makes those promises, without writing them.

## What Changes
- Every default that sells, promises a policy or speaks in one site's voice becomes a plain label, or is left blank and draws nothing. The list, line by line, is in `design.md`.
- The store home's "inside every copy" block, and a group of book-finder words no framework file reads, leave the defaults.
- The store home leaves out a blank hero line or membership point, as it already does for the strip at its foot. The product page and the bag leave out a blank policy line.
- The demo's and the docs' copies of the same lines are reworded.
- The rule on default strings covers claims and policies as well as names.

The quiz and results words are not in this change. They leave with `scored-quizzes-belong-to-sites`.

## Split
- **Framework:** the defaults, the components that draw them, the demo, the docs and the spec.
- **Site:** a site that relies on a removed line keeps it, word for word, in its own `content/app/ui`. Its merged strings are the same before and after.

## Impact
Specs: kit-extension-model. Code: the theme's `library`, `store`, `pages`, `chat`, `gate` and `spaces` strings, the support module's saved replies, `StoreHome.vue`, `ProductPage.vue`, `PreviewPage.vue`, the bag, the print module's fallbacks and the order email's sample.
