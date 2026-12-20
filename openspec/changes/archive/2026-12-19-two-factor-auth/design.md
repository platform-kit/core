# Design

## Context

- **The platform already has it.** Supabase Auth's multi-factor sign-in handles authenticator apps (TOTP). Its documented route:
  - enrol a factor and verify it, then challenge it at sign-in;
  - every session token carries an assurance level: `aal1` after a password, `aal2` after the second step;
  - enforcement is the app's job, in database policies (`auth.jwt()->>'aal'`) and in its own server code.

  The kit's local config template has `[auth.mfa.totp]` switched off. Hosted projects have it on by default.
- **Audiences have one grammar.** `buildFill` compiles a rule from config or a file, refusing a tier, offer or booking type the site lacks. `space_fill_matches(user, rule)` answers it in the database (14-audience.sql). Spaces, the community, the network, events and bots all use it.
- **A site policy is a content singleton.** `content/providers.md` is a model in the admin with switches and fields. A push step projects it into `app_settings`. In cloud mode a write is a draft, projected on publish.
- **Staff checks funnel through two functions.** The database's staff checks go through `has_role()` and `is_staff()` (10-foundation.sql). Every RLS policy and definer function for staff calls them.
- **Server functions identify the caller one way.** All 64 functions start with `Deno.serve`, and the ones that take a person call `getUser(req)` from `_shared/lib.ts`.
- **Public pages mount module code directly** (App.vue's `SupportWidget`, `MetaPixel`). The account page is `PersonPage.vue`; admin People is `PeopleAdmin.vue`.

## Goals / Non-Goals

**Goals:**
- One policy covers the three shapes in the proposal, and any mix of them.
- What is required is enforced where data is served, not only in the browser.
- A lost phone never locks a person out for good.

**Non-Goals:**
- **Text-message codes**: the platform charges for them and they are the weakest second factor.
- **Passkeys**: a different sign-in, not a second step.
- **Recovery codes**: the platform has none. A backup app and an admin reset cover the same need without a second secret to keep.
- **Remembering a device across sessions**: assurance lasts a session, which is the platform's own rule.

## Decisions

1. **Use the platform's multi-factor sign-in, TOTP only.** The browser enrols, verifies and challenges through the auth client. *Alternative:* the kit's own TOTP secrets and checks. Rejected: it would duplicate a vendor feature and keep a secret the platform already guards.
2. **The policy is `content/two-factor.md`, a singleton model in the module's folder.** Its fields:
   - `offer`: `everyone`, `nobody`, or a list of rules;
   - `require`: a list of `{ who, routes?, functions? }`.

   `who` and the rules in `offer` are compiled by `buildFill`, so mistakes stop the build. The push step projects the compiled policy into `app_settings` (`two_factor_policy`). Cloud mode projects it on publish, as the provider policy does.

   Example:
   ```yaml
   offer: everyone
   require:
     - who: { role: [admin, support] }
       routes: [/admin/*]
   ```
   Missing file: `offer: everyone`, `require: []`. A requirement with neither routes nor functions applies everywhere the person is signed in.
3. **One read tells the browser where it stands.** `two_factor_standing()` is a definer function. It returns whether the policy offers 2FA to the caller, and the requirements that cover them (their routes and functions), each evaluated with `space_fill_matches`. The browser matches routes against that list locally, so there's one call per session and the rules never leave the server.
4. **The module's own gate, mounted like the support widget.** `TwoFactorGate` (from the module's `index`) is mounted in App.vue and on the admin page:
   - it shows the code screen when the route matches a requirement covering the person and the session is `aal1`;
   - it shows setup first when they have no factor;
   - right after any sign-in where the platform says a second step is available (`nextLevel = aal2`), it asks for the code.
