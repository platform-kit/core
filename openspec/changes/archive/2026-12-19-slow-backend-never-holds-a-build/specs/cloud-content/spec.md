## ADDED Requirements

### Requirement: A build reads the rows in few requests, each with a limit

A declaration made of several files (the spaces and their channels, the teams) SHALL be read from the rows in one request, however many files it has, each file answered as the store answers it alone: its draft where there is one, and nothing for a draft removal. A request for rows SHALL fail after sixty seconds with a message naming the store that did not answer. An asset's own transfer SHALL not be held to that limit.

#### Scenario: a declaration of several files

- **WHEN** a space with several channels is compiled from the rows
- **THEN** one request is made, and the result is the one its files give

Verified by: `build/store-folder.test.mts`

#### Scenario: the store does not answer

- **WHEN** a request for rows is never answered
- **THEN** it fails after sixty seconds, naming the store's address

Verified by: `build/store-folder.test.mts`
