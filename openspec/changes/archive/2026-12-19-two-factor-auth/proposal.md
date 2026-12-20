# Proposal

## Why

Admins and coaches can read clients' answers, recordings and payments, behind a password alone. Sites differ: one wants none, one requires it of admins in the admin, one offers it to everyone. So it is a module, configured per site.

## What Changes

- **A `two-factor` module**: a 6-digit code from an authenticator app, through the database platform's own multi-factor sign-in. Off, nothing changes.
- **One policy file**, `content/two-factor.md` (edited in the admin; rows in cloud mode): who may **turn it on** (everyone, nobody, or audience rules), and who **must use it** and **where**: routes and server functions, listed or as patterns like `/admin/*`. "Who" is the audience grammar spaces already use: role, tier, paid, bought, booked, enrolled, entitlement.
- **Enforced on the server**: matching server functions refuse a required person without the second step; a rule covering the admin also binds the database's staff checks.
- **An account page section** to turn it on, add a backup app or remove it (not while required); **a code screen** on a required page, with setup first if needed; **an admin reset** in People.

### Reader-facing copy

Account page section (shown while the policy offers it to this person):

> **Two-step sign-in**
> Ask for a code from an authenticator app when you sign in, as well as your password.
> **Turn on**

Once on: "On since {date}." · **Add a backup app** · **Remove** (or, when required, "Required for your account.")

Setup, in that section or on the code screen:

> Scan this code with an authenticator app on your phone, or enter this key: {key}. Then type the 6-digit code it shows.
> **Confirm**

The code screen:

> **Enter your code**
> Type the 6-digit code from your authenticator app.
> **Continue**
> Lost your phone? Ask the site's administrators to reset two-step sign-in for you.

When it's required but not set up yet:

> This part of the site needs two-step sign-in. Set it up to continue.

The admin, on a person:

> **Reset two-step sign-in**
> They will sign in with their password alone until they set it up again.

## Non-goals

- Text-message codes, passkeys and recovery codes. A backup app covers a lost phone.
- "Remember this device" beyond the length of a session.

## Review focus

- Whether a rule covering the admin should also bind the database's staff checks (proposed: yes, or it can be walked round).
- What happens with the module on and no file: proposed, offered to everyone and required of nobody.

## Capabilities

### New Capabilities

- `two-factor-auth`: the policy, the account section, the code screen, enforcement for routes, functions and staff data, and the admin reset.

### Modified Capabilities

None.

## Impact

New module folder (policy, screens, account section, reset); the shared function caller check; the database's staff checks; the account page and admin People; the local config template; docs and tests.
