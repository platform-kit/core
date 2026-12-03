---
title: Social publishing
description: Schedule posts to connected social accounts and choose whether published images carry the site's logo.
order: 50.15
sources:
  [
    packages/kit/modules/social-publishing/ui/admin/SocialAdmin.vue,
    packages/kit/modules/social-publishing/functions/social/index.ts,
    packages/kit/modules/social-publishing/functions/social-publish/index.ts,
    packages/kit/supabase/functions/_shared/social/image-branding.mts,
    packages/kit/modules/social-publishing/schema/99-social.sql,
    packages/kit/modules/social-publishing/strings/social.md,
    packages/kit/modules/social-publishing/tests/social-publishing.test.mts,
    packages/kit/modules/social-publishing/tests/social-admin.test.mts,
    packages/kit/supabase/functions/_shared/social/social-branding.test.mts,
  ]
reviewed: 2026-11-30
---

## Brand images in scheduled posts

An administrator can set the site's logo under **Social → Manage → Settings → Branding**. Upload a JPEG or PNG of up to 5 MiB, then save. The logo is stored privately and is only used by social publishing.

Turn on **Require this logo on every published image** to brand images for all scheduled posts, including posts already waiting to be delivered. A required logo takes precedence over any post's saved preference.

When branding is not required, publishers can choose **Include logo on images** in the post editor. It is off for new posts and stays with the draft when saved or rescheduled. Removing the site's logo disables both required and optional overlays.

The logo is placed at the bottom-right of each delivered image, scaled proportionally to fit within one fifth of the image, with a small inset. Only the copy sent to the network is changed; stored uploads and videos are untouched. If an image or logo cannot be composed, that delivery is marked failed rather than sent without the requested branding.
