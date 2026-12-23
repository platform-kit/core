/* `npm test` for a site: the kit's own checks, then the site's (platformkit.config.js build.tests — each a
   script run from the site's root, in order), then the specs. One failing check stops the run, as one
   `&&` chain would; the report names each as it goes. */
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import fs from 'node:fs'
import { loadSite } from './site.mjs'
import { workspaceRoot } from './sites.mjs'
import { siteFile } from './site-file.mjs'

const ROOT = process.cwd()
const WORKSPACE_ROOT = workspaceRoot(ROOT)
/* a converted script is .mts here and, once installed, the .mjs tsc emitted beside it: Node strips types, but never inside
   node_modules (openspec: typescript-throughout) */
const KIT = (f: string) => {
  const at = fileURLToPath(new URL('./' + f, import.meta.url))
  const js = at.replace(/\.mts$/, '.mjs')
  return at.endsWith('.mts') && at.includes(`${path.sep}node_modules${path.sep}`) && fs.existsSync(js) ? js : at
}
const c = await loadSite(ROOT)
/* A MODULE IS ON UNLESS IT SAYS false — the same reading as deploy-checks, steps.mjs and the
   router. This was `!!c.modules[m]`, which makes a module ABSENT from the config off: the root site
   never lists articles, books, wiki, docs, models or api because they are on by default, so their
   checks were being skipped on the one site that uses them. A test runner that disagrees with the
   rest of the kit about what is switched on will always skip the checks nobody thought to list. */
const on = (m: string) => c.modules[m] !== false

/* the kit's checks, each behind the module it belongs to */
/* the site's supabase/ tree is generated, never committed: assembled fresh, then checked for what an
   assembly cannot fix (a hand-added file, a migrations folder, an unresolved import, the seed line) */
