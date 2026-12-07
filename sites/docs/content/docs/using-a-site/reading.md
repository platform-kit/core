---
title: Reading on the site
description: The library, the reader, summaries, highlights, the quiz, the spoken book, and reading on a phone.
order: 30
sources:
  [
    packages/kit/src/lib/gated.ts,
    packages/kit/theme/src/components/content,
    packages/kit/theme/src/components/media/MediaPlayer.vue,
    packages/kit/theme/src/components/media/AudioPlayerCard.vue,
    packages/kit/modules/tts/lib,
    packages/kit/src/lib/interests.ts,
    packages/kit/src/lib/rank.ts,
    packages/kit/src/lib/records.ts,
    packages/kit/theme/src/pages/DiagnosticsPage.vue,
    packages/kit/theme/src/components/content/ContentHub.vue,
    packages/kit/theme/src/lib/content-hub.ts,
  ]
reviewed: 2026-12-06
---

For anyone helping a reader, or writing the words a reader sees — this is what the reading side of a site does.

## The library

`/content` is the hub: books on a shelf, articles, the wiki and the docs, and a search (⌘K or the search button) across all of them — and, where the site has its social network, across the people with a page you may see, listed under People. The shelf is one view with one dropdown: **Recommended For You** first, arranged around what you have been reading and what you have bought (up to four books), then **Everything**, the same shelf for everybody, then each theme (the site's _concepts_). A site may curate the Everything view through `hubBooks()` in its recommendation module; the full-library link still opens every published book. Recommended For You is chosen for a signed-in reader it has something for, and is offered once there is something to go on; a site with a diagnostic or a survey of its own offers it sooner, with the invitation to take one. The site works out the tags you keep coming back to from the pieces themselves as they are tagged **now**, so a piece re-tagged after you read it changes what you are shown, and nothing you have read to the end is offered back to you — a piece you only skimmed still is, since that is the one you probably meant to come back to, and a book you have started and not finished stays on the shelf until you do.

## A book

A book opens on its cover page — the title, the author, the description, the companion's insight, the reader's progress and trophies, and _Your files_ for a buyer. The first page is the **introduction**, then the chapters, each on a page of its own with a chapter bar fixed at the foot. A link can open a book at one chapter by adding `?chapter=3` to its address, counted from the first chapter; that is how a course's lesson points at one.

- **Two modes**: the full text, or the **summary** (each chapter as its companion's summary and key ideas). The switch is in the chapter bar. A book that publishes only its summaries (`fullText: false`) has no switch: it opens in the summary, and its cover gives the summaries' reading time.
- **Highlights**: the editors' marks are coloured wavy underlines; a reader's own highlights are background washes, made by selecting text, kept on the account.
- **Test yourself**: the chapter's five-question quiz. Passing is four of five; a bronze trophy for the first chapter, silver for half the book, gold for all.
- **Listen**: where a recording exists, a player above the chapter bar — waveform, play, time, speed. On a desktop browser a chapter without one can be **generated** on the reader's own machine (the first time downloads the voice, about 400 MB, once); a signed-in reader's generation is shared for everyone after.
- **Free chapters**: a guest reads the first few chapters, a signed-in reader a few more, a member the whole book — as the book's settings say. The paywall page offers the ways up. A chapter a reader may read but a visitor may not takes a moment to open the first time.

## An article, a wiki page, a doc

An article is a dated piece with a cover; audio and video play on the page, and the index can be filtered by kind (text, audio, video, playlists), several kinds at once. Audio uses a seek bar by default, with a volume button above the speed control that opens a slider on hover, focus or a click; a preview's fade lowers the chosen volume rather than replacing it, and that volume returns once the reader has access; a standalone native recording can opt into its real waveform, while playlists keep a consistent seek bar across tracks. YouTube or Vimeo recordings marked `audioOnly: true` use the same audio-style player without a visible video frame. A gated audio or video track offers its configured preview (10 seconds by default) before showing the access gate. Standard video keeps its frame visible while the player pauses at the preview boundary, with the limit marked on its seek timeline. A YouTube or Vimeo video can show its captions in the site's own style, one line at a time over the picture; on YouTube the player's captions button switches between the offered languages, the player's own captions and Off, and the choice is remembered for that video on that browser. When those captions cannot be loaded, the player's own captions stay available. Some recordings show a **visualizer** above the player: an animated scene that moves through a set of colours drawn from the site's accent, or a looping film, with the words of the recording centred over it where captions exist. It follows the sound of recordings hosted on the site. A Visualizer switch beside Autoplay (or on the player, for a single recording) turns it off, and that choice is remembered. At the article's foot is the site's close. A wiki page and a doc have a tree of pages down the side and an on-this-page rail. A page above the reader's access level shows its head and a gate.

## A diagnostic

Some sites offer a guided diagnostic or questionnaire alongside the library. The site chooses its questions and interpretation; the shared screen hosts the site's own instrument. A signed-in reader's answers and readings can be kept with their account, and the site may use them to shape its results or recommendations. Starting over clears diagnostic answers and readings, not books, personal highlights, or accomplishments. A site that has no diagnostic simply has no such section.

## On a phone

Everything works at phone width: the reader's chapter bar, the player, the highlights, the quiz, the store, the chat. The in-browser voice is never offered on a phone or tablet (it needs a desktop's memory); recordings play everywhere. Push notifications on an iPhone need the site added to the Home Screen.

## Saying something

Where a piece takes comments you will find them at the foot of it — under an article, on a product. In a **book** they are per chapter: a Comments button in the reader's bar opens a drawer beside the page with that chapter's conversation and no other, so you can look, say something and carry on from the same line. Some of them are also a conversation in the community: the page says so and links to it, and anything you write in one place is in the other. What you may say is the site's choice, and the box is only drawn where you may.

**Replies keep their shape.** You can answer any comment, however deep in a conversation it sits. What is bounded is the drawing: replies indent a few levels and then continue in one run, and a reply drawn flat says whose comment it is answering, so a long exchange stays followable. A run of many replies folds behind a control saying how many are hidden.

**Some sites read comments before they appear.** Where a site does, yours waits and says so — and only you can see it until somebody has looked. It is never silently dropped, and you are never told why it is waiting: that is between the site and its moderators.

Where a site turns them on you can also leave a **reaction** (an emoji, as many as you like) or a **vote** (up or down, one each). Votes are off unless a site asks for them. Where they are on you can choose how the conversation is ordered — oldest, newest, top, best, or most argued over — and that choice is yours alone: it changes nothing for anybody else.
