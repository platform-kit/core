# Spec Delta

## ADDED Requirements

### Requirement: Caption lookup is a source-restricted public function

The caption lookup function SHALL accept only supported YouTube or Vimeo identifiers used by published media records, SHALL reject arbitrary URL destinations before making a provider request, SHALL enforce the shared public-door rate limit, and SHALL return normalized caption cues or an explicit error. It SHALL not return video or audio streams.

#### Scenario: A published media source is looked up
- **WHEN** the player requests captions for a YouTube or Vimeo source in published media
- **THEN** the function returns caption metadata and timed cue text, or a specific unavailable/error result, without returning media streams
- **Verified by:** focused Edge Function tests against mocked YouTube.js and Vimeo player-config responses

#### Scenario: A request attempts an arbitrary fetch
- **WHEN** a caller submits an unsupported URL or a provider ID that is not present in published media
- **THEN** the function refuses it and performs no outbound request to that supplied destination
- **Verified by:** Edge Function tests asserting zero provider fetches for rejected input

#### Scenario: The caller exceeds the request limit
- **WHEN** a caller exceeds the public-door rate for caption lookup
- **THEN** the function returns 429 with the established retry metadata and does not contact either provider
- **Verified by:** public-door function tests with the rate limiter stubbed over its limit
