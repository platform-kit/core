## ADDED Requirements

### Requirement: A deploy does not repeat or queue its slow work
A deploy SHALL export the content rows to files once, and the build it runs SHALL read those files without exporting again. It SHALL upload the functions several at a time.

#### Scenario: content kept in rows
- **WHEN** a site whose content is kept in rows is deployed
- **THEN** the log shows one export of the rows before the build and none inside it

Verified by: reading the log of a deploy; NOT VERIFIED until the first deploy with it

### Requirement: The read-aloud provider's key is asked for, never demanded
Where a site's speech provider is on and the key it names is not set, the deploy SHALL say which key and what is lost without it, and SHALL go on.

#### Scenario: the key is not set
- **WHEN** the provider is on and its key is missing
- **THEN** the checks name the key and the deploy is not refused

Verified by: `deploy-checks --test`
