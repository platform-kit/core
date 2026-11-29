---
title: Funnels and blasts
description: Drip campaigns, one-off sends, the audience rules, the policy, chat prompts, and what comes back.
order: 36
sources:
  [
    packages/kit/modules/funnels/build/funnels.mts,
    packages/kit/modules/funnels/build/funnel-io.mts,
    packages/kit/supabase/functions/_shared/emails/rules.ts,
    packages/kit/modules/funnels/functions/funnels-run,
    packages/kit/modules/funnels/functions/email-blast,
    packages/kit/modules/funnels/ui/admin/FunnelsAdmin.vue,
    packages/kit/modules/funnels/ui/admin/BlastsAdmin.vue,
    packages/kit/modules/funnels/ui/admin/AudienceEditor.vue,
    packages/kit/supabase/schemas/46-checkouts.sql,
    packages/kit/modules/funnels/schema/60-emails.sql,
    packages/kit/modules/funnels/integrations/sessions/schema.sql,
    packages/kit/supabase/functions/cal-webhook/index.ts,
  ]
reviewed: 2026-11-28
---

Marketing mail is markdown, targeted by what the account knows, under a cooldown. Marketing → **Funnels**, and the **Blasts** tab of Marketing → Emails. Module: `funnels` (and `emails` to send).

## A funnel

A funnel is a sequence of emails sent to an audience over days. Its record: a title, Published, the **design** it is piped through (`campaign` by default), a **cooldown** (the least gap between two of _its_ emails to one person), the **audience** (the rules), an optional **goal** — a path on the site, the page somebody reaching means the email worked, which the funnel's analytics count — and its **steps**.

The editor is one view at a time:

- **Audience** — the rules an audience has, each with its own control, and _Add a rule_ for the rest; beside them _who matches now_ — a count, never the list. Among them **Holds the role** and **May**, which are the same two things a bot is gated on, in the same words: one vocabulary, so "the coaches" is sayable to an email audience as well as to a bot.
- **Emails** — the steps in order. An email step has **after** (how long after the previous step it goes — after entering the funnel, for the first; a number and a unit), a **subject**, and the email's body in the editor. A **chat** step has triggers instead (see below).
- **Settings** — the title, the design, the cooldown, the goal, Published, and _Preview a run_: what the runner would send for this funnel right now; _Analytics_ at the top opens the funnel's own page under Marketing → Funnels → Performance.

Every hour the platform takes each published funnel's audience, each person's place in it, the step due, the cooldowns (the policy's counts and the funnel's own gap), sends what is due through the campaign design, and moves them on. Someone who stops matching stays where they are until they match again. Every step has an identity written into the file on its first save, and the log is keyed on it: a person gets a given email **once, ever** — however the funnel is renamed or its steps reordered.

## A blast

One email, sent once, to an audience: **Email** (subject and body) · **Audience** (the rules) · **Send** (a count, a confirmation, the record). A blast goes to its audience less anyone on hold and anyone the log already shows it went to, so a send cut short is finished by pressing again. A sent blast is the record and is never edited.

## One funnel at a time

A person hears one funnel at a time. Each funnel has a **priority** — a whole number, lower first, 100 when it says none — and the hourly run sends a person a funnel's email only while no funnel ranked above it matches them and still has an email for them. The lower one waits: their place is kept, nothing is cancelled, and it carries on from its next email once the one above has finished with them or they stop matching it (they buy, or move to the next stage). Two funnels of the same priority go by their file names. A funnel marked **Runs alongside other funnels** (`parallel: true`) — a course's welcome series, say — sends whatever else a person is in and holds no one back. Chat prompts are not affected. _Preview a run_ counts the people a funnel is holding back for one ranked above it, and the list shows each funnel's priority.

## Leaving a funnel for good

A funnel stops sending to someone who no longer matches its audience, but keeps their place, so it would carry on if they matched again. Its **exit** ends it for good: _Leaves for good when they subscribe to_ — tiers, or any membership — and _Or when these events happen_ (`exit: { subscribed: [tier-2], events: [quiz_passed] }`). Before every run, whoever is in the funnel and has such an event since they entered it is taken out, the reason kept on their row (`exited`); they never get its emails again, and they stop holding a lower-ranked funnel back. _Preview a run_ counts who would leave. Subscribing is itself an event: whenever a membership becomes active, or an active one changes tier — through a provider's subscription, a payment plan or term, or a grant — the database records `subscribed` with the tier (source `server`), so analytics and achievements can read it too.

## The audience rules

Every rule given must hold; a list means any of; the opted-out are never included. The rules, in the words the form uses:

