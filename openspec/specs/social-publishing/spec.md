# Social publishing Specification

## Purpose

Social publishers can prepare posts for multiple networks, while each site administrator controls whether images carry the site's brand. This capability makes that branding consistent without modifying the publisher's uploaded originals.

## Requirements

### Requirement: Administrators configure the social publishing logo

An administrator SHALL be able to set, replace, and remove an image logo for social publishing, and choose whether it is required. The system SHALL reject a required setting when no logo is configured and SHALL restrict these changes to administrators.

#### Scenario: An administrator requires a configured logo

- **WHEN** an administrator uploads a valid logo and saves the required setting
- **THEN** the setting is available to social publishers and every later delivery uses that logo
- Verified by: `social-branding.test.mts`

#### Scenario: Required branding cannot be enabled without a logo

- **WHEN** an administrator tries to require branding without a configured logo
- **THEN** the change is refused and the previous setting remains unchanged
- Verified by: `social-branding.test.mts`

#### Scenario: A publisher cannot change the site logo

- **WHEN** a social publisher without administrator privileges tries to change the logo or required setting
- **THEN** the request is refused and the administrator's setting remains unchanged
- Verified by: `social-branding.test.mts`

### Requirement: Optional logo use is chosen per post

When a logo is configured but not required, the post editor SHALL offer an opt-in to include it on images. A new post SHALL default to opting out, and saving or rescheduling a post SHALL retain the publisher's choice. When branding is required, the editor SHALL show that it is required and SHALL NOT offer an opt-out.

#### Scenario: Optional branding is off by default and persists when selected

- **WHEN** a publisher creates a post with an optional logo, selects “Include logo on images,” and saves or schedules it
- **THEN** the choice is on when the post is reopened
- Verified by: `social-publishing.test.mts`

#### Scenario: Required branding cannot be opted out of

- **WHEN** a publisher edits a post while the site requires its configured logo
- **THEN** the editor communicates that the logo is required and does not offer a control to disable it
- Verified by: `social-publishing.test.mts`

### Requirement: Branded images are composed before network delivery

Before a scheduled post is sent to any social network, the system SHALL overlay the current configured logo on every image when branding is required, or when optional branding is enabled for that post. This SHALL apply to direct and managed delivery paths. The original uploaded media SHALL remain unchanged, and video attachments SHALL not be altered. If a requested overlay cannot be produced, the system SHALL fail that delivery rather than send an unbranded image.

#### Scenario: Required branding applies to every delivery image

- **WHEN** a scheduled post has one or more images and the site requires a configured logo
- **THEN** the image bytes passed to each network include the logo, regardless of the post's saved opt-in value
- Verified by: `social-branding.test.mts`

#### Scenario: Optional branding applies only when selected

- **WHEN** a scheduled post has images and branding is optional
- **THEN** the images include the logo only when the post's saved opt-in is on
- Verified by: `social-branding.test.mts`

#### Scenario: Branding does not alter source files or videos

- **WHEN** a post with an image and a video is delivered with branding enabled
- **THEN** only the delivered image is composited, the video is passed through unchanged, and the stored image remains unchanged
- Verified by: `social-branding.test.mts`

#### Scenario: A failed overlay never falls back to the original

- **WHEN** the configured logo or source image cannot be decoded for a requested overlay
- **THEN** the delivery is marked failed before any network receives the unbranded image
- Verified by: `social-branding.test.mts`