## MODIFIED Requirements

### Requirement: Every picture a baked page names is a file

A page SHALL name its share picture at the `share-image` function's address on the functions base (`/v1` on the site where the host has that rule), so a record published since the build has a picture drawn on request in every shape. Every picture a page the build writes names SHALL be a file of the build, the page rewritten to name it: photographed from its card, or, where its card cannot be drawn, the default picture. Where the default picture could not be drawn either, the page SHALL keep the function's address, which draws the picture on request. The function SHALL answer without a login, since link previews carry none. It SHALL draw the record the address names, of any kind, read live from the index the content API answers from (in cloud mode the published rows), and the site's own card, in its own name and tagline, for an address that names no published record. The host's list SHALL hold no `/share` rule in any shape.

#### Scenario: a landing page's picture

- **WHEN** a managed site is built
- **THEN** `/pricing` names `/share/pages/pricing.png` and the build wrote it, and no baked page names a picture the build did not write or the function's address

Verified by: a managed site build, every `og:image` checked against `dist/`; `build/host-config.test.mts`

#### Scenario: a card from live data

- **WHEN** the function is asked for `pages/pricing`, a book, and an unpublished article
- **THEN** it draws the Pricing page's title and description, the book's title, description and cover, and the site's own name and tagline for the article

Verified by: a managed site's local stack, each card drawn and looked at

#### Scenario: a build that drew no picture

- **WHEN** no picture could be drawn, the default included
- **THEN** each page keeps the function's address, and none names a file the build does not have

Verified by: `build/share-images.test.mts`
