## MODIFIED Requirements

### Requirement: Each kind of thing has the editor it deserves

The admin SHALL edit: a book's body by chapter (`ChapterEditor`, one TipTap instance for the open chapter, every other chapter byte-identical), its introduction and share image as fields, its print block on the Print editions page; a companion as chapters and Summary · Essence · Quiz tabs (`CompanionEditor`); results copy and UI strings as string groups (`StringsEditor`); a site's own content through the sections and models it registers (`admin.sections`, `admin.models`), a model of its own able to extend one of the kit's with fields; a landing page as a page builder (`PageBuilder`: blocks with a sketch of their layout, a gallery of the section types to add from — `SectionPicker` — a form per section drawn from its zod schema by the kit's own renderer, `SectionFields`, drag to reorder, and a live preview the builder points at and that points back); an experiment as a cards view with actions and a variants editor; an email as the Templatical designer with Test; a funnel as Audience · Emails · Settings with the audience as its own controls (`AudienceEditor`), chat steps as trigger rows and a choice tree (`ChatPromptEditor`, `ChoiceTree`), a span as number and unit (`SpanField`); a blast as Email · Audience · Send with a count and a confirm; the print block as five panels with live quotes and the book to turn; print orders and the support inbox live.

#### Scenario: a grammar shown

- **WHEN** any editor asks for a value as the text of its file grammar
- **THEN** it is a fault (admin-editing)

Verified by: `admin-editing`
