# Tasks

## 1. Persist branding policy and post preference

- [x] 1.1 Add the private singleton branding settings and `social_posts.include_logo` schema, constraints, explicit grants, and save-draft RPC update; verify the declaration checks and social database tests pass.
- [x] 1.2 Add administrator-only branding read/upload/remove actions and persist the optional per-post choice through draft saves; verify required-logo validation, authorization, and draft persistence in `social-publishing.test.mts`.

## 2. Add administration and editor controls

- [x] 2.1 Add editable strings and an administrator-only Branding settings pane for upload, replacement, removal, and the required toggle; verify the social admin UI tests pass.
- [x] 2.2 Add the optional per-post checkbox and required-status state, retaining the choice on edit and schedule; verify rendered desktop and mobile editor states in light and dark themes.

## 3. Brand delivered images

- [x] 3.1 Implement tested PNG/JPEG logo composition with fixed placement, alpha blending, and original-media preservation; verify valid image fixtures produce the expected output pixels.
- [x] 3.2 Apply branding in the shared delivery payload for direct and managed paths and explicitly fail delivery on composition errors; verify optional/required behavior, unchanged videos and originals, and fail-closed delivery in `social-branding.test.mts`.

## 4. Document and verify

- [x] 4.1 Add the social publishing administrator guide and list every code source it describes; verify `docs-check.mjs` passes.
- [x] 4.2 Run OpenSpec validation and the focused social publishing, delivery, managed-delivery, image-branding, and admin UI tests; report each spec scenario as passed, failed, or not verified.