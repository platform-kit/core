---

scope: analytics
---

## page

### head

title: Analytics
subtitle: Traffic, engagement and revenue.
range: Last {days} days
refresh: Refresh
loading: Loading…
empty: Nothing recorded in this window yet.
signin-heading: Administrators only
signin-subtitle: The analytics dashboard is for administrators. Sign in with an admin account to open it.
signin-cta: Sign in
denied-heading: Not an administrator
denied-subtitle: This account isn't an administrator. If it should be, an admin can grant the role.
desk-signin-heading: Sign in to open the desk
desk-signin-subtitle: The desk is for the team.
desk-denied-heading: For the team only
desk-denied-subtitle: This account is not on the staff. If it should be, an administrator can grant the role.
error-heading: Couldn't load analytics
error-subtitle: Something went wrong reading the numbers. Try again in a moment.
vs-previous: vs the previous {days} days
now: {n} on the site now
now-none: nobody on the site right now
audience-all: Everyone
audience-guest: Guests
audience-user: Signed in
audience-member: Members
audience-line: {audience} only
vs-short: vs before
no-previous: no earlier window
chart-label: How to draw the days
chart-bars: Bars
chart-line: Line
export: Download CSV

### tabs

overview: Overview
acquisition: Acquisition
audience: Audience
content: Content & answers
content-only: Content
commerce: Commerce
events: Events
bugs: Bugs
experiments: Experiments
explore: Explore
usage: Usage

### filters

source: Source
this-site: This site
clear: Clear filters
filtered: filtered by
channel: Channel
ref: Referrer
campaign: Campaign
entry: Landing page
device: Device
browser: Browser
os: System
country: Country
lang: Language
remove: Remove this filter
click-help: click a row to filter everything by it

## cards

### kpi

visitors: Visitors
pageviews: Page views
sessions: Sessions
views-per-visit: Views per visit
users: Signed in
signups: New accounts
content: Content opened
revenue: Revenue
purchases: Purchases
aov: Average order
rounds: Rounds finished
answers: Answers given
members: Active members
mrr: Monthly recurring
new-members: New members
churned: Cancelled
ending: Ending at period end
bounce: Bounce rate
pages-per-session: Pages per session
session-length: Average session
new-visitors: New visitors
returning: Returning
add-to-cart: Added to bag
checkouts: Checkouts started
store-conversion: Store conversion
ctr: Click-through
goals: Goals
goals-subtitle: what the visits turned into — each with its rate per 100 visitors
goal-signups: Sign-ups
goal-purchases: Purchases
goal-subscriptions: Memberships
goal-leads: Form leads
goal-applications: Applications
goal-bookings: Bookings
goal-rate: per 100 visitors
goal-credited: {n} in a session on record
joined: Joined
lapsed: Lapsed
free: Free accounts
members-line: members a day
brought-by-content: What they read before joining
brought-by-channel: The channel they joined by
by-plan: By plan
goal-value: value

## sections

### heads

traffic: Traffic
traffic-subtitle: Visitors, page views and sessions, day by day.
quality: Session quality
acquisition: Where sessions come from
entry: Where they land
top: Most-viewed pages
engagement: Most-engaging pages
topics: Topic demand
ctas: Ads
commerce: Store
funnel: Bag → checkout → purchase
products: Top products
converting: Highest-converting pages
membership: Membership
diagnostic: The forms
tests: Tests taken
types: People by personality type
experiments: Experiments
views: views
seconds: avg
impressions: shown
clicks: clicked
ctr: CTR
rounds: rounds
answers: answers
readers: readers
sessions: sessions
direct: (direct)
no-sales: Nothing sold in this window yet.
no-members: No membership activity in this window yet.
show-all: Show all
show-less: Show less
no-rows: Nothing yet

## acquisition

### ui

title: Acquisition
subtitle: who came, by which channel, and which channel converts
channels: Channels
channel: Channel
channel-direct: Direct
channel-search: Search
channel-social: Social
channel-email: Email
channel-ai: AI
channel-referral: Referral
channel-paid: Paid
channel-unknown: Unknown
visitors: Visitors
sessions: Sessions
bounce: Bounce
length: Length
signups: Sign-ups
rate: Rate
rate-help: sign-ups per 100 visitors
revenue: Revenue
referrers: Referrers
referrers-subtitle: the sites people came from, under their channel
campaigns: Campaigns
campaigns-subtitle: visits by their UTM tags — source, medium, campaign
no-campaigns: No tagged link has landed in this window.
source: Source
medium: Medium
campaign: Campaign
entry: Where they land
entry-subtitle: the first page of a session, with its bounce and the sign-ups it began
exit: Where they leave
exit-subtitle: the last page of a session, and its share of all exits
bounces: bounced
share: of exits
no-rows: Nothing yet

## audience

### ui

