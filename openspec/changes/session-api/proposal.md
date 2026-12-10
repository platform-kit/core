# One session API: a signed-in person's identity, cached and refreshed in the background

## Why

A page the build wrote is the guest's page. When the browser holds a session, the page stays hidden until the app knows who is here, so a member never sees the guest's buttons and prices. Today "knowing" means three network reads on every page load (roles and face from the profile, entitlements from the ledger), after the app's code has loaded and after Supabase has confirmed the session, which refreshes an expired access token over the network first. A signed-in visitor waits seconds on every page for answers that almost never change between pages.

The kit already caches the entitlements, but nothing trusts the cache: the page still waits for the network. Roles and the face are not cached at all. Each module that keeps something per person keeps it its own way.

Frameworks answer this with one session layer that serves a saved identity at once and refreshes it behind the page (Nuxt's `useUserSession`, Auth.js's `useSession`, TanStack Query's persisted queries). The kit already runs TanStack Query.

## What changes

- **`useSession()`** (`platformkit/session`) is the one way to ask who is here: the user, their roles, entitlements, face and whether their address is proven, with a `status` (`loading`, `authenticated`, `guest`), `isStale` and `refresh()`.
- **Built on TanStack Query with its local-storage persister.** Each part of the identity is a query keyed by the person's id.
  - A saved answer for the person whose session the browser holds, younger than the maximum age, is used at once. The page shows as soon as the app has drawn it, and a stale answer is refetched behind it; a change redraws the page.
  - A missing, expired or other person's answer is fetched first, as today.
  - The person's id is read from the stored session itself, so a returning visitor does not wait for the token refresh either.
- **Configured in `platformkit.config.js`**: `auth: { session: { maxAge, staleTime } }`, by default 24 hours and 5 minutes.
- **Signing out clears it, and so does another person signing in.** A kit release that changes what is saved discards old copies.
- **Every open tab follows.** A changed identity in one tab reaches the others.
- **Modules extend it with `defineSessionField(name, fetch)`**: a per-person answer kept under the same rules, instead of a cache of its own.
- **Existing exports keep working.** `user`, `roles`, `isAdmin`, `isStaff`, `entitlements`, `myFace`, `emailVerified`, `authSettled` and the rest become views of the session.
- **Removed**: the hand-kept entitlements cache in `auth.ts` and the early reads in `auth-early.ts`.

## Non-goals

- Access control. The database decides what a person may read and write, as before; the session decides only what is drawn. A saved answer older than the truth can show a button the server then refuses, for at most the time it takes to refetch.
- Server-side sessions. The server render is always the guest's; nothing about a person is in a written page.

## Impact

- `packages/kit/src/lib/session.ts` (new), `auth.ts`, `auth-early.ts` (removed), `theme/src/main.ts`, `theme/src/app.ts`, `build/site.mts` (the config's `auth.session`), `package.json` (the persister).
- Tests: `build/session.test.mts`.
- Docs: a reference page for the session API; the sign-in guide.