| Rule                                                     | Reads                                                                                                                 |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| **inactive**                                             | how long since the last event or answer (`7 days or more`)                                                            |
| **since sign-up**, **since purchase**, **since session** | the profile's age; the last paid purchase; the last coaching session attended, counted from when it ended (or _none_) |
| **session type**                                         | narrows _since session_ to these session types; alone, has had one of them                                            |
| **subscription**                                         | the live membership tier, or none                                                                                     |
| **interest**                                             | content read or a diagnostic area taken                                                                               |
| **level**                                                | where a site's readings placed them (a site with an instrument)                                                       |
| **answered**                                             | a specific statement as answered                                                                                      |
| **bought**, **not bought**                               | a product, by sku or a book's slug — had it, or never had it                                                          |
| **verified**                                             | the address has answered its confirmation                                                                             |

**Except people who match** (`exclude`) leaves people out by the same rules: anyone who matches every rule in it is not in the audience, whatever else they match. `exclude: { role: [admin, provider, editor, support, analyst] }` keeps a site's staff out of its sales emails. It works the same for funnels, blasts and chat prompts; an exclude cannot hold another.

A design greets by first name only when the account has one: `Hello{{#if name}} {{name}}{{/if}},` reads "Hello," otherwise — an address's username is never used as a name.

## Following up a session

`since-session: 2h+` reaches somebody whose last coaching session ended at least two hours ago. A session counts once it is over — accepted, or marked ended when the call finished — and never when it was marked a no-show. `session-type: [intro-call]` narrows it to sessions of those types, named by their file in `content/sessions/`, so a follow-up written for the end of an intro call never reaches somebody whose last session was a paid one. A booking the site schedules records its type, and so does one cal.com books, by the event type its link names. On its own, `session-type` means "has had one of these"; with `since-session: none`, "has never had one". A save, and a publish in cloud mode, are refused when the funnel names a session type with no file — as they are for anything else the compile refuses — so a funnel that would match nobody never goes live. Pair it with `subscription: [none]` or `not-bought` and buying takes the person out of the audience, so the sequence stops by itself.

## Following up an unfinished checkout

`abandoned-checkout: 3h+` reaches somebody who opened checkout at least three hours ago and has paid for nothing on that offer since: no purchase, no subscription, and no plan or term. `abandoned-offer: [sku, …]` narrows it to particular offers, and `none` means "has no checkout left open". The checkout is recorded when a signed-in person opens it (`checkouts_started`, 46-checkouts.sql). Whether it was left is worked out from what they have paid for since, so the rule works the same with every payment provider. A link to `/checkout` in the email opens the reader's latest unfinished checkout, and paying takes them out of the audience, so the follow-up stops by itself.

## The policy

Behind _sending rules_ on the Funnels page: the most marketing emails one person gets a day, a week and a month — funnels and blasts together — and whether blasts respect a funnel's cooldown. Transactional mail never counts. The same panel holds two settings that are not marketing — how long a coaching call's recording is kept (_Keep a call's recording for … days_, 0 forever) and when somebody is reminded of a session the site scheduled (_Remind before a session_: a list of hours, each its own field to add or remove; 24 and 1 by default, none when the list is empty; see [Sessions and coaching](/content/docs/running-a-site/bookings/sessions-and-coaching)); the support desk's clocks stay in the file, and so do the public doors' limits — how many guest checkouts (`limit-checkout`, 30), form requests (`limit-forms`, 300) and analytics batches (`limit-analytics`, 1200) one visitor may send in an hour.

## Chat prompts

A funnel step may be a **chat prompt** instead of an email: its channel is _chat_, it has **triggers** rather than a delay and a subject — rows, each a kind from a list (on the site for so long, on a page matching a path, on the page for so long, signed in or not, returning, something in the cart) with a control per kind — and its body is the line it says. It may end with **choices**, edited as a tree of rows with follow-ups, and carry a **teaser** (the short line shown above the launcher before the panel opens) and a picture. The browser shows it when every trigger holds; nothing is sent; it becomes a thread only when the person replies. A prompt is outside the email sequence — the runner never sees it — and the funnel's audience is its audience (no rules: everyone; rules: matching signed-in people, never a guest). See [The support desk](/content/docs/running-a-site/community/support-desk).

## What comes back

Every link in a marketing email and its open pixel are tracked under random tokens that name nothing; the unsubscribe link is left plain but for the send it was in, so an opt-out is credited to its email. The cards on Funnels and on Emails → Blasts say **sent · opened · clicked** per email (a click marks the email opened but is not another open); the whole reading — the journey step by step, who waits between steps, what was clicked, when it is opened, unsubscribes and what a click led to — is Marketing → Funnels → **Performance** (see [Analytics](/content/docs/running-a-site/settings/analytics-and-notifications)). A blast may name a **goal** too, on its Audience view.

## Two warnings

Never send a blast or run a funnel for real from a development copy against real addresses: the relay is the real one. And never key anything on a funnel's or blast's file name — the identities are in the files.
