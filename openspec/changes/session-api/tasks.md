# Tasks

## 1. The session

- [x] 1.1 `package.json`: `@tanstack/query-persist-client-core` and `@tanstack/query-sync-storage-persister`, matched to the installed `@tanstack/query-core`.
- [x] 1.2 `src/lib/session.ts`: the identity client and its persister (identity queries only, maxAge, buster), the queries per field keyed by the person's id, the stored session's id read directly, `useSession()`, `defineSessionField()`, the tabs kept in step, sign-out clearing it.
- [x] 1.3 `build/site.mts`: `auth.session` (`maxAge`, `staleTime`), parsed and refused when not a duration; published to the browser in `publicSite`.

## 2. The kit on it

- [x] 2.1 `src/lib/auth.ts`: roles, face, email-verified and entitlements read through the session; the exports kept as views; `authSettled` follows its status; sign-out clears it.
- [x] 2.2 `src/lib/auth-early.ts` removed, and its call in `theme/src/main.ts`.

## 3. Proof

- [x] 3.1 `build/session.test.mts`: each scenario of `specs/session/spec.md`.
- [x] 3.2 `build/hydration.test.mts` passes with a fresh saved identity.

## 4. Docs

- [x] 4.1 A reference page for the session API and the sign-in guide updated.
