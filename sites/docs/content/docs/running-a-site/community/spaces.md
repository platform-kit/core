---
title: Spaces and communities
description: How spaces gather people, rooms, conversations, events, and shared community features.
order: 52.1
sources:
  [
    packages/kit/supabase/functions/spaces,
    packages/kit/build/spaces-disk.mts,
    packages/kit/src/lib/community,
    packages/kit/theme/src/pages/SpacesPage.vue,
    packages/kit/theme/src/atlas.css,
    packages/kit/theme/src/components/StatusPicker.vue,
    packages/kit/theme/src/components/spaces/work-ui.css,
    packages/kit/theme/src/components/spaces/home/CommunityHome.vue,
    packages/kit/theme/src/components/spaces/SpaceDiscover.vue,
    packages/kit/theme/src/components/spaces/SpaceCoaching.vue,
    packages/kit/theme/src/components/spaces/SpaceFeedActions.vue,
  ]
reviewed: 2026-12-10
---

Spaces are the site's shared places for people to gather. A community can have a public front page, discoverable spaces, and rooms for different kinds of conversation. The site's owner decides how each space is presented and who can enter; the people who actually join are recorded as membership, not listed in a content file.

## A space and its rooms

A space has a name, description, optional cover, and an ordered set of rooms. It may appear in the community directory or remain private to its members. A space can be open to join, accept requests, or require approval. A welcome room can orient new members, and room groups can make a larger community easier to browse.

Rooms support different kinds of activity: ongoing conversation, a forum, or a feed, with optional community features such as events, polls, voice, files, and moderation. A room can be public within its space or private. The community's front page can show the feed, events, people, and other sections the site chooses to offer. A room fills the window and scrolls inside it, so its message box stays at the bottom; a place the site adds to be read, such as a page of results, can instead grow the page, with the menu staying beside it as you scroll.

### Every post has an address

A room is at `/spaces/<space>/<room>`, and a post in it at `/spaces/<space>/<room>/<post>`, which opens the room with that post and its replies open. The post's time, its Share button and a press on it in the community's Home all lead there, as a reply or mention email does; a network post's address is `/feed/post/<id>` (or under the community's own path). A link following the older `?post=<id>` form opens the post too. On a phone the post and its replies take the whole screen.

## One look for every place

Every place in the community (Home, the inboxes, the course, the sessions, a space, Browse spaces and a site's own places) is drawn to one measure, set once on the community page (`SpacesPage.vue`, the `--pl-*` tokens): the page's width and padding, the card's ground, edge, corner and shadow, and the title's face and size.

- **One head.** Each place that is a page opens with the place head (`.pl-head` in `theme/src/atlas.css`): an optional eyebrow drawn as the page eyebrow, the title in the place title size, and an optional line under it, at the same height and left edge in every place. The eyebrow is the `place-eyebrow` string of the `spaces` scope (`page.main`), empty by default, so a site sets it in its strings overrides; a place with an eyebrow of its own keeps it (a course's), and the sessions wear the coaching inbox's (`chat` scope, `page.main` `eyebrow`).
- **An inbox is a tool, not a page** (`components/spaces/work-ui.css`, shared by the desk, the tickets, a customer's own tickets and the coaching inbox). Its list opens on one toolbar row (its name at the interface's size, its state, its one action as a small button), with search and filters in one row under it only where it has them; the open conversation's toolbar is the same height, so one rule runs across both panes. A row is at most three lines: who or what and when, what was said, then one tag, what is owed (a ticket with nothing owed shows how urgent it is), and nothing else; why a comment is held is in Details. A held comment opens as its page's whole discussion, titled by the page and drawn by the same threaded component the page uses (`components/content/CommentThread.vue`, in its moderator view): replies nest under what they answer, every comment carries its own decision (Publish it or Refuse it while held, Remove it once live) and its own Reply, a held one says why it was held, and the one the row is about is marked. There is no decision for the thread as a whole. A ticket row reads like every other: who it is from, the subject, the tag; where somebody wrote from is never on the row. The open conversation's title bar carries its title (or the person's name) and the actions on it, and no data: when it was opened, where it came from, who the contact is, what is owed and why it is held sit behind a Details button that opens them in a modal (`components/spaces/ThreadDetails.vue`), one line each; a chat thread's role is there too. The list sits a shade under the paper and the open conversation on it; what is held up off the paper (the open row, a line someone else said, the reply box, a ticket's first entry) is raised on a lighter sheet with a hairline ring, and one's own lines are on the accent's tint. A conversation reads by days and runs: each day is said once on a hairline, each run of one person's lines is headed once by who and when, and the lines carry only what was said; what happened to a ticket is a quiet centred line between them, and a change that changed nothing (Open to Open) is left out. The toolbar's glyph-only actions, Details and the close are one family of borderless icon buttons; an action with its word on it keeps its edge. A customer's own ticket wears the same three lines as any row: its subject and age, its number and replies, its state as the tag. Every text is at least 11px and at least 4.5:1 against its ground in light and dark: secondary text is mixed from the ink (`--ib-soft`), never the theme's faintest grey. An open ticket shows its state, priority, the people on it and the conversations it came from as one row of small pickers under its title, its description or form answers as the thread's first entry, and a Reply or Internal note switch in the reply box's own row, where a desk's bots are asked too.
- **One card, one tag, one tab row.** Every card is on the place's card tokens, a post in a feed included. Every small label on a card or a row (what a booking costs or that it is included, what is owed and when, a sender's kind) is the tag (`.pl-tag`: `.is-accent` for good news, `.over` once something is late), in the body's face and the words' own case. A place's sections are one underline tab row (a space's Feed and People, the sessions' Book, Upcoming and Past).
- **One status picker.** Every inbox that shows its conversations by state (the desk's Open and Done, the tickets' Open, Awaiting a reply, Resolved and All, the support admin's) chooses it with one dropdown (`components/StatusPicker.vue`), each state with its count, its words the inbox's own.
- **One conversation.** A person is drawn as the community draws everybody (their picture, else the face drawn from their seed), never as initials; a line said is a bubble, the other side's on a soft ground and the reader's or staff's own on the accent's tint, both in the ink, at most about 70% of the thread; an inbox with nothing open or a conversation with nothing in it shows the community's empty state; the composer sits at the foot of the thread.

## Membership and permissions

A space can be invitation-only or filled by a declared rule, such as a role, membership tier, or purchase. The rule describes who qualifies; it never names individual people. Invitations and manual additions remain individual membership records. Space roles and grants control what members may do, while moderation actions apply to people and conversations rather than changing the space's declaration.

## Encrypted rooms

A room can be end-to-end encrypted, so its messages are readable only on members' devices. That choice also means the site cannot search or moderate message text, bots cannot read the room, and newcomers cannot read earlier messages. Read [Encrypted channels](/content/docs/building-a-site/encrypted-channels) before enabling it; encryption is not a reversible display option.

Events can be attached to a space and room. See [Events in a community](/content/docs/running-a-site/community/events) for calendars and RSVPs. The configuration fields are in the [content reference](/content/docs/reference/frontmatter#content-spaces).
