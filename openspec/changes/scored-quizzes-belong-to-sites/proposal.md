# Scored quizzes belong to sites

## Why
The framework carries one particular kind of quiz as if every site had it: quiz names fixed in its tables, stages and levels, a report of them in the admin, a book finder built on them, and mail and ad rules that read them. No other site can use any of it. The framework should offer forms and their right-or-wrong scoring, and give every site the places to add a quiz of its own.

## What Changes
- **Added, for any site:** its own kinds of screen in the question runner; its own rules for who an email reaches; its own daily figures and panels on the analytics dashboard; its own fields on a book's companion, with their checks and the words the enrichment writes for them; its own weights for which ad is shown; its own component for the member app; a build step that indexes content by meaning.
- **Removed:** the `instrument` module: its tables, admin figures, member-card line and mail rules; the timed-word, fill-in-the-blank, say-it-aloud and book-list screens; the book finder and its index; the premise fields; the reader and writer of the quiz files; the area and level choices.
- **Unchanged:** forms, workbooks, lesson and chapter quizzes with their scoring, pass marks and retakes; the question runner and recording a run; coaching, chat and trophies in the member app; suggestions from what somebody has read and bought.

## Split
- **PlatformKit:** the added places above, their tests and docs, and the removal.
- **A site that used the module:** takes over those tables under the same names and columns, the screens, the finder, the figures and the rules, in a change of its own. The two are released together: a site is deployed on this version only with its own code in place.

## Impact
Specs: kit-extension-model, kit-principles, instrument (retired), analytics, enrichment, module-manifest, theme-contract, recorded-rounds. A site that names the `instrument` module without one of its own is refused at build, before anything is deployed.
