## MODIFIED Requirements

### Requirement: The deploy exports the rows and builds from them

In cloud mode the deploy SHALL run the export after the plan and before anything reads `content/`, and `npm run build` SHALL run it first unless the deploy running it has just done so: every row's **live** version written to `content/<path>` as its exact text — a pending row winning over the repository's file, a repository file newer than a row that is not pending winning over the row's live version and written back to it, files with no row inserted as rows, rows with no live version and no file left alone (a draft not yet published), rows with a live version, no file and not pending removed, a pending removal removing the file — and the assets pulled beside them; drafts SHALL be untouched by the export and survive it.

#### Scenario: a developer's commit and an editor's pending edit

- **WHEN** a deploy runs while one row was published in the admin and its push failed, and another file was changed by a commit
- **THEN** the pending row's text is what is built and the row stays pending; the committed file is built and its row brought to it; every other file and row are equal

Verified by: a kit test of the export against the local stack with one pending row and one newer file

#### Scenario: a draft survives the deploy

- **WHEN** a deploy runs while one record is drafted and unpublished
- **THEN** the build holds the live version, the row's draft is there after, and the admin opens on it

Verified by: a kit test of the export against the local stack with a drafted row, a pending row and a newer file

## ADDED Requirements

### Requirement: A build over rows writes what the deploy projects
With content kept in rows, the build SHALL write the compiled list of declared spaces, checking spaces and teams against the catalog it has made, so the deploy brings the database to the declaration. A publish, which has no disk, SHALL write no file.

#### Scenario: a space is declared
- **WHEN** a site whose content is kept in rows declares a space and is deployed
- **THEN** the deploy projects that space, and a grant on a purchase carries the offer's key

Verified by: `build/spaces.test.mts`
