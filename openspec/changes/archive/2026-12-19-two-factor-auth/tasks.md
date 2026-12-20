# Tasks

## 0. Confirm with the platform

- [x] 0.1 Confirm against Supabase Auth's multi-factor docs:
  - enrol, challenge and verify for TOTP;
  - the `aal` claim, and `nextLevel` after a password sign-in;
  - the admin API that deletes a user's factors;
  - whether TOTP is on by default for hosted projects and how a deploy can read that.

  Verified by recording the findings and source pages in this task.

  Findings (2026-11-30), from supabase.com/docs: guides/auth/auth-mfa, guides/auth/auth-mfa/totp, and the JavaScript reference for the MFA calls and auth-admin-mfa-deletefactor.
  - `enroll({ factorType: 'totp' })` makes an unverified factor and returns `totp.qr_code` (an SVG), `totp.secret` and `totp.uri`.
  - `challenge({ factorId })` then `verify({ factorId, challengeId, code })`, or `challengeAndVerify`.
  - Verifying promotes the session to `aal2`, signs out the person's other sessions, and the client refreshes the session itself.
  - `listFactors()` returns `totp` factors with id, friendly name and status. Up to 10 factors per person; no recovery codes.
  - `unenroll` of a verified factor needs an `aal2` session.
  - `getAuthenticatorAssuranceLevel()` returns `currentLevel` and `nextLevel`: `aal1` and `aal2` means a factor exists and has not been passed this session.
  - The JWT claim is `aal` (`aal1` or `aal2`; none counts as `aal1`). The guide's database check is `(select auth.jwt()->>'aal') = 'aal2'`.
  - `auth.admin.mfa.deleteFactor({ id, userId })` removes a factor, and signs the person out of every session if it was verified.
  - TOTP is free and on for every hosted project by default. No API was found to read whether it has been turned off, so the deploy check is replaced by a line in the docs (design decision 9).

## 1. The policy

- [x] 1.1 The `two-factor` module folder and manifest. The singleton model `content/two-factor.md` has `offer` and `require` fields edited as controls, not YAML: who via the audience rule editor, routes and functions as lists. A push step projects the compiled policy into `app_settings` (on publish in cloud mode). Verified by `two-factor-policy.test.mts` (defaults, compile, refused rules, pattern matching) and `declarations.test.mts`.
- [x] 1.2 `two_factor_standing()` returns, for the caller, whether it is offered and the requirements covering them. Verified by `two-factor-db.test.mts`.

## 2. Enforcement

- [x] 2.1 `serve()` and the `getUser` check in `_shared/lib.ts`, and every function moved to `serve`. Verified by:
  - `two-factor-db.test.mts`: a named function refuses `aal1` with `two_factor_required` and serves `aal2`; an unnamed one is untouched; a service-key call is untouched;
  - a test that refuses any function calling `Deno.serve` directly;
  - function upload sizes.
- [x] 2.2 `two_factor_staff_ok()` in core, answering true, and redeclared by the module; `has_role()` and `is_staff()` ask it. Verified by `two-factor-db.test.mts`: an admin with `aal1` reads nothing staff-only under an `/admin/*` requirement, then reads it at `aal2`, and reads it at `aal1` with the module off or the requirement removed.
- [x] 2.3 The local config template switches TOTP on while the module is on. Verified by `assemble` output on the demo and a site with the module off.

## 3. The surfaces

- [x] 3.1 `TwoFactorGate`: the code screen, setup when required, and the code asked for after sign-in when the platform offers a second step. Mounted in App.vue and the admin. Verified by `two-factor.test.mts` (headless, demo: admin at `/admin/*` with a password alone, the screen, a code, through; public pages and the account page never ask) and rendered screenshots at 1280 and 390, light and dark.
- [x] 3.2 The account section on PersonPage: off, setup, on (with a backup app), required. Verified by `two-factor-db.test.mts` (turn on, sign in again, wrong code refused) and rendered screenshots of the four states at 1280 and 390, light and dark.
- [x] 3.3 The admin reset on a person in People, with the `two_factor_resets` row. Verified by `two-factor-db.test.mts` (an admin resets a coach; nobody resets themselves) and a rendered People page.
- [x] 3.4 Strings for every word, in the module's strings and the theme's. Verified by `strings.test.mts`.

## 4. Docs

- [x] 4.1 A page under `running-a-site/settings/` for two-step sign-in: the three example policies, the lockout advice, the reset. Also update `reference/config-keys.md` if a config key is added, the accounts-and-roles page, and the edge-functions building page for `serve`. Verified by `docs-check.mjs`.

## 5. Verify

- [x] 5.1 Run every scenario in this change's spec and report each as passed, failed or not verified, with the reason. Also run `declarations.test.mts`, `ownership.test.mts` (the staff checks), `db-types --check`, the type checks, function upload sizes and the existing stack tests for the admin, people and payouts.

- [x] 5.2 A caller check with no answer ends the request as `503 sign_in_unchecked` (`_shared/caller.ts`, used by `getUser`, the atproto session and the assistant's start route), and `serve()` answers `403 two_factor_required` again. Verified by `caller-check.test.mts`, `serve-reports.test.mts` and `two-factor-db.test.mts`.

- [x] 5.3 The Matrix session (`_shared/matrix/session.ts`) uses the same check: only a refusal ends it, no answer is `503 M_UNKNOWN` with `Retry-After`, and a sign-in with no answer is not a wrong password. Verified by `caller-check.test.mts`, `matrix-api.test.mts` and a run on the test stack with the sign-in service stopped.