title: Audience
subtitle: who they are — as their browsers say it, and nothing more
new: New
returning: Returning
new-returning: New and returning visitors
new-help: a browser seen for the first time in the window
devices: Devices
browsers: Browsers
systems: Systems
zones: Time zones
zones-note: as their clocks say it
countries: Countries
countries-note: as the host reports them; unknown where it does not
retention: Retention
retention-subtitle: of the browsers first seen each week, the share back in each week since
cohort: First seen
size: Browsers
week: Week {n}
no-retention: Not enough weeks yet.
languages: Languages
who: Who
who-guest: Guests
who-user: Signed in
who-member: Members
hours: When they come
hours-subtitle: sessions by hour of the day and day of the week, in your zone
device-phone: Phone
device-tablet: Tablet
device-desktop: Desktop
device-unknown: Unknown
browser-chrome: Chrome
browser-safari: Safari
browser-firefox: Firefox
browser-edge: Edge
browser-samsung: Samsung
browser-opera: Opera
browser-other: Other
browser-unknown: Unknown
os-ios: iOS
os-android: Android
os-mac: macOS
os-windows: Windows
os-linux: Linux
os-chromeos: ChromeOS
os-other: Other
os-unknown: Unknown
no-rows: Nothing yet

## events

### ui

title: Events
subtitle: every event the site or its sources sent in this window — yours by their label, the rest by their name
event: Event
count: Count
people: People
sessions: Sessions
per-session: per session
change: Change
goal: Goal
registered: Registered
other: As sent
open: Open
close: Close
series: Over time
series-subtitle: how often a day, and by how many people
channels: By channel
properties: Top values
properties-subtitle: the first properties the event carries, each with its most frequent values
no-properties: This event carries no properties.
none: No event was sent in this window.

## bugs

### ui

title: Bug reports
subtitle: ranked by how often they hit in this window
issue: Issue
route: Function / route
hits: Hits
status: Status
last-seen: Last seen
details: Report details
source: Source
first-seen: First seen
total-hits: Total hits
build-id: Build ID
kit-version: Kit version
site-version: Site version
commit: Commit
stack: Stack trace
no-stack: No stack trace was captured for this report.
trail: Playback trail
no-trail: No playback trail was captured for this report.
replay: Visual replay
no-replay: No visual replay was captured for this report.
load-replay: Load replay
replay-fault: Could not load the replay.
none: No bug reports in this range.
fault: Could not load bug reports.
source-edge: Server/edge
source-browser: Browser
source-manual: Manual report

## heatmaps

### ui

title: Heatmaps
subtitle: where people click on each page
none: No clicks recorded in this window.
fault: Could not load heatmaps.
cloud: Heatmaps are not available for this site yet.
version: Page version
nocopy: This version has no saved copy. Choose another version to see its clicks.
unmatched: clicks not shown
unplaced: views not shown
map: Map
clicks: Clicks
scroll: Scroll
device: Device
variant: Variant
desktop: Desktop
tablet: Tablet
phone: Phone
clickcount: clicks
views: views

## experiments

### ui

variant: Variant
exposures: Visitors
conversions: Conversions
rate: Rate
lift: Lift
started: Started
ends: Ends
status-running: Running
status-ended: Ended
status-paused: Paused
kind-page: Pages
kind-ad: Ads
leader: Leading
winner: Winner
none: No experiments have been seen yet.
goal: Goal

## explore

### ui

title: Explore
subtitle: Any metric, any window, on one chart.
metrics: Metrics
range: Window
granularity: By
day: Day
week: Week
smooth: Smooth
cumulative: Cumulative
compare: Compare with the previous window
previous: previous
custom-days: days
empty: Pick at least one metric.
channel: Channel
any-channel: Every channel
source: Source

## tests

### names

personality: Personality Type
diagnostics: Progress
blockages: Blockages

## metrics

### names

visitors: Visitors
pageviews: Page views
sessions: Sessions
users: Signed in
content-views: Content opened
cta-impressions: Ads shown
cta-clicks: Ads clicked
add-to-cart: Added to bag
checkouts: Checkouts started
exposures: Experiment exposures
signups: New accounts
purchases: Purchases
revenue: Revenue
rounds: Rounds finished
answers: Answers given
new-members: New members
find-starts: Started
find-results: Finished

## content

### head

title: Content analytics
subtitle: How your content performs.
empty: No piece has been read in this window yet — the numbers appear as people read.

### kpi

views: Views
readers: Readers
engaged: Engaged minutes
time: Time on a piece
finish: Read to the end
recirculation: Went on reading
recirculation-help: the share of views that led to another piece
items: Pieces read
signed-in: Signed in

### sections

