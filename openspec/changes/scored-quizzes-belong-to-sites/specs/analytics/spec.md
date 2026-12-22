## MODIFIED Requirements

### Requirement: The dashboards summarise, never list

`admin_series`, `admin_content`, `admin_support`, `admin_forms`, `admin_funnels`, `admin_funnel`, `admin_now`, `admin_piece`, `admin_members` and the experiment reads SHALL return counts, shares and top-N words — never a table of every answer or every person; `email_audience_count` is a number. The dashboard SHALL report only what the site has on — the store's numbers with the store module, membership's with memberships, the funnels' with the funnels module — every tile against the window before, a section with nothing in the window saying so in one line rather than a grid of zeros, and a page's engagement as the average of its measured reads (`content_read` seconds), never a guess from the gap to the next page.

The dashboard SHALL lead with **visitors** (distinct browsers), views, sessions, views per visit, bounce rate and session length, and with the site's **goals** — sign-ups, and with their modules purchases and memberships — each as a count and a rate per hundred visitors, against the window before; its head SHALL say how many are on the site now (a browser with an event in the last five minutes). It SHALL be tabs, one shown at a time and remembered per browser: **Overview** (the headline, the traffic a day); **Acquisition** (the **channels** — Direct, Search, Social, Email, AI, Referral, told from the referrer and the UTM tags by one rule — each with visitors, sessions, bounce, sign-ups and their rate; the referrers under them; the campaigns by UTM source, medium and campaign; the entry pages with bounce and sign-ups; the exit pages); **Audience** (new against returning visitors, devices, browsers, systems, time zones, languages, the hours they come as hour by day of the week, and how many were guests, signed in, members); **Content** (the most viewed pages, the most engaging, topic demand, and the panels a site adds there); **Commerce** (the store; the membership as a business — members free and paid, joined and lapsed in the window, monthly recurring revenue, a series of members a day, the content and the channels that brought them; the ads); **Experiments**; **Explore**. Beside the range, an **audience filter** — Everyone · Guests · Signed in · Members — SHALL narrow every number on the dashboard and on Content analytics to that audience (a member: an account with a live subscription at the time of reading). Countries SHALL be shown only as the host reports them (the door's geo header) — *unknown* where it does not — beside the time zones. Every row of Acquisition and Audience SHALL be a **filter**: a channel, a referrer, a campaign, an entry page, a device, browser, system, country or language clicked becomes a chip beside the range, every number on the dashboard and on Content analytics narrows to the chips together, and a chip clears. A **Source** filter — This site · each registered source — SHALL narrow the dashboard to one source's events; Content analytics is this site's alone. Audience SHALL show **Retention**: the browsers first seen in each of the last eight weeks, and of them the share seen again in each later week, as a grid. An **Events** tab SHALL list every event name sent in the window — a registered event by its label, another by its name — with its count, people, count per session, a series a day, the channels it came by, and its top property values; a registered **goal** SHALL stand with sign-ups, purchases and memberships on the Overview (count, rate per hundred visitors, against the window before) and per channel on Acquisition, and every registered event SHALL be a metric in Explore, which SHALL also draw for one channel or one source. A **bounce** SHALL be a session of one page view that lasted under ten seconds.

A site SHALL be able to add panels of its own to Content analytics (a tab of its own where the panel has a label) and to the dashboard's Content tab, handed the window and the audience, and daily figures of its own to Explore, read from its `site_series` function.

#### Scenario: the dashboard's tabs

- **WHEN** Dashboard → Analytics opens
- **THEN** the tab row reads Overview · Acquisition · Audience · Content · Commerce · Experiments · Explore, one view at a time, the last chosen one remembered on the next visit

Verified by: `build/interaction.test.mts` — a tab that is not the first is chosen, the admin is left and re-entered, and that tab must still be the one marked; picking the first would pass by landing on the default

#### Scenario: a channel that converts

- **WHEN** the seed holds sessions that arrived from a search engine, from a social site, direct, from a tagged email link and from another site, some of which signed up in the session
- **THEN** Acquisition lists the six channels with each one's visitors, sessions, bounce, sign-ups and rate, the referrers grouped under their channel, the email campaign under Campaigns; the sessions across channels sum to the Overview's sessions and the sign-ups across channels to the sign-ups credited to a session (a sign-up made with no session on record is in the count and under no channel; a browser that came by two channels is a visitor in each)

Verified by: `analytics.test.mts`, the channel rule on fixed referrers and tags; `admin_kpis` over the seed compared with the rows in the same test

#### Scenario: the audience filter

- **WHEN** the filter is set to Members
- **THEN** every tile, series and list on the dashboard and on Content analytics counts only sessions and reads of accounts with a live subscription, and the range line says so

Verified by: the same test calling the reads with each audience and checking the sums partition Everyone; the page screenshotted with Members on

#### Scenario: right now

- **WHEN** two browsers have written an event in the last five minutes
- **THEN** the head says 2 on the site now, and Content analytics' Reading now strip names the pieces they are on

Verified by: `admin_now` in the kit test with rows written just before; the strip screenshotted

#### Scenario: click to filter

- **WHEN** Search is clicked on Acquisition and then Phone on Audience
- **THEN** two chips stand beside the range, every tile, list and series on the dashboard and on Content analytics counts sessions that came by search on a phone, the Acquisition table's sessions sum to the Overview's, and clearing the chips restores the whole

Verified by: `analytics.test.mts` (`admin_kpis` with filters partitioning the unfiltered sessions); the chips screenshotted

#### Scenario: a site's own goal

- **WHEN** the demo's config registers `{ key: 'newsletter_signup', label: 'Newsletter sign-up', goal: true }` and the seed carries such events
- **THEN** the Overview's goals row shows *Newsletter sign-up* with its count and rate, Acquisition's table has its column, the Events tab lists it by its label, and Explore offers it as a metric

Verified by: the demo screenshotted; `analytics.test.mts` reading `admin_kpis` with the registered goals passed in

#### Scenario: retention

- **WHEN** the seed holds browsers first seen over eight weeks, some back in later weeks
- **THEN** the grid's first column is each week's cohort size and each later cell the share seen again, recomputed from the rows in the test

Verified by: `analytics.test.mts` (`admin_retention` against the rows); the grid screenshotted

#### Scenario: the Support chat section

- **WHEN** a funnel with a chat step opens on Engagement → Analytics
- **THEN** its step shows prompts shown, picked, begun and per choice its count — no thread text — and Content analytics has no Support chat tab

Verified by: the admin locally, both pages screenshotted (no pinned test)

#### Scenario: a site's own panel and figure

- **WHEN** a site registers a dashboard panel and a metric whose figures its `site_series` returns
- **THEN** the panel shows on the Content tab with the window and audience the dashboard is showing, and Explore offers the metric by its label; a site that registers neither shows neither

Verified by: the site's own admin screenshotted; `admin_series` joining `site_series` by key in the kit's schema test
