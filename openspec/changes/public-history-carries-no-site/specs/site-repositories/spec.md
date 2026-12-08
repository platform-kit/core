## MODIFIED Requirements

### Requirement: PlatformKit-owned material stays site-neutral

Living PlatformKit documentation, configuration, and specifications SHALL describe generic PlatformKit behavior and SHALL NOT identify or depend on a particular downstream site. Site-specific purpose, features, operating guidance, and specifications SHALL live in that site's repository. Archived OpenSpec changes and changelogs SHALL remain as historical records, and the published history, records included, SHALL NOT carry a downstream site's name, paths or content in any commit's message, path or file.

#### Scenario: A PlatformKit guide is read without a site checkout

- **WHEN** a reader opens a living PlatformKit guide or specification
- **THEN** it describes PlatformKit and its generic examples without naming a downstream site or requiring that site's repository

Verified by: `packages/kit/build/site-boundary.test.mts`

#### Scenario: A historical record names a site

- **WHEN** a changelog or archived OpenSpec change contains a site's name
- **THEN** the record is treated as history, not as current PlatformKit documentation, and the name is removed from it in the published history

Verified by: `packages/kit/build/site-boundary.test.mts`

#### Scenario: The published history is cloned

- **WHEN** someone clones PlatformKit with no site fetched and a site's names and compiled content are checked against every commit
- **THEN** no commit's message, path or file matches them

Verified by: `site-boundary --history` against the published branch, with the site fetched
