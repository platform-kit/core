# Design

## The tables are a site module's
A site's `src/modules/<key>/` folder already carries a schema, functions and integrations with other modules. The old tables move into one, unchanged. A site's integration file is assembled only when both modules are on, as the framework's own are.

## Site hooks in the database
A site's schema may not redefine a framework function. The exception is a function the framework declares for that purpose, marked `-- site hook` on the line above it; it answers nothing until a site declares it again. There are three:
- `site_audience_rule(user, key, value)`: does this person match the site's own rule. An audience writes its rules under `site:`, and each key goes to this function with its value as written. `interest` asks it too, with the topic.
- `site_last_active(user)`: activity the framework cannot see.
- `site_series(since)`: the site's own figures, one row per day and key, which join the dashboard's series.

## In the browser
- The runner takes `kinds`, a record of screen name to component, over its own.
- `app.shell` names the component the member app mounts in place of the framework's.
- `analytics.panels` entries with `on: 'dashboard'` are drawn on the dashboard's Content tab and handed the days and audience; `analytics.metrics` names the figures `site_series` returns.
- `funnels.audience` names a module of the site's rules: a label, a hint, and either choices or a component.
- `recommendations.module` may export `weights()` (topic slug to weight, for ads), `revision` (a ref that changes when the site knows more about the reader) and `load()`.

## Content fields
The site's `collections` module may export `fields`, extra schema fields per framework collection. Its `admin.models` module may export `fields` and `checks` the same way for the editor. The enrichment's briefs module may export `LINES`: the fields, and what to tell the model about them.

## Recordings
`instrument.record` becomes `recording.runs`. A recording's `source` is any slug, and only a form's may be read by staff.
