# Spec Delta

## ADDED Requirements

### Requirement: Runtime media metadata is a constrained public door

The site SHALL let public playlist readers request duration metadata for supported YouTube and Vimeo sources without exposing provider credentials. The metadata service SHALL resolve only sources present in current published content, SHALL cap and rate-limit requests, and SHALL return an explicit result or per-source error. Cached metadata SHALL not be directly readable or writable by browser clients. In cloud-only mode, published sources SHALL be read from the live content store without requiring a rebuild.

#### Scenario: a published provider source is resolved

- **WHEN** a reader requests duration metadata for a YouTube or Vimeo source in published content
- **THEN** the service returns its duration or a per-source provider error, without exposing credentials or loading a player/embed

Verified by: runtime metadata function tests with provider requests mocked and a rendered cloud-only playlist

#### Scenario: an unlisted source is refused

- **WHEN** a reader requests duration metadata for a source not present in published content
- **THEN** the service rejects that source before contacting the provider and does not add it to the cache

Verified by: runtime metadata function tests that assert no provider request and no cache write