/* a module folder's tests, named from build/ as the list names the kit's */
function moduleTests(): string[][] {
  const root = fileURLToPath(new URL('../modules/', import.meta.url))
  if (!fs.existsSync(root)) return []
  return fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory() && on(d.name) && fs.existsSync(path.join(root, d.name, 'tests')))
    .flatMap((d) => fs.readdirSync(path.join(root, d.name, 'tests')).filter((f) => /\.test\.mts$/.test(f)).sort().map((f) => [`../modules/${d.name}/tests/${f}`]))
}
const KIT_TESTS = [
  ['assemble.mjs'],
  ['assemble.mjs', '--check'],
  on('store') && ['product-keys.mjs', '--check'],
  /* the data the functions import is generated, not committed: made first, so a fresh clone has
     every one of them before a test reads one and before any function is served */
  ['functions-data.mjs'],
  on('store') && ['catalog.mjs', '--check'],
  on('emails') && ['emails.mjs', '--check'],
  on('funnels') && ['../modules/funnels/build/funnels.mjs', '--check'],
  /* (enrich.test.mts is the enrichment module's own, in its folder) */   /* where a stage's result is kept: a file in a checkout, the run's own state in the cloud, and the two are one shape */
  ['content.test.mts'],
  ['glob-patterns.test.mts'],   /* no glob pattern a production build would open as a file: the dev server never shows it */
  ['rehearse.test.mts'],   /* the rules of the deploy's rehearsal (platformkit rehearse) */
  ['projection-safety.test.mts'],   /* a projection must surface errors before its declaration sweep can delete rows */
  ['content-rules.test.mts'],   /* and whether the record's fields make sense TOGETHER: velite checks each field's shape, drops what fails and exits 0, and the deploy runs the build and no tests — so a declaration that contradicts itself (a cal.com url beside the native scheduler's settings) throws from prepare and fails the build */   /* every record against its schema: velite drops what does not validate, silently, and the site is built without it */
  ['admin-cms-mode.test.mts'],
  ['tailwind.test.mts'],
  ['strings-floor.test.mts'],  /* a string the compiled collection has not got still comes back as the theme's own word, so no label is ever a blank */
  ['avatar.test.mts'],  /* one person, one face: every read that hands out a drawn face hands out the parts it was drawn with, and nothing draws the reader's own face out of their display name */
  ['proposal-trace.test.mts'],  /* what a proposal promises reaches a requirement: the Stripe bullet that named five things against deltas requiring one is how four features were never built, with every check green */
  ['docs-review-date.test.mts'],
  ['prerender-app.test.mts'],   /* what a page file is made of: the shell, the page drawn, its styles, its data, every address answered */
  ['share-images.test.mts'],   /* a card photographed once it is drawn, whatever its page waits for elsewhere; a run of failures ends the step */
  ['store-folder.test.mts'],   /* content in rows: a folder is one request, and a store that does not answer is named */
  ['prerender-member-guard.test.mts'],  /* every page is baked whole as a guest gets it; a member's browser waits for their own */
  ['page-server-wait.test.mts'],   /* a backend that does not answer cannot hold a build's pages: a question asked once, a wait with an end, and giving up after a run of misses (openspec: page-delivery) */
  ['page-delivery.test.mts'],   /* each page carries only its own data: content through queries, never in code, the page data a render writes and the browser starts from, faces off the page's path */
  ['page-wait.test.mts'],   /* a page never waits on a reader's own data: the grace window under a slow backend, a fast answer drawn once, a seen answer drawn at once, a prefetched one not asked again */
  ['page-wait.e2e.mts'],   /* the same in a browser on the run's app: the backend client in idle time, the courses and the community shown within the grace window while the backend takes 2 s */
  ['media-player.e2e.mts'],   /* a YouTube or Vimeo video's player has its video, with the player's own code arriving late: play raises no NO_TARGET */
  ['static-render.test.mts'],   /* a written page is its components as rendered, in the shell with its own head; the tools name no theme */
  ['hydration.test.mts'],   /* every page the server writes is taken over as written: no mismatch, no page error */
  ['checkout-params.test.mts'],  /* a trial, tax, the payment methods accepted and a quantity the buyer may change — four things Stripe always offered and the store never passed; and the assertion that an offer declaring none of them resolves to exactly what it did before */
  ['payment-provider-adapters.test.mts'], /* every declared provider operation is mapped by the Stripe and Hyperswitch adapter contracts */
  ['hyperswitch-sdk.test.mts'],
  ['hyperswitch-payment-provider.test.mts'],   /* the Hyperswitch adapter against its API's shapes: checkout, refunds, payouts, and its webhook signature and age */
  ['payment-providers.test.mts'],
  ['inference-config.test.mts'],   /* each site's inference: its own providers, tariffs and markup, validated, and never in the browser */
  /* the live Stripe test-mode journeys, where the run has a test key (the end-to-end run's, from the site's own .env) */
  /* in the end-to-end run, on a site that pays through Stripe (the runner says, and has refused a run without a test key) */
  process.env.PLATFORMKIT_E2E_STRIPE === '1' && ['stripe-testmode.integration.mts'],
  process.env.PLATFORMKIT_E2E_STRIPE === '1' && ['stripe-usage-recovery.integration.mts'],   /* the provider contract every adapter is held to */
  ['payment-provider-registry.test.mts'],   /* which provider a site selects, what is assembled for it, and that its secrets stay server-side */
  ['site-payment-provider.test.mts'],
  ['one-package.test.mts'],
  ['check.test.mts'],         /* platformkit check: every problem at once, one list of needs, offline by default */
  ['generate.test.mts'],      /* platformkit generate: every kind at both levels into copies, held to the real checks; never overwrites */
  /* every module folder's own tests (modules/<key>/tests/), while its module is on; a test that needs another module too
     says so itself (openspec: modules-as-packages) */
  ...moduleTests(),
  /* and the ones still in the old layout */   /* a lesson's workbook form: answers required, private from administrators, shared with a coach and withdrawn; the list kept in order, a workbook revised */
  ['site-slots.test.mts'],     /* the places a site fills: its fields on a kit collection, its audience rules, its recordings, the functions it may declare again, a model it extends, its /app shell */
  ['member-panels.test.mts'],   /* the member card's panels: the kit's two by module, a site's off, own panels and order, the theme's words, no site named */
  on('spaces') && ['member-panels-db.test.mts'],   /* the card's readings through may_see_member, refused as empty to anybody else, and the card and the admin agreeing on purchases */   /* PlatformKit is one package, platformkit: the retired names gone, the command and the theme packed, the command running from the packed copy */   /* a site's own adapter, registered through its own module and selected, with no change to the kit */
  on('store') && ['payment-provider-db.test.mts'],   /* provider references and event ids kept apart by provider, against the stack */
  process.env.HYPERSWITCH_BROWSER_INTEGRATION_CONFIG && ['hyperswitch-browser.integration.mts', process.env.HYPERSWITCH_BROWSER_INTEGRATION_CONFIG],
  process.env.HYPERSWITCH_LOCAL_INTEGRATION_CONFIG &&
    ['hyperswitch-local.integration.mts', process.env.HYPERSWITCH_LOCAL_INTEGRATION_CONFIG],
  on('store') && ['usage.test.mts'],
  ['usage-incremental-recovery.test.mts'],
  ['fonts.test.mts'],   /* the three faces: the families the kit offers, a name nobody serves refused, a face left unset falling to the theme's, and every stack ending in a generic so a face that never loads still sets type */
  ['first-party.test.mts'],   /* the site runs on its own code: a product's client is driven by the tests and imported by nothing that runs */
  ['declarations.test.mts'],   /* the line between a declaration and state, held mechanically: every table classified, no projection a client can write */
  ['sql-columns.test.mts'],   /* every column a SQL function names, against the declaration: postgres resolves NEW at runtime, so `new.printer` after a rename to `supplier` compiled and raised on every insert — and a site's own SQL reads the kit's columns, which makes them an API across the boundary */
  /* (webhooks.test.mts is the api module's own, in its folder) */   /* the subscriptions a deployment ships: declared, pushed, and never holding a secret */   /* the line between a declaration and state, held mechanically: every table classified, no projection a client can write */
  ['transcript.test.mts'],   /* what the browser writes down while somebody speaks: the arithmetic, with no browser in it */
  ['interrupt.test.mts'],
  ['identity.test.mts'],
  ['session.test.mts'],   /* who is here: a saved identity used at once and refreshed behind the page, fetched first when missing, expired or another person's; sign-out, tabs, a module's field, auth.session */
  ['headers.test.mts'],   /* the response headers: the kit's defaults, a site's merged over them, a line that is no header refused, nginx's locations, Render's entries */
  ['local-store.test.mts'],   /* the reader's state: two devices merged key by key, a deletion kept, a guest's state surviving sign-in, an old Loro copy set aside, no WebAssembly store */
  ['service-worker.test.mts'],   /* the worker: the core precached with revisions, one changed file one changed entry, large files and the backend never kept, a waiting worker taking the next navigation, the worker that removes itself */
  /* (print-jobs, print-cloud, print-jobs-db, edition-id and print-parity are the print module's own, in its folder) */
  ['analytics.test.mts'],
  ['serve-everywhere.test.mts'],
  ['spec-upkeep.test.mts'],   /* a change whose every task is done and which is not filed is named (openspec: specification-upkeep) */
  ['serve-reports.test.mts'],   /* serve() reports every function's request once with the status answered, never the analytics function's own (openspec: posthog-js-capture), and answers 403 for a second step owed, 503 for a caller it could not check */
  ['bug-capture.test.mts'],   /* a bug report carries a playable replay, an error counts once, and no analytics source means no posthog-js (openspec: posthog-js-capture) */
  ['caller-check.test.mts'],   /* no answer about who is calling is never "signed out" or "no second step needed" (openspec: two-factor-auth) */
  ['maintenance.test.mts'],   /* the pause while the backend changes (openspec: maintenance-mode): serve() answers 503 deploying, the service key and non-retrying webhook senders go through, a stale or unreadable file pauses nothing, the deploy writes and clears the file */
  on('sessions') && ['payout-arrangements-db.test.mts'],   /* each person paid by hand or automatically, on their own hold or the site's (openspec: payouts-per-person) */   /* every function starts through serve(), so the caller check two-step sign-in rests on cannot be stepped round (openspec: two-factor-auth) */
  ['tracking-consent-rules.test.mts'],   /* who is asked before an advertising tag loads: the region from a header or a time zone, GPC an opt-out, the one answer (openspec: tracking-consent) */
  ['tracking-consent.test.mts'],   /* a headless browser at fixed time zones, Meta's hosts recorded: the banner before anything loads, Accept and Decline, the footer opt-out, GPC (openspec: tracking-consent) */
  ['maintenance-stack.test.mts'],   /* the pause on the run's own stack (the deploy bucket's file, a visitor, the service key, two webhook senders), a visitor's form during it in a browser, and the reload offer on the built site (openspec: maintenance-mode) */
  ['conversion-events-db.test.mts'],   /* each module records its conversions once per record — a replayed webhook writes none twice — and the dashboard counts them as goals (openspec: meta-conversion-tracking) */
  ['content-api.test.mts'],   /* the content API: the index over the compiled content */
  ['content-json-cloud.test.mts'],   /* cloud mode ships a stub index, not the site's content: a function bundled server-side may not pass 5 MB */
  ['analytics-sdk.test.mts'],   /* the drop-in script: PostHog's declared surface on it, its size, its behaviours in a headless page against the served door */   /* what a session records on arrival; the channel rule, the audience, recirculation and right now against the stack when it is up */
  ['companions.test.mts'],
  on('tts') && ['speech.test.mts'],
  ['markup.test.mts'],   /* what a person may write in a message: the marks every chat surface offers, the ones it does not, and that nothing typed ever becomes markup */
  on('coaching') && ['chat.test.mts'],
  on('sessions') && ['recordings.test.mts'],
  on('sessions') && ['teams.test.mts'],      /* a team is a file: the grammar, and what the compile refuses — a fill that means nothing, a booking type naming a team that is gone */
  ['share-cloud.test.mts'],   /* the nginx config is valid with a prerender sidecar and without one; the stack itself behind PLATFORMKIT_SHARE_STACK=1 */
  /* (bots-db.test.mts is the bots module's own, in its folder: the bots reach the surface on a publish) */
  on('sessions') && ['teams-db.test.mts'],   /* and its membership is rows: the rule filling it, an invitation surviving a change to the rule, and a membership that is not a directory */
  on('sessions') && ['holds-db.test.mts'],   /* nobody's time is taken twice: the hold written with the booking, two at the same instant with one refused, a group holding its host once */
  on('sessions') && ['times.test.mts'],   /* the native scheduler's arithmetic: wall time in a zone, the open starts of a host */
  on('sessions') && ['scheduling.test.mts'],   /* the site's own scheduler against the served functions and Mailpit; skipped where the site has no native type */
  on('sessions') && ['meetings.test.mts'],   /* the site's own video room in its mock: the token door, the signed events, the recording landed; skipped where no type is in a room */   /* a call's recording pulled, signed and kept, against the served functions when the stack serves them */
  /* (support.test and tickets.test are the support module's own, in its folder) */
  /* (agents.test.mts is the bots module's own: what a run does next) */
  ['search.test.mts'],
  ['articles-path.test.mts'],   /* a site names the articles' address segment (articles.path); a segment that is not one word, or is another kind's, is refused */
  ['font-host.test.mts'],   /* the site's fonts are served from its own origin, their rules in the head, the chosen faces preloaded */
  ['content-kinds.test.mts'],           /* every content type can be edited with no checkout, and no build script opens content with fs */
  ['artefacts.test.mts'],               /* every compiled artefact says how it reaches a deployment that does not build, and compiles the same from content alone */
  ['modes.test.mts'],
  ['who-can.test.mts'],   /* every seeded kind of person against every action that defines one — what they may DO, asked of the database rather than of the page, because a hidden button is not a closed door */
  ['manifests.test.mts'],   /* what a module declares about itself: a missing shape, a typo’d field, an exception with no reason and two manifests under one key are each refused rather than quietly meaning nothing */
  ['module-routes.test.mts'],   /* every address on every fixture site shows the page the recorded census says, in dev and as built (openspec: modules-as-packages) */
  ['module-slots.test.mts'],   /* modules meet through slots: a fill installed only while its module, the slot's owner and its `with` are on; one for a slot nobody declares refused (openspec: modules-as-packages) */
  ['module-boundaries.test.mts'],   /* a module is reached only through its front doors: nothing in the kit or a fixture site imports past index.ts or build/index.mts (openspec: modules-as-packages) */
  ['dev-module-watch.test.mts'],   /* an edit in a module's folder reaches the running dev site: functions assembled, schema applied or held back, the tree put back, a component hot-reloaded (openspec: modules-as-packages) */
  ['site-module.test.mts'],   /* the extension model tried against a site that uses it: sites/demo registers a module the kit has never heard of, and it gets everything one of the kit's does — and loses all of it, and nothing of the kit's, when its switch says false. Skips loudly if the fixture is not in the checkout. */
  ['env-guard.test.mts'],   /* a site's .env stays out of its repository with no .gitignore at all: git add -A passes over it, a forced one stops the kit (build/env-guard.mts) */
  ['modules-off.test.mts'],   /* one module off at a time, every module: its own steps stop and its secrets stop being demanded, nothing else moves, every step is gated on a switch that exists, and a coupling that is real is NAMED rather than tolerated */                   /* the three shapes: every module declares what it does in each, and the code is derived to see whether it backs the claim */
  on('bots') && ['anthropic.test.mts'],    /* the second provider: the shape both ways, the order, and which failures are worth trying somebody else for */
  /* (agents-db.test.mts is the bots module's own: the real worker against the stack) */   /* the work as against the conversation: what is owed on a ticket, the order, the narrowing */
  on('events') && ['recurrence.test.mts'],   /* when something happens again: the rule as fields, the occurrences, the daylight saving */
  on('events') && ['calendar.test.mts'],     /* what is on, as a surface asks for it: today, on now, and the gathering by day */
  on('spaces') && ['spaces.test.mts'],
  /* a channel's seal: the one resolution of the channel's answer against its space's, and the
     grammar that was carrying neither — behind its own module, which is separate from spaces */
  /* (encryption.test.mts is the space-encryption module's own, in its folder) */
  /* and what a sealed message actually leaves in the row and in the index, against the stack */
  /* (encryption-db.test.mts is the space-encryption module's own, in its folder) */
  ['comments.test.mts'],   /* the shape of a conversation, and the flagged list: whole words, so Scunthorpe is not held */
  ['reactions.test.mts'],  /* best is not top: 9 up and 1 down above 40 up and 30 down, on fixed numbers */
  ['comments-db.test.mts'],  /* who is held and who is not, against the stack: the flagged word beating trust, what an approval writes down, the embed's three declarations */
  on('spaces') && ['ban-db.test.mts'],   /* a ban keeps somebody out by every door at once, and a shadow ban is invisible to everybody but its author; against the stack, skipped where it is down */
  on('spaces') && ['desk.test.mts'],   /* the staff's one list: the shape every source fills, and what is owed said once */
  on('spaces') && on('social-publishing') && ['desk-social.test.mts'],
  on('spaces') && on('social-publishing') && ['social-capabilities.test.mts'],
  on('spaces') && on('social-publishing') && ['social-edge-runtime.test.mts'],
  on('spaces') && ['spaces-db.test.mts'],
  on('spaces') && ['community-nav.test.mts'],
  on('spaces') && ['community-home.test.mts'],   /* the cards on the community's home: the spaces slot and the site's homeCards in order, a card the build cannot draw refused */   /* the community's navigation: its places for every kind of person and configuration */
  on('network') && ['network.test.mts'],   /* the network's arithmetic: audiences, pages, threads, links */
  on('network') && ['network-media.test.mts'],   /* what a post may carry and how it goes over the protocol */
  on('network') && ['network-db.test.mts'],   /* the network's audiences, blocks, timeline and moderation, against the stack */
  on('spaces') && on('network') && ['community-notes-db.test.mts'],   /* the community's one notification list, against the stack */
  on('network') && ['atproto.test.mts'],
  on('network') && ['atproto-interop.test.mts'],   /* the wider network checked by its own tools: a PLC directory, a verified repository, the stream as a relay reads it, an app view */   /* the network as an atproto server, driven by Bluesky's own client against the served function */
  on('spaces') && ['community-db.test.mts'],
  on('spaces') && ['desk-db.test.mts'],   /* the staff's one list against the stack: three sources, each answered where it lives, and nothing for a reader */
  (on('spaces') || on('sessions')) && ['huddle.test.mts'],   /* a call that needs no account: the ICE servers and where they came from, the standard's credential against a known vector, the provider a room gets, the mesh's own answers, and no vendor named anywhere */   /* the spaces against the local stack: the fill sweep, the isolation, the counters against a walk, the cursor, mentions, the edit guard, the live topic; skipped when the stack is down */   /* the spaces' arithmetic: unread as a subtraction, the cursor, the divider, mentions as tokens, what notifies, the search grammar */
  /* (funnels-analytics, marketing and dryrun-db are the funnels module's own, in its folder) */
  on('forms') && ['forms.test.mts'],
  on('forms') && ['form-agreement-db.test.mts'],   /* an agreement is recorded with the text agreed to, its fingerprint and the time, against the served function */
  on('forms') && ['forms.mjs', '--check'],
  on('forms') && c.modules.api !== false && ['forms-api.test.mts'],
  on('sessions') && c.modules.api !== false && ['scheduling-api.test.mts'],
  on('store') && c.modules.api !== false && ['storefront-api.test.mts'],
  on('support') && c.modules.api !== false && ['support-api.test.mts'],
  /* (social-publishing's own tests are in its folder; the ones that need spaces too, and the adapter's, are here) */
  /* the community as a Matrix homeserver: the translation under Node, then matrix-js-sdk — the
     library Element is built on — against the served function */
  on('spaces') && c.modules.api !== false && ['matrix-api.test.mts'],   /* the desk as Chatwoot's APIs: the shapes under Node; the Client and Application APIs, the webhooks and the snippet against the served function */   /* the store as Shopify's Storefront API: the products from the offers under Node; the official client, the cart and the handoff against the served function */   /* the sessions as cal.com's API v2: the shapes under Node; cal.js pointed at the site, the judge, the webhooks and cal.com's embed against the served function */   /* the forms as Typeform's API: the shapes under Node; the official client, the webhooks and the embed against the served function */
  c.modules.models !== false && ['models.test.mts'],
  c.modules.models !== false && ['models-check.mjs', '--check'],
  ['steps.test.mts'],
  c.deployment?.backend !== false && ['function-uploads.test.mts'],   /* every Edge Function within what Supabase's servers will bundle, measured as the CLI uploads it */
  ['content-refresh.test.mts'],
  ['social-adapter.test.mts'],
  ['social-provider-matrix.test.mts'],
  ['pipe.test.mts'],
  ['admin-fence.test.mts'],
  ['admin-classes.test.mts'],   /* every `ui-` class a component wears is one something defines: `.ui-in` is not `.ui-input`, styled nothing, and drew a white input on the dark theme in three places */
  ['tiers.test.mts'],
  on('sessions') && ['booking.test.mts'],   /* one list, two kinds of record: a provider's offering wearing a booking type's shape, so the surface and the judge can never disagree about what it is */
  ['providers-db.test.mts'],   /* what a provider may do: the cautious policy, a signed version frozen, who is owed the new one, an offering theirs and never deleted, and failing to sign stopping selling and nothing else */
  ['payouts.test.mts'],   /* what a page knows about payouts: a share of a week refused where it is written, and earned · payable · waiting · sent kept four different numbers (what is owed is payouts-db's) */
  ['people-db.test.mts'],   /* every account in one read, against the stack: the narrowings, the search, what the desk already knows about one person, and nothing at all for a reader */
  ['payouts-db.test.mts'],   /* the same arithmetic in the database: the sweep firing once however often it runs, the delay, and a refund reversing a line that has already gone */
  ['awards-db.test.mts'],   /* the event stream awards a badge when its rule is met and not before, and a client can neither award itself one nor read what the site believes about it */   /* who a booking type is for: one rule both sides of the gate ask, and a list of tiers that implies no ladder */   /* a coach reaches the admin for one thing — their own page — and the pipe refuses every other record, not merely hides it */
  ['store.test.mts'],   /* the store under the pipe: the checkout, and the rows on the local stack when it is up; the export; the push with GitHub mocked; the admin function's door */
  ['entry.test.mts'],
  ['collections.test.mts'],
  ['permissions.test.mts'],
  ['permissions-db.test.mts'],
  ['ledger.test.mts'],   /* what a payment means: who paid, which offer, what it grants — the decisions apart from the writing */   /* and the policies asked the same question as the rules, per account per table */   /* the four vocabularies under one ability, answering exactly as they did, and a site that adds, narrows and revokes */   /* the second content engine, held to the shape of the first: a relative directory, the body from the parser, an eager plain, a single that is a record */   /* cloud mode's adapter against velite: every built entry made again from its file as a row, field for field */
  on('print') && ['suppliers.test.mts'],   /* the plug-in seam: every printer wears the same shape, its statuses land in our words, and nothing outside its own file chooses one by name */
  ['interaction.test.mts'],   /* a browser that USES the site rather than only looking at it: the palette typed into, a guest’s line sent and shown, the bag opened — the class of fault a route walk cannot see, since the page renders perfectly and dies on the first keystroke. Skips loudly with no dev server. */
  ['signed-in-as.test.mts'],   /* the same kinds of person as who-can.test.mjs, but signed in through a real browser: the set of admin sections each one reaches BY ADDRESS (a missing link proves nothing about a missing lock), and one thing their role exists for actually carried out. Skips loudly with no dev server. */
  ['theme-look.test.mts'],   /* a palette is complete or it is not a palette: every colour the theme reads, against every colour each look defines. An incomplete palette does not look broken in review — it looks right on every page somebody opened and wrong on the one they did not, which is how the theme came to ship a button with its text the same colour as its background. */
  ['webhook-doors.test.mts'],   /* the doors that face the internet: every inbound webhook refuses an unsigned, wrongly signed, altered or stale body and a replayed cal.com "created" revives nothing; LiveKit's development secret signs nothing without an account; a mocked printer is not walked to shipped; and a reader who may add a recording nobody has made and may never replace one — against the functions and the storage API as they are actually served */
  ['ics.test.mts'],   /* the calendar invitation: a booking, a move, a cancellation, the escaping and the folding */
  ['typecheck.test.mts'],   /* the engine and the theme typecheck, and each config refuses a planted type error */
  ['test-coverage.test.mts'],   /* nothing untested by construction: every function named by a test, no early exit but through the helper, every claim naming a test that runs */
  ['test-stack.test.mts'],   /* where a stack test reads its stack: the run's own addresses, a skip that fails under the end-to-end run, and the one marker for a fact about the site */
  ['function-doors.test.mts'],   /* the functions nothing else called: each door refusing the wrong caller and answering the right one, against the stack */
  ['function-bodies.test.mts'],   /* every SQL function in the declaration compiles against the tables as built — the schema loads with the check off, so a body naming a column that is not there fails only when called */
  ['ownership.test.mts'],   /* an account reaches only its own records: no definer function a visitor may call goes unchecked; a profile's address is not its own to write and claims nothing until proven; another account's orders, bookings, tickets, payouts, usage and answers come back as nothing; staff within their roles; links an hour at most and only to a booking's own folder — skipped when the stack is down or OWNERSHIP_TEST=0 */
  ['roles.test.mts'],   /* roles granted only by administrators: no reader, editor or provider writes themselves a role, a class, an entitlement or a membership, an offering already on sale, or an approved comment; the last administrator always remains, even two removing each other at once — skipped when the stack is down or ROLES_TEST=0 */
  on('store') && ['checkout-tamper.test.mts'],   /* the server decides what a buyer pays: a tampered checkout read back from Stripe's test mode — price, currency, discount, class, quantity, shape and shipping all the server's — skipped without a test-mode key or CHECKOUT_TAMPER_TEST=0 */
  ['abuse-limits.test.mts'],   /* one visitor's flood refused and another still served at guest checkout, form answers, analytics intake and the support widget, counted by the address the proxy wrote; a compressed body opened only to a megabyte — skipped when the stack is down or ABUSE_LIMITS_TEST=0 */
  ['bug-reports-db.test.mts'],   /* the Bugs list never carries a replay, holds to the number asked for, and one replay is handed only to those who may see the figures (openspec: core-bug-reporting) */
  ['doors-db.test.mts'],   /* the refusals to somebody who is NEARLY allowed: a password session claiming a confirmed address, a member asking for the figures, a membership that lapsed yesterday, a forged tracking token — the boundary a change quietly moves */
  on('store') && ['money-db.test.mts'],   /* the database half of a payment arriving twice: one session is one purchase, one grant is one row, and three credits from one payment are THREE — the per-unit source id exists because a shared one folds them into one and nobody is told */
  on('store') && ['prices.test.mts'],   /* a price list is a contextual ABSOLUTE price, Medusa's model read off its source: an override always wins and may be dearer; a sale is min(sale, default) */
  on('store') && ['promotions.test.mts'],   /* and a discount is a different thing entirely — percentage or flat, off items, the order or the shipping, spread each/across/once */   /* most specific wins, not cheapest, and the base list loses every tie — both counter-intuitive, both got wrong first time */
  on('store') && ['stock.test.mts'],   /* sold out is not the same as not sold, and unknown is BUYABLE — a shop that stops selling when it cannot reach its database fails silently and in the one direction nobody notices */
  on('store') && ['promotions-db.test.mts'],   /* a budget nothing counts is a decoration: ten checkouts racing for three uses, and exactly three win */
  on('store') && ['inventory-db.test.mts'],   /* what is left, against the real database: the decrement is ONE statement, so two sessions racing for the last unit cannot both win — a read-then-write implementation passes every test but this one */
  on('store') && ['usage-db.test.mts'],   /* what was granted less what was used, against the real database: replay, exhaustion, two readers, and no client writes */
  on('store') && ['orders-db.test.mts'],   /* an order has a life: the transactions summing to the total and refused AT THE WRITE, fulfilment and payment derived from the rows rather than stored beside them, an edit that raises the version while an invoice still renders at the old one, and stock coming back on received and never on requested */
  on('store') && ['sales.test.mts'],   /* the Bestseller badge is earned, never set: no sales means no badge (the path a fresh clone takes), the count is per BOOK across its offers, and neither an old sale nor a refund is a sale */
  ['reads-db.test.mts'],   /* one read is one read: a session in three segments must move the Content page by ONE, keep the deepest point and add the seconds — figures nobody can check are worse than none, because they get acted on */
  ['twice-db.test.mts'],   /* an event arriving more than once — a retried MEETING_ENDED, a cron run a minute later, an entitlement whose week runs out: does the thing, does it again, and counts */
  ['guards-db.test.mts'],   /* what a signed-in client may change and what the database does on its own: the desk’s guard trigger column by column, one coaching thread per pair either way round, a member who cannot grant themselves a role, and every scheduled job present after a reset */
  ['unpublished.test.mts'],   /* nothing unpublished reaches the bundle, checked against the compiled output rather than against a reading of the hook that drops it — and the same record published does appear, so a filter that dropped everything would not pass */
  ['print-offers.test.mts'],   /* a book whose text is withheld is in print as its summaries alone, and not at all without a summary edition */
  ['sell-rules.test.mts'],   /* what the shop REFUSES: a cloth the book does not offer, a country outside the list, a spine past the foil, a proof gone stale — the decisions over plain data, and every one of them a refusal that renders nothing when it works */
  ['rewrites.mjs', '--check'],   /* deploy/_redirects covers the modules; the nginx template says what the file says */
  ['sites-host.test.mts'],
  ['site-repositories.test.mts'],
  ['source-cli.test.mts'],
  ['runtime-paths.test.mts'],
  ['deploy-pins.test.mts'],
  ['dev-workspace.test.mts'],
  ['e2e-slots.test.mts'],
  ['dev-directory.test.mts'],
  ['dev.test.mts'],
  ['dev-stop.test.mts'],
  ['bootstrap-env.test.mts'],
  ['workspace-root.test.mts'],
  ['site-boundary.test.mts'],
  ['claude-hooks.test.mts'],   /* the workspace's Claude Code hooks: what each refuses, and that none names anyone */
  ['cron-registration.test.mts'],   /* every scheduled job declared by a module, registered once, unscheduled when its module goes off */
  ['assets.test.mts'],   /* where a picture is kept and how its address is written, the media library's rule */
  ['rewrites.test.mts'],   /* the nginx instance in Docker against the local stack: every rewrite reaches its function, every other path the app; skipped when Docker or the stack is down */
  ['nginx.test.mts'],      /* serving with nginx: the output _redirects, the site's rules winning, and the configuration run by the official nginx image over a stand-in build; skipped when Docker is down */
  ['nginx-docker.test.mts'],   /* the image: the generated Dockerfile built for real (a stand-in npx in stage 1), no key in its layers, history or environment, PORT, a missing key naming itself, the site's own Dockerfile left alone; skipped when Docker is down */
  ['nginx-dev.test.mts'],   /* dev follows the same rules: a real Vite dev server with the rules plugin, a proxy reaching a stand-in backend, a missing file 404, a file over a rule, a redirect, the app for the rest */
  ['nginx-deploy.test.mts'],   /* the deploy's order: the site and its check before the backend, a failure stopping it, the lock for the backend step alone; the real advisory lock against the stack */
  ['content-export.test.mts'],   /* the export in two halves: the build's reads the rows and writes no row, the backend step's writes the rows and no file; against the stack */
  ['steps.mjs', '--check'],   /* every build step's needs — a package a module needs and the site has not installed */
  ['deploy-checks.mjs', '--test'],
  ['overrides.test.mts'],
  ['gate.test.mts'],   /* what of a record a reader is sent: each class's chapters, a bought book's lift, a teaser never the whole chapter */
  on('books') && ['reader-content.test.mts'],   /* the same, against the local stack: a guest, a non-member, a buyer and a member sent only their own; no visitor reads the content table; skipped when the stack is down or READER_CONTENT_TEST=0 */
  ['gated-content.test.mts'],   /* a whole build of the demo with gated fixtures publishes no gated sentence, pre-rendered pages included; slow, GATED_CONTENT_TEST=0 skips it */
  ['bundle-secrets.test.mts'],  /* a whole build of the demo with every server secret planted publishes none of them; slow, BUNDLE_SECRETS_TEST=0 skips it */
  ['usage-alert.test.mts'],   /* which usage payments raise the site-wide banner, and the pages it keeps off */
  ['assembled-tree.test.mts'],   /* the assembled supabase/ tree is generated: the step passes on a fresh checkout and a stale copy, and refuses a file neither owner declared */
  ['assembled-identical.test.mts'],   /* every file each snapshot site's backend receives, with its modules as configured and each off in turn, byte for byte against the recorded hashes (openspec: modules-as-packages) */
  ['site-modules.test.mts'],   /* the #site/* modules are files the dependency scan follows: a package only the site imports is pre-bundled at startup, not found mid-request */
  ['sections.test.mts'],   /* the landing catalogue: registry ↔ schemas, defaults valid, no one site's vocabulary, the embed patterns */
  ['media-playback.test.mts'],
  ['media-captions.test.mts'],
  ['media-durations.test.mts'],
  ['playlist-controls.test.mts'],
  ['content-hub.test.mts'],
  ['heading-face.test.mts'],   /* every heading in the site's heading face: the base rule names --fd, no kit heading rule names a face of its own */
  ['host-config.test.mts'],   /* the host's rules: the site's, each module's addresses after the build, the fallback last; Netlify's file; Render's routes and API call */
  on('memberships') && ['payment-plans-repricing.test.mts'],   /* a price change and the members already paying it, against the stack and Stripe test mode */
  ['site-nav.test.mts'],   /* who the community link is for: shown to a visitor when there is a room to walk into, a word while it is a way in */
  ['icons.mjs', '--check'],   /* every glyph a page names is one something can draw: an unknown name used to be skipped in silence and drew a hole */
  ['yaml-keep.test.mts'],   /* a save keeps the file's own comments, and moves no line it did not change — over every self-documenting record this grammar writes */
  ['strings.test.mts'],
  ['admissions.test.mts'],   /* what comes before an offer's checkout: the before block and its refusals, and the admission audience (openspec: applications-and-intro-calls) */
  on('store') && on('sessions') && on('forms') && ['admissions-db.test.mts'],   /* the same against the stack: applying, the queue, the decisions and their emails, a required call held or not a fit, the deadline, paying, and checkout refusing everybody else */
  ['images.test.mts'],   /* the image sources as a class: a source with no key is absent, the key stays server-side, and what is chosen lands in the library — plus Unsplash's licence conditions as code */
  ['variants.test.mts'],   /* options in, variants out — and a two-way proof over every book in print that its own cart lines, skus and refusals come out unchanged */
  ['store-kinds.test.mts'],   /* the seam a kind of thing reaches the store through: two slots and an opaque record, driven by a fixture kind for something the kit does not sell */
  ['offer-once.test.mts'], ['offer-once-checkout.test.mts'],   /* an offer bought once per person: the rule, and the checkout that refuses a second */
  on('memberships') && ['payment-plans-checkout.test.mts'],   /* a payment plan bought through the checkout */
  ['store-separation.test.mts'],   /* and the store names no kind of thing — both ways, so deleting print's vocabulary fails too */
  ['destructive.test.mts'],
  ['schema.test.mts'],   /* the declaration's loop on a database of its own; skipped when Docker is down or SCHEMA_TEST=0 */
  ['modules-off-db.test.mts'],   /* every module off in turn, assembled and applied to a database of its own; the data kept, then dropped */
  ['policies.test.mts'],   /* who may read what, on the local stack's seed: an administrator every order and booking, a reader their own; skipped when the stack is down or POLICY_TEST=0 */
  fs.existsSync(path.join(WORKSPACE_ROOT, 'sites', 'docs', 'content', 'docs')) && ['docs-check.mts'],   /* the docs agree with the code (the reference pages exactly; every page's sources exist) */
].filter((t): t is string[] => Array.isArray(t))

