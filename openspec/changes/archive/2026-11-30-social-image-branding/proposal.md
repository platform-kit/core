# Proposal

## Why

Scheduled posts can include images, but the platform has no consistent way to brand them. Let site administrators configure a logo and decide whether branding is mandatory, so every network receives the intended image while optional branding stays in the publisher's control.

## What Changes

- Add an administrator setting to upload, replace, or remove the social publishing logo and mark it required.
- When required, overlay the configured logo on every image attachment before it is sent to a social network; leave video unchanged.
- When optional, let the publisher opt in per post from the editor, and retain that choice with the draft and scheduled post.
- Preserve uploaded originals; branding changes only the delivered image.

Reader-facing copy:
- Purpose: identify the site-wide branding control. Copy: “Branding logo” and “Require this logo on every published image.”
- Purpose: explain optional branding to a publisher. Copy: “Include logo on images.”

Non-goals: editing the original upload, branding video, or adding per-platform logo positions.

## Capabilities

### New Capabilities

- `social-publishing`: Configure a site logo and require or opt into branded images in scheduled social posts.

### Modified Capabilities

- None.

## Impact

The social publishing admin settings and post editor, its configuration and post storage, the delivery worker's image output, social publishing tests, and the documentation for scheduling posts.
