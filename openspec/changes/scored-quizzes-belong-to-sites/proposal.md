# Scored quizzes belong to sites

## Why
The framework carries a scored-quiz module built for one kind of site: three fixed quiz names its tables accept and its admin reports count, fixed stages and levels, results screens and member-app pages, premise fields on book companions, and tools and ad rules that read them. Another site cannot define its own quiz without changing the framework's database, and gets the first site's quizzes in its admin and app. The framework should offer generic forms, and a site should build any scoring on top of them.

## What Changes
- A sweep of the whole framework for any other feature shaped around one site, listed for the person before any code is written.
- The framework keeps the generic forms module and drops the scored-quiz module: its scoring engine, results screens, answers and results tables, admin reports, member-app pages, fixed stages and levels, the premise fields on book companions, and the build tools, enrichment fields and ad rules that read them.
- Where a site cannot yet add its own member-app pages, app navigation entries, admin report panels, content fields, or tables and functions, the framework gains that extension point, documented and tested.
- A site that used the module keeps working through its own code, and its tables and data are kept: the framework stops declaring them only once the site declares them.

## Impact
Specs: kit-principles, and those of the affected modules (forms, instrument, enrichment, library). Code: `packages/kit/modules/instrument`, `packages/kit/src/instrument`, `packages/kit/theme/src/instrument`, and the files that read them. The rehearsed deploy must pass, and a site's tables must survive the move on a test stack before any production deploy.
