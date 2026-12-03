# Design

## Context

See `proposal.md` for motivation and `specs/social-publishing/spec.md` for behavior. Social drafts are saved through `social_save_draft`; the editor and its settings are in `SocialAdmin.vue`. Both direct and managed delivery paths obtain their media through `getPayload` in `social-publish`, which is the common point before bytes are passed to a provider. The social storage bucket is private. Photon WASM is already vendored for image processing in the shared Supabase functions.

## Goals / Non-Goals

**Goals:**
- Keep the required/optional policy and the logo under server-side control.
- Persist an optional per-post choice with the draft.
- Composite images once in the shared delivery path so direct and managed providers receive the same output.
- Keep original uploads untouched and fail a delivery rather than silently bypassing requested branding.

**Non-Goals:**
- Per-provider logos, placement controls, image templates, video overlays, or altering source media.
- Adding another image-processing dependency.

## Decisions

1. **Store site policy separately from provider credentials.** Add a singleton `social_branding` row with a private storage object path, MIME type, required flag, and audit timestamps. Store the uploaded logo under the existing private `social` bucket in a dedicated `branding/` path. Only the service role accesses the row and object; the social API checks administrator status before saving settings and supplies a short-lived signed preview URL to authorized social users. A table is preferable to overloading provider configuration because branding is site-wide, not provider-specific. The row constraint and API validation both prohibit `required = true` without a logo.
2. **Persist opt-in on each post.** Add `include_logo boolean NOT NULL DEFAULT false` to `social_posts`, return it with drafts, and pass it through the existing save-draft RPC. The editor displays an opt-in only when a logo exists and is not required; required policy takes precedence at delivery time. A client-only toggle would be lost on reload, and target-level choices would add complexity without a stated need.
3. **Compose at delivery time in `getPayload`.** Load the current site policy and logo when preparing a delivery. Apply the overlay to each image if required or opted in, then send the resulting bytes through the existing direct or managed path. Do not write the composed bytes back to storage. This uses the shared Photon WASM already vendored by the platform and avoids divergent provider behavior. Place the aspect-preserving logo at the bottom-right with a small inset, bounded to 20% of each image dimension; alpha-blend transparent logos and preserve PNG/JPEG output type. Do not alter videos.
4. **Fail closed.** Missing, unreadable, or undecodable logo/image data during a requested overlay is a delivery failure, not a reason to send original bytes. Record it through the delivery's existing failure state before making a provider request. The managed path must catch payload-preparation errors explicitly so the claimed delivery is not left in an in-progress state.
5. **Expose controls in the existing admin and editor.** Add a Branding pane to the administrator-only settings navigation, using the existing multipart social endpoint for uploads and editable strings for all labels and status. Add the optional checkbox and required-status text to the post composer. The API remains authoritative for admin authorization, required-logo validation, and persisted choices.
6. **Keep database permissions explicit.** Declare `social_branding` in `99-social.sql`, enable RLS, and grant the service role explicitly. The existing save-draft function is service-role-only; update its signature and every caller to save the per-post boolean, removing the old function signature so it cannot remain as an unintended overload after an upgrade.

## Risks / Trade-offs

- [Image decoding or composition can fail for a corrupt file or exceed the edge function's memory budget] → Fail the delivery with an explicit error and keep source files intact; reuse the existing Photon WASM rather than introducing a second runtime.
- [A signed logo preview expires] → Generate it when loading the social data and after a successful logo update; it is only a preview, not part of delivery.
- [Changing the required policy or logo affects already-scheduled posts] → Read the current site policy at delivery time, so newly required branding is applied consistently to pending posts and replacements take effect without rewriting drafts.
- [Logo position is fixed] → Use a predictable bottom-right placement and defer custom placement/scale controls until there is a separate product requirement.

## Migration Plan

Add the post column and singleton settings table in the social schema, with explicit grants and constraints. Update the save-draft RPC and API callers, then deploy the social endpoint and editor. Existing posts default to optional branding off, and sites without a configured logo continue delivering images unchanged. To roll back, first disable the required setting and remove the logo in admin settings, then revert the API/UI and schema changes; existing media objects remain private and the uploaded source media is never transformed in storage.