/*
 * WHICH CHECKS NEED A STACK — read from each one's own source rather than kept as a list: a test that asks
 * for a stack's address needs one, and a new one is classified the moment it is written. Those run in the
 * end-to-end run (build/e2e.mjs → `test.mjs --e2e`), on a stack built for it from the site's files, where
 * a skip is a failure. `npm test` still runs them for the parts that need nothing, and says plainly at the
 * end that their stack parts are the other run's.
 */
/* a stack test is one that takes its stack from build/test-stack.mjs — the import is the mark, and test-coverage.test.mjs
   fails any test that reaches a stack without it (a pattern guessed from the source let fifteen tests drop out of the run) */
const STACK_SOURCE = /from '\.\/test-stack\.mjs'|supabaseUrl\(\)|localStack\(\)/
const needsStack = (file: fs.PathOrFileDescriptor) => { try { return STACK_SOURCE.test(fs.readFileSync(file, 'utf8')) } catch { return false } }
const E2E = process.argv.includes('--e2e')
/* the checks that make databases of their own, which only the end-to-end run's Docker should be asked for */
const E2E_ALSO = ['db-types.test.mts', 'schema.test.mts', 'modules-off-db.test.mts', 'cloud-lane.test.mts', 'stripe-testmode.integration.mts', 'stripe-usage-recovery.integration.mts']