5. **Server functions: the check lives where the caller is identified.**
   - `getUser(req)` reads the function's name from the request. If a requirement covering that user names the function and the token is `aal1`, it throws a `TwoFactorRequired` answer (403, code `two_factor_required`).
   - A small `serve()` in `_shared/serve.ts` turns that throw into the response, and every function moves from `Deno.serve` to `serve`. That's one mechanical edit, with a test (`serve-everywhere.test.mts`) that refuses a function calling `Deno.serve` directly.
   - `serve()` also gives each request its own context (an `AsyncLocalStorage` store). When a requirement covering the caller reaches the admin and the session is `aal1`, `getUser` records it there, and `rolesOf` answers no roles for that caller on that request. Server functions check staff roles themselves, with the service key, so they never reach the database's staff checks; without this, an admin function would serve a password-only administrator. The social module's own permission reads (`social_user_can_*`) ask the same context.
   - Calls carrying the service key or a webhook signature identify no person and are untouched.

   *Alternative:* a check written into each function. Rejected: the 65th function would forget it.
6. **Staff data: `has_role()`, `is_staff()` and the desk's check ask a second question.** Core declares `two_factor_staff_ok()` answering true. The module's schema declares it again, the module-off pattern from 14-audience.sql. The module's version answers false when a requirement covering any `/admin` address covers the caller and their token is not `aal2`. Every staff policy then refuses a password-only session at once, with no policy rewritten. *Alternative:* restrictive RLS policies per table, as the platform's guide shows. Rejected: hundreds of tables, and the staff checks already funnel through two functions.
7. **The account section is the module's component.** PersonPage mounts it behind `moduleOn('two-factor')` and the standing read. It covers turning it on (QR code, key, code), adding a backup app, and removing (not offered while required).
8. **The admin reset is an act, so it is a row.**
   - The `two-factor` function's `reset` action is administrators only, and never for the caller themselves.
   - It removes the person's factors through the platform's admin API, which also signs them out everywhere; the confirmation says so.
   - It writes `two_factor_resets` (person, by, at). That table is state, granted to `service_role` only, and deleted with the account.
9. **The local config follows the module.** A site's `config.toml` is written once and is then the site's, except the lines the assembler keeps in step. `[auth.mfa.totp]` becomes one of them (`enroll_enabled` and `verify_enabled` follow the module), as `[db.seed]` already is. Hosted projects have it on by default, and the platform offers no way to read it from a deploy, so the docs say where to check it in the dashboard rather than a check pretending to know.

10. **Somebody who turned it on is protected everywhere, not only on screen.** Showing a code screen to a person who chose two-step sign-in protects nothing if their password alone still reads their data through the database API. So the module points the database API at a check run before every request it serves (PostgREST's `db_pre_request`, set in the module's `data.sql`): a session that owes the second step everywhere — they turned it on, or a requirement covers them with no addresses or functions — is answered `403 two_factor_required`. The one exception is `two_factor_standing`, which the code screen needs. Server functions refuse the same person the same way (`two_factor_caller`). Core declares the check doing nothing, so a site that switches the module off is never left pointing the API at a function that is gone. *Alternative:* restrictive policies on every person's own tables. Rejected for the same reason as 6.
11. **The settings sit under Settings in the admin, for administrators.** "Two-step sign-in", beside Payments, needing an administrator like every section not named otherwise.

**Language and controls.** "Two-step sign-in" everywhere, never "MFA" or "2FA" on a page. The code field is one input, numeric, with one-time-code autocomplete and paste allowed. The code screen is a page-level overlay in the theme's admin and public styles, with no motion beyond the theme's own. Every word is in strings.

**Data ownership.**
- A person's factors are the platform's records.
- Resets are rows, deleted with the account.
- The policy is the site's declaration: a file, or rows in cloud mode.

## Risks / Trade-offs

- **Lockout.**
  - The admin reset needs one administrator who can still sign in.
  - A site that requires it of every administrator should keep two administrators. The docs say so, and the build warns when only one account holds `admin`.
- **The function edit touches every function.** It is mechanical and pinned by a test, and the function upload sizes are re-measured.
- **The staff check reads the policy on every call.** It is one `app_settings` row with a short-circuit when the module is off. The cost is measured with the staff-read tests.

## Migration Plan

Additive. With the module off, `two_factor_staff_ok()` answers true and the gate is not mounted, so no site changes until it turns the module on.

## Open Questions

None. Task 0.1 settled the platform's behaviour.