over-time: Reading over time
reading-now: Reading now
reading-now-subtitle: the pieces with a reader in the last five minutes
reading-now-none: Nobody is reading right now.
evergreen: Evergreen
evergreen-subtitle: past their first month and still among the most read
authors: By author
authors-subtitle: every piece with an author, added up
channels: Where the reading came from
channels-subtitle: the channel of the session, from the referrer and the tags
over-time-subtitle: Views a day, with the same days before them in grey.
what: What people read
what-subtitle: Every piece read in the window: how many times, by how many, for how long, how far.
search: Find a piece
all-kinds: All
rising: Rising
rising-subtitle: The pieces gaining most on the window before.
fading: Fading
fading-subtitle: The pieces losing most on the window before.
topics: By topic
tags: By tag
depth: How far people read
depth-subtitle: Where a read ended, as a share of the piece.
referrers: Where visitors came from
kinds: By kind
none: Nothing here yet.
show-all: Show all
show-less: Show less
views: views
readers: readers
vs: vs before
time-short: avg
depth-short: depth
q1: left early
q2: a quarter in
q3: half way
q4: to the end
prev: before
prev-series: The days before
quiet: Nothing in this window yet.
topics-subtitle: Views by the topics the pieces are filed under.
tags-subtitle: Views by the tags the pieces carry.
referrers-subtitle: The sites visitors arrived from, host by host.

### tabs

overview: Overview
conversions: Conversions
pieces: Pieces
authors: Authors
topics: Topics & tags
readers: Visitors
find: Find your book
site: This site

### conversions

title: What the content led to
subtitle: The pieces a person read last, in the week before they signed up, subscribed or bought — most conversions first.
how: A conversion is credited to the last piece the person opened in the seven days before it (last touch). A sign-up, subscription or purchase with no piece before it is not content's and is counted only in the totals.
signups: Sign-ups
subscriptions: Subscriptions
purchases: Purchases
revenue: Revenue
all: Conversions
rate: Per 100 visitors
of: of {n} in all
none: Nothing converted after a read in this window.

### kinds

article: Article
book: Book
wiki: Wiki
docs: Docs
product: Product
collection: Collection
entry: Entry
page: Page

### columns

piece: Piece
author: Author
views: Views
readers: Visitors
engaged: Engaged
engaged-unit: min
time: Time
depth: Depth
recirculation: Went on
change: Change
open: Open
export: Download CSV

### piece

back: Content analytics
subtitle: one piece — who read it, from where, how far, and what it led to
since-published: views a day since it was published
series: Views a day
from: Where they came from
from-subtitle: the channels of the sessions that opened it, then the sites
channels: Channels
referrers: Referrers
devices: Devices
new-returning: New and returning visitors
new: New
returning: Returning
ended: Where reads ended
ended-subtitle: how far down the page each read reached, in tenths
next: What they read next
next-subtitle: the piece opened after this one in the same session
led-to: What it led to
led-to-subtitle: credited to this piece as the last one read in the seven days before
signups: Sign-ups
subscriptions: Memberships
purchases: Purchases
revenue: Revenue
by-channel: by the channel they arrived by
none: No one has read this piece in this window.
none-next: No one went on to another piece.
none-led: Nothing yet.
visitors: Visitors
published: Published {date}
first-seen: First read {date}

## find

### ui

title: Find your book
subtitle: The library's recommendation round — what people wrote, what they said they were looking for, and which books they were given and opened.
starts: Started
results: Finished
completion: Completion
opened: Went on to a book
books: Books recommended
recommended: given
first: first
opened-short: opened
looking: What they are looking for
choice-theory: Theory
choice-technique: Technique
choice-encouragement: Encouragement
choice-other: Something else
choice-none: Not answered
pace: Speed or depth
pace-short: Speed — short reads
pace-long: Depth — long reads
pace-either: Either
pace-col: Reads
answers: The words they use
answers-subtitle: The five words that come up most in each sentence, in their own words.
when: When
problem: The problem they would solve
frustration: What has frustrated them
looking-col: Looking for
given: Given
guest: guest
no-answers: Nobody has finished the round in this range yet.

## support

### ui

title: Support chat
subtitle: The prompts the chat shows — the desk's default, and the ones a funnel pops up — what people pick, and how many go on to write.
shown: Prompts shown
chosen: Choices picked
started: Conversations begun
people: People
prompts: By prompt
teased: as a pop-up
default-label: the desk's default
choices: What they pick
none: No one has picked anything in this range yet.
own: Started on their own
gone: A prompt since taken down

## funnels

### ui

