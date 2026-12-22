## ADDED Requirements

### Requirement: The framework scores no one's quiz
The framework SHALL offer forms that any site can build on, and SHALL hold no fixed quiz names, scoring, stages or levels of its own. A site SHALL be able to add its own scored quiz, with its own tables, member-app pages, navigation entries and admin reports, without changing the framework.

#### Scenario: a site adds a quiz
- **WHEN** a site declares a quiz of its own with its own name and scoring
- **THEN** its answers are stored, scored and shown by the site's code, and nothing in the framework names it

#### Scenario: a site that had the old module
- **WHEN** a site that used the framework's scored quizzes declares its own tables and is deployed
- **THEN** every table and row it had is still there

Verified by: a framework test of the extension points; a declared deploy of a site's tables on a test stack

## MODIFIED Requirements

### Requirement: Publishing first, SaaS supportable

The kit SHALL serve a content, publishing, coaching or membership business completely with its default theme, and SHALL run a site with no content to read (accounts, plans, a store) without a module that does not apply getting in the way.

#### Scenario: a SaaS-shaped site

- **WHEN** a site declares memberships and the store on and the reader, print, forms and spoken books off
- **THEN** the site serves, the deploy asks for nothing the off modules need, and no page names reading

Verified by: the demo run in that configuration in the kit's CI
