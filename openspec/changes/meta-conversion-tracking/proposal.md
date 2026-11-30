# Proposal

## Why

Meta never learns which ad viewers later signed up, applied, booked or paid, so it optimises only for likes and reach, and the site can't see what a promotion brought in. The standard fix is the Meta Pixel plus the Conversions API.

## What Changes

- **The site records conversions first.** Sign-ups, lead forms sent (a form marked as one, such as a contact form), applications, bookings, purchases and subscriptions each become one event in the site's analytics. The owning module writes it; each is a dashboard goal.
- **The Conversions API sends them to Meta** from the server, once per record and with a stable event id. It includes the hashed email and the Meta browser ids captured with consent.
- **The Pixel loads only with consent**, for page views.
- **Consent by region.** EU and UK visitors see a banner, and nothing loads until they accept. Other visitors get a footer opt-out link, and a browser's Global Privacy Control signal counts as opting out.
- **Paid ads gains a Tracking tab** (copy below). Each promotion shows the leads, applications and purchases Meta attributes to it. It can aim at website conversions where the network supports that.

### Reader-facing copy

The banner (opt-in regions), two equal choices:

> We'd like to use Meta's cookies to measure our ads and show them to people who might be interested. Nothing is shared unless you agree.
> **Accept** · **Decline** · Privacy policy

The footer link elsewhere, and its page:

> Do not share my personal information

> We won't share what you do on this site with advertising partners such as Meta. This applies to this browser.
> **Don't share** · **Share again**

The admin Tracking tab:

> **Tracking**: Send sign-ups, applications, bookings and purchases to Meta so your ads can be measured and improved.
> Pixel ID · Conversions API access token (saved, never shown again) · Test event code (from Events Manager → Test events; leave empty normally)
> Events to send: Sign-ups · Form leads · Applications · Bookings · Purchases · Subscriptions
> Sent in the last 7 days: {n} · Failed: {n} · Last error: {message}

## Non-goals

- Other networks' pixels (they can reuse the consent choice).
- A consent-management platform or per-purpose toggles.

## Review focus

- The by-region consent default and the GPC handling, for a California business with EU visitors.
- Keeping IP address and user agent briefly, only with consent. Meta needs them; the analytics spec otherwise forbids keeping them.

## Capabilities

### New Capabilities

- `tracking-consent`: the visitor's choice about advertising tags, by region.

### Modified Capabilities

- `analytics`: conversions recorded server-side as events, and the browser details Meta needs, kept briefly and only with consent.
- `social-publishing` (path from the unarchived `social-promotion` change): the Tracking tab, the Conversions API, the Pixel, conversion results and the conversion goal.

## Impact

Site shell (banner, footer link, mounting the Pixel); analytics; commerce, applications, sessions and forms modules; social-publishing; new tables with grants; docs; tests.