if (E2E) {
  /* every stack check this site's modules switch on, the site's own among them; each runs whatever came before */
  const kit = KIT_TESTS.filter(([f]) => needsStack(KIT(f)) || E2E_ALSO.includes(f)).map(([f, ...a]) => [`kit: ${f}`, KIT(f), a])
  const own = ((c.build && c.build.tests) || []).filter((t: string) => needsStack(path.resolve(ROOT, t))).map((t: string) => [`site: ${t}`, path.resolve(ROOT, t), []])
  const cloud = [['lane: cloud', KIT('cloud-lane.test.mts'), []]]
  const failed = []
  /* THE FUNCTIONS ANSWERING before each test: a test that writes into the functions tree (webhooks.json, a step's
     data) makes the runtime reload, and the next test's first calls met a 502 — a failure of the order, not the code */
  const FUNCTIONS = process.env.PLATFORMKIT_TEST_FUNCTIONS_URL || ''
  const settled = async () => {
    if (!FUNCTIONS) return
    for (let i = 0; i < 60; i++) {
      try { const r = await fetch(FUNCTIONS + '/cal-webhook', { method: 'OPTIONS', signal: AbortSignal.timeout(5000) }); if (r.status !== 502 && r.status !== 503) return } catch { /* reloading */ }
      await new Promise((r) => setTimeout(r, 1000))
    }
  }
  for (const [label, file, a] of [...kit, ...own, ...cloud]) {
    console.log(`\n▸ ${label}`)
    await settled()
    const r = spawnSync(process.execPath, [file, ...a], { cwd: ROOT, env: process.env, encoding: 'utf8', maxBuffer: 1 << 28 })
    const out = (r.stdout || '') + (r.stderr || '')
    process.stdout.write(out)
    /* a check that could not run is not a check that passed */
    /* the one accepted stand-down is a fact about the site (test-stack.mjs notHere: 'not on this site'); everything else that did not run is a failure */
    /* node:test's own summary ("# skipped 0") counts only when it counts something */
    const skipped = out.split('\n').filter((l) => !/not on this site/i.test(l) && !/^#\s*skipped\s+0\s*$/.test(l.trim()) && /\b(skipped|NOT covered|NOT RUN|not looked at|not served|is not up|could not run)\b/i.test(l))
    if (r.status !== 0) { failed.push(label); console.log(`✗ ${label} failed`) }
    else if (skipped.length) { failed.push(label); console.log(`✗ ${label} could not run in full — ${skipped.slice(0, 3).map((l) => l.trim()).join(' | ').slice(0, 300)}`) }
  }
  console.log(failed.length ? `\n✖ ${failed.length} of ${kit.length + own.length + 1} end-to-end check(s) failed or could not run` : `\n✔ every end-to-end check passed (${kit.length + own.length + 1})`)
  process.exit(failed.length ? 1 : 0)
}

/*
 * EVERY CHECK RUNS, AND EVERY FAILURE IS LISTED AT THE END. A run that stopped at its first failure showed one at a
 * time: each fix revealed the next, and eleven failures sat queued behind one another for a week, four of them real
 * bugs. `--bail` stops at the first, for someone fixing one thing.
 */
const BAIL = process.argv.includes('--bail')
const lost: any = []
const run = (label: string, cmd: string, args: any[]|readonly string[]) => {
  console.log(`\n▸ ${label}`)
  const r = spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit', env: process.env })
  if (r.status !== 0) {
    console.error(`\n✗ ${label} failed`)
    lost.push(label)
    if (BAIL) process.exit(r.status || 1)
  }
}
console.log('\n══ lane: git — a checkout with a backend ══')
/* the schema check makes and breaks a database of its own in Docker: the end-to-end run's, not this one's */
for (const [f, ...args] of KIT_TESTS.filter(([f]) => f !== 'schema.test.mts' && f !== 'modules-off-db.test.mts')) run(`kit: ${f}${args.length ? ' ' + args.join(' ') : ''}`, process.execPath, [KIT(f), ...args])
for (const t of (c.build && c.build.tests) || []) run(`site: ${t}`, process.execPath, [path.resolve(ROOT, t)])
/* the adapters' Deno tests, run as Deno runs them (the functions are Deno's); test-coverage holds that every one is listed here */
export const DENO_TESTS = [
  'stripe-payment-provider.test.ts',
  'hyperswitch-payment-provider-adapter.test.ts',
  '../supabase/functions/_shared/social/social-branding.test.mts',
]
for (const t of DENO_TESTS) run(`kit: ${t} (deno)`, 'deno', ['test', '--no-lock', '--node-modules-dir=false', '-A', KIT(t)])
/* the specs, where a site keeps them */
if (fs.existsSync(path.join(WORKSPACE_ROOT, 'openspec'))) run('openspec validate', 'npx', ['openspec', 'validate', '--all', '--strict'])

/*
 * THE OTHER TWO SHAPES, RUN AS THEIR OWN LANES.
 *
 * Everything above is one shape — a checkout with a backend — and it passed green the whole time
 * the static shape could not be deployed at all. A suite that only ever exercises the arrangement
 * the developer happens to be sitting in is a suite that reports on one third of the product.
 *
 * These only run where the fixtures are (the kit's own repository); a site that installed the kit
 * has its own shape and no business building ours. A lane that is skipped SAYS SO at the end of the
 * run rather than passing quietly, which is the whole difference between a skip and a lie.
 */
const skipped = []
if (fs.existsSync(siteFile(path.join(ROOT, 'sites', 'docs')))) {
  if (process.env.PLATFORMKIT_SKIP_STATIC_LANE === '1') skipped.push('static — PLATFORMKIT_SKIP_STATIC_LANE=1, so a site with no backend was not built or walked')
  else { console.log('\n══ lane: static — a site with no backend, built and walked ══'); run('lane: static', process.execPath, [KIT('static-site.test.mts')]) }
}

if (process.env.PLATFORMKIT_SKIP_CLOUD_LANE === '1') skipped.push('cloud — PLATFORMKIT_SKIP_CLOUD_LANE=1, so the publish cycle over rows was not exercised')
else { console.log('\n══ lane: cloud — content in rows, nothing that rebuilds ══'); run('lane: cloud', process.execPath, [KIT('cloud-lane.test.mts')]) }

if (skipped.length) {
  console.log('\n⚠ ' + skipped.length + ' lane(s) skipped — these shapes are NOT covered by this run:')
  for (const s of skipped) console.log('   ' + s)
}
if (lost.length) {
  console.log(`\n✖ ${lost.length} check(s) failed:`)
  for (const l of lost) console.log('   ' + l)
  process.exit(1)
}
{
  const stackChecks = KIT_TESTS.filter(([f]) => needsStack(KIT(f)) || E2E_ALSO.includes(f)).map(([f]) => f)
  console.log(`\n✔ every check passed — ${stackChecks.length} of them need a stack, and their stack parts are NOT covered here: they run under \`platformkit test --e2e\` (${stackChecks.join(', ')})`)
}
