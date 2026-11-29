# Proposal

## Why

Each funnel decides on its own whether a person belongs in it, so one person can be in two sales sequences at once — a long nurture and a checkout follow-up, say — and receive two conversations side by side. Keeping funnels apart by writing audiences that exclude one another is hand-work every new funnel has to repeat. Most of the time a person should hear one conversation, the most relevant one, at a time; a few funnels, such as a course's welcome series, belong beside the others.

## What Changes

- A funnel may carry `priority` (a whole number, lower first; 100 when absent) and `parallel: true`.
- A person receives a funnel's emails only while no funnel ranked above it, which is not parallel, matches them and has steps left for them. The lower funnel waits — nothing is cancelled — and resumes at its next step once the higher one finishes or the person stops matching it. Ties go by the funnel's name.
- A parallel funnel ignores the ranking and holds no other funnel back.
- The run's report counts the people a funnel holds back for a higher one. The funnel editor sets both, and the list says each funnel's rank or that it runs alongside the others.

## Capabilities

### Modified Capabilities

- `funnels`: one sequence at a time, by priority, unless a funnel runs in parallel.

## Impact

The funnel grammar and compiler, `_shared/marketing.ts`, `funnels-run`, the funnel editor, and the funnels docs.
