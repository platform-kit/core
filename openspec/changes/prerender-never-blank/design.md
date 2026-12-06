# Design

1. **The shell for a failed page** (`keepAddress`, `build/prerender-app.mts`): written only where no file exists, after the failure is recorded, in both the content-route pass and the app-pages pass. The shell is already the answer for addresses made after the build, so a failed page degrades to the same client-drawn path rather than to nothing.
2. **An anti-flicker guard, not a baked control.** Baking variant A for everyone would still flash for half of visitors. Without an edge to decide before the response, the standard answer is to hide the decided region until the client has decided, with a timeout so a script failure never leaves the page blank. The marker is the landing page's own `data-experiment` (set only for a variant a running experiment dealt, never for a winner, a paused test or the admin preview), so the prerender needs no knowledge of experiments.
3. **The assignment itself is unchanged**: it is read once when the page mounts (the store is not reactive), so the only swap was baked-versus-dealt.

## Risks / Trade-offs

- [Up to three seconds hidden on a slow connection] → the same wait the shell gives any client-drawn page; the timer bounds it.
- [Unknown addresses on Render still answer empty] → listed as a non-goal; it needs either a host that falls back on missing files (Netlify, nginx) or Render support for it.
