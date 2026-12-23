## ADDED Requirements

### Requirement: The theme carries no diagnostics

The theme SHALL ship no diagnostics page, no results sheet and no display part made only for a site's scored tests. The member area at `/app` SHALL be keyed `app` and SHALL hold only the kit's own tabs (trophies, coaching, chat) and the tabs and shell a site registers. Forms, the form runner, coaching, booking, chat and trophies SHALL sit under neutral names. The kit's code, comments, strings, docs, specs, tests and demo SHALL not speak of a diagnostic or a results sheet.

#### Scenario: nothing in the kit names diagnostics

- **WHEN** the kit, the demo, the docs site and the specs are searched for "diagnostic", "results sheet" and an `instrument` folder, ignoring case and leaving aside the database's own `get diagnostics` statement and a compiler's diagnostics
- **THEN** nothing is found

### Requirement: The member area has the tabs its modules give

The member area at `/app` SHALL show the site's own tabs, plus accomplishments, coaching or sessions, and chat, each only while its module is on.

#### Scenario: coaching off

- **WHEN** the coaching module is off
- **THEN** the member area has no chat tab

Verified by: no test yet

## MODIFIED Requirements

### Requirement: Movable Types is complete and switchable

The default theme SHALL cover every module's pages and components — the layout, the landing sections and classic skins, the library and reader, the store and bag, the pricing sections, the `/app` shell and its tabs, the quiz screens, the support widget, the auth modal, the admin's screens — and SHALL render nothing for a module that is off.

#### Scenario: the demo in both themes' states

- **WHEN** the demo runs with every module on, and again with print and store off
- **THEN** every route that remains renders without a missing component, and the phone probe is clean in both

Verified by: the kit's CI (`build/phone-probe.mjs` against the demo)
