# Proposal

## Why

The community's places share a measure, but not a head, a card, a tag, a tab or a status filter. Home and a site’s own place open on a large title, the inbox on a small one inside its list, a space and Browse spaces on a third size, and the sessions on none: their heading sits inside a card under the tabs. Eyebrows come in three styles, cards in three, tags in three, page tabs as pills in one place and underlines in the next, and every inbox that filters its conversations by state draws its own control (four tabs, a toggle, a filter). An open conversation also drew each message inside a large card, because an unrelated banner's class name matched the message's.

## What Changes

- One place head: every community place (Home, the inbox, the course, the sessions, a space, Browse spaces, a site's own place) opens with the same head at the same height and left edge: an optional eyebrow in the page eyebrow style, read from strings and empty by default, and the title in the place's title face and size.
- One card, tag and tab treatment: every card in a place on the place's card tokens; every small tag (included, a price, overdue) one tag style; a place's sections as one underline tab row; a filter as one segmented control.
- One status filter: every inbox that switches between states of its conversations (open, owed, resolved, done, all) uses one shared dropdown, each state with its count.
- The inbox: messages are bubbles on the thread's ground; people show a picture or a generated avatar, never initials; no conversation picked and a new conversation show the place's empty state (an icon and a heading); the composer sits at the foot of the thread.
- A space's feed: a post's actions stand together, and the composer and the posts share the column's edge.
- The cookie banner's classes are its own (`consent-*`), so they no longer reach a chat message.

## Capabilities

### Modified Capabilities

- `community-places-one-look`: adds the place head, the card, tag and tab treatment, the status filter and the inbox.
