---
title: The session API reference
description: useSession() and defineSessionField() — who is signed in, what is known of them, how it is cached and refreshed, and the auth.session settings.
order: 85.95
reviewed: 2026-12-09
sources:
  [
    packages/kit/src/lib/session.ts,
    packages/kit/src/lib/session-core.ts,
    packages/kit/src/lib/auth.ts,
    packages/kit/build/site.mts,
    packages/kit/build/session.test.mts,
  ]
---

One way to ask who is here, everywhere in a site: the signed-in person, their roles, entitlements, face and whether their address is proven, with a status a page can wait on.

```ts
import { useSession, defineSessionField } from 'platformkit/session'

const { user, status, roles, entitlements, face, emailVerified, isStale, fields, refresh } =
  useSession()
```

## What it answers

| name             | what                                                                                                 |
| ---------------- | ---------------------------------------------------------------------------------------------------- |
| `user`           | the signed-in user, or `null`                                                                        |
| `userId`         | their id; `null` for a guest, `undefined` before the stored session is read                          |
| `status`         | `loading`, `authenticated` or `guest`; `authenticated` once every field has answered (or failed)     |
| `roles`          | the roles their profile row holds (`admin`, `editor`, `support`, …)                                  |
| `profile`        | their own profile row: roles, email-verified time, avatar columns                                    |
| `face`           | what they wear in the header (`my_profile()`), or the profile's avatar columns when it cannot answer |
| `entitlements`   | `get_my_entitlements()`: their class, products, credits, tiers and plan                              |
| `emailVerified`  | their address is proven                                                                              |
| `fields`         | every field by name, the kit's and the modules'                                                      |
| `isStale`        | some field is older than `staleTime` and is being refetched                                          |
| `refresh(name?)` | asks again now, whatever the age: one field, or all of them                                          |

Each is a Vue ref. The kit's own auth exports (`user`, `isAdmin`, `isStaff`, `isProvider`, `roles`, `entitlements`, `myFace`, `emailVerified`, `roleKnown`, `authSettled`, …, from `platformkit/lib/auth.js`) are views of the same session. `authShown` is `authSettled`, or true once `GRACE_MS` (300 ms) has passed since the session started: what depends on the person (the header's links and buttons, the first draw of a page, a member's view of a written page) waits for it, so slow account reads fill in after the page is drawn instead of holding it.

## How it is kept

Each field is a TanStack query keyed `['identity', <user id>, <field>]`, saved to local storage under `pk.session` by TanStack's persister.

- **Saved and younger than `maxAge`:** used at once, so a returning member's page is shown as soon as the app has drawn it. Older than `staleTime`, it is refetched behind the page, and a changed answer replaces it.
- **Nothing saved, past `maxAge`, or saved for somebody else:** fetched, and `status` stays `loading` until it answers.
- **The person comes from the session Supabase stored**, read directly, so a member is known before Supabase has loaded or refreshed an expired token.
- **While the app's code downloads**, what is missing or stale is already being fetched (`startSessionEarly()` in the theme's entry).
- **Signing out** removes every field, in memory and saved. Another person's sign-in drops the first person's.
- **Every open tab** takes a newer answer another tab saved.
- **A kit release** that saves a different shape throws old copies away.
- **The server render** is always a guest's; nothing about a person is in a written page.

The session decides what is drawn, never what is allowed: the database's policies decide every read and write. A saved answer older than the truth can show a button the server then refuses, until the refetch lands.

## A module's own field

```ts
defineSessionField('seats', async ({ userId, client }) => {
  const { data, error } = await (
    await client()
  )
    .from('team_seats')
    .select('count')
    .eq('owner', userId)
    .single()
  if (error) throw error
  return data
})
// useSession().fields.value.seats
```

A field is saved, refreshed, cleared and shared between tabs like the kit's. `fetch` gets the person's id and the backend's client; a thrown error is a field with no answer. Names are letters, digits and dashes.

## Settings

In `platformkit.config.js`:

```js
auth: { session: { maxAge: '24h', staleTime: '5m' } }
```

| key                      | default | what                                                                   |
| ------------------------ | ------- | ---------------------------------------------------------------------- |
| `auth.session.maxAge`    | `24h`   | how long a saved identity may be used before it must be fetched again  |
| `auth.session.staleTime` | `5m`    | how old a saved identity may be before it is refetched behind the page |

Each is milliseconds or a number with `ms`, `s`, `m`, `h` or `d`. Anything else, an unknown key, or a `staleTime` longer than `maxAge` is refused when the config is read.