page-title: Funnel analytics
subtitle: How your campaigns perform.
subtitle-one: The funnel drawn as a funnel — each email against the one before, who waits between them, and what came of it.
subtitle-blast: One email, sent once — who opened it, what they clicked, and what came of it.
journey-subtitle-blast: everyone sent it in this window
journey-subtitle-chat: each prompt — how often it was shown, what people picked, how many wrote back
subtitle-chat: A funnel of chat prompts alone — what it showed, what people picked, and how many wrote back.
none-chat: Its prompts have not been shown in this window.
back: Funnels
edit: Edit
open: Open
kind-funnel: Funnel
kind-blast: Blast
steps: {n} steps
steps-one: 1 step
sent: Sent
opened: Open rate
clicked: Click rate
unsubscribed: Unsubscribed
goal: Goal reached
conversions: Conversions
revenue: Revenue
entered: Entered
active: In it now
completed: Completed
of-entered: of everyone who entered
of-sent: of sent
prompt-line: {n} shown · {m} threads begun
reachable: {n} people reachable · {m} opted out
last: Last send
last-none: nothing sent yet
sent-on: Sent {when}
over-time: Over time
over-time-subtitle: emails sent, opened and clicked a day
over-time-subtitle-one: entered, sent, opened and clicked a day
journey: The journey
journey-subtitle: the people who entered in this window, email by email — each against the step before; between them, who is waiting, held or gone, as things stand now
reached: Sent
opened-n: Opened
clicked-n: Clicked
goal-n: Reached the goal
unsub-n: Unsubscribed
of-previous: of the step before
of-first: of the first
waiting: Waiting for the next
held: Held
held-help: due, but not sent — the cooldown, or no longer in the audience
left: Left the audience
done: Completed
now: now
step: Step {n}
email: Email
chat: Chat prompt
shown: Shown
teased: as a pop-up
picked: Picked
begun: Threads begun
people: People
choices: What they pick
no-choices: No one has picked anything in this range yet.
detail: Open
detail-close: Close
links: What they clicked
links-subtitle: by destination
destination: Destination
clicks: Clicks
people-col: People
no-links: Nothing was clicked in this window.
hours: When it is opened
hours-subtitle: opens by hour of the day and day of the week, in your zone
to-open: Median time to open
to-open-unit: hours after the send
devices: Where it is read
phone: on a phone
desktop: on a desktop
versions: By version
versions-subtitle: the step was edited while it was going out; each edition on its own
version: Version
first-sent: First sent
opens-note: Opens are overcounted by mail clients that fetch images ahead; clicks are the truer number.
none: Nothing was sent in this window.
none-funnel: This funnel has not sent anything yet.
none-blast: This blast has not been sent yet.
funnels: Funnels
blasts: Blasts
no-funnels: No funnel yet.
no-blasts: No blast yet.
no-goal: no goal set
in-window: in the window
days-short: {n}d

## forms

### ui

title: Forms
page-title: Form analytics
subtitle: How your forms perform.
subtitle-one: How this form is doing — who started, who finished, where the rest stopped, and what everyone answered.
back: All forms
open: See the results
started: Started
finished: Finished
completion: Completion
time: Time to complete
passed: Passed
last: Last response
last-none: No response yet
none: No response in this range yet.
none-form: No one has started this form in this range.
over-time: Started and finished
over-time-subtitle: Responses a day: everyone who began, and those who reached the end.
dropoff: Where people drop off
dropoff-subtitle: How many reached each step, and how many left at it.
slide: Step {n}
reached: reached
left: left here
answers: Answers, question by question
answers-subtitle: Every question in the form's order — a choice's spread, a scale's average, a text counted and read in Responses.
answered: {n} answered
of-reached: of {n} who got here
free: Written answers are counted here and read in Responses.
responses: Open Responses
average: average
kind-text: text
kind-email: email
kind-choice: choice
kind-scale: scale
kind-number: number
kind-date: date
kind-file: file
kind-boolean: yes / no

## usage

### page

title: Usage billing
subtitle: Provider costs, customer unit prices and Stripe usage awaiting reconciliation.
inference-heading: Inference attempts · last 30 days
inference-copy: Provider spend is shown separately from customer charges. Estimated attempts are marked for review.
no-inference: No inference attempts were recorded in this period.
operation: Operation
markup: Markup
customer-cost: Customer cost
customer-units: Customer units
retail-value: Retail value
measurement: Measurement
estimated: Estimated
measured: Measured
site: Site-funded
reader: Reader-funded
no-offer: No usage offer
not-applicable: Not applicable
refresh: Refresh
loading: Loading usage records…
error: Unable to load usage records.
recent-heading: Recent measured usage · last 30 days
no-usage: No billable usage was recorded in this period.
offer: Offer
unit: Unit
events: Calls
provider-cost: Provider cost
measured-unit-cost: Measured cost per unit
customer-unit-price: Customer price per unit
unknown: Not available
below-cost: Price is below measured provider cost
unresolved-heading: Stripe reports needing attention
unresolved-copy: Pending reports are retried only while the provider guarantees identifier deduplication. Expired reports need manual reconciliation.
no-unresolved: No usage reports need attention.
retry-safe: Retry safe reports
retrying: Retrying…
pending: Pending
expired: Expired · reconcile manually
