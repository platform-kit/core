# courses Specification

## Purpose
Courses: sections and lessons in order, released over time and tracked to completion, with certificates — on pages of their own or as a place of the community. The database alone decides what is open to a reader and hands out a lesson's text.

## Requirements

### Requirement: A course is sections and lessons in order

With the `courses` module on, a site SHALL be able to publish courses, each with a title, description, image, sections and lessons in order. A lesson SHALL be either its own text and media (video, audio, downloads) or a pointer to an existing book chapter, article, form or session type, named by id. Courses SHALL be edited in the admin's course builder, with sections and lessons reordered by dragging, and SHALL follow the site's deployment shape for drafts and publishing. With the module off, every course page, admin screen, email and table SHALL be absent.

#### Scenario: a lesson that points at a chapter

- **WHEN** a lesson points at a book chapter and the chapter is renamed
- **THEN** the lesson still opens that chapter

Verified by: `packages/kit/modules/courses/tests/courses.test.mts`

### Requirement: Getting into a course creates an enrollment

A course SHALL be reachable by purchase, by a membership tier that includes it, or free to signed-in readers, using the site's access rules. The first time a person gains access, an enrollment SHALL be created as its own record, holding the person, the course, the cohort if any, and when it started and completed. Losing access SHALL close the lessons but keep the enrollment and its progress, and regaining access SHALL resume it.

#### Scenario: a refund and a return

- **WHEN** a buyer finishes three lessons, is refunded, then buys again
- **THEN** the lessons close after the refund, and after the second purchase the same enrollment reopens with three lessons complete

Verified by: `packages/kit/modules/courses/tests/courses-db.test.mts`

### Requirement: The server decides which lessons are open

A course SHALL release its lessons all at once, one lesson or section every N days from enrollment, or on fixed cohort dates, and MAY require each lesson to be complete before the next opens. One database rule SHALL answer, per enrollment, which lessons are open and why each closed one isn't. A closed lesson's text and media SHALL never be sent to the reader.

#### Scenario: a lesson not yet released

- **WHEN** a reader enrolled yesterday requests a lesson that opens in a week
- **THEN** the answer says when it opens, and none of its text or media is sent

Verified by: `packages/kit/modules/courses/tests/courses-db.test.mts`

### Requirement: Lessons and courses are completed and certified

A lesson SHALL complete when the reader marks it done, or finishes the chapter it points at. A form lesson SHALL complete, without any action from the reader, the moment they finish the form, or pass it where it is scored. A course SHALL complete when every required lesson is complete; completion SHALL award the course's achievement where achievements are on, and SHALL issue a certificate where the course offers one. A certificate SHALL have a public address showing the person's name, the course and the date to anyone, and SHALL be downloadable as a PDF.

#### Scenario: the last lesson

- **WHEN** a reader completes the last required lesson
- **THEN** the enrollment is complete, the achievement is awarded, and a certificate answers at its public address

Verified by: `build/courses-db.test.mts` and `build/courses.test.mts` in a browser

#### Scenario: a quiz passed

- **WHEN** an enrolled reader finishes an open form lesson's scored form with at least its pass mark
- **THEN** the lesson is recorded done by the server as the response completes, and finishing the course's last required lesson this way completes the course

Verified by: `build/courses-db.test.mts`

#### Scenario: a quiz not passed

- **WHEN** a reader finishes a scored form below its pass mark
- **THEN** the lesson stays open and not done

Verified by: `build/courses-db.test.mts`

### Requirement: Readers and staff see where everyone is

A reader SHALL have a library at `/courses`:

- the course they were last active in, with its next open lesson, first;
- then their courses in progress;
- then the courses they finished, each with its certificate where it has one;
- then every other published course, with what getting in takes (free, a membership or a purchase).

A guest SHALL see the catalogue alone.

A course page SHALL show:

- the reader's progress and next step beside the curriculum;
- each section with how many of its required lessons are done;
- each lesson marked with its kind and with what it carries (video, audio, files), and with whether it is done, open or closed and why;
- the course's description and its curriculum as two tabs, Overview and Contents, with the reader's card beside both. Overview SHALL open first for someone not enrolled and Contents for someone enrolled, and the open tab SHALL be kept in the address. A course with no description beyond its opening paragraph SHALL show its curriculum without tabs.

A lesson SHALL open in a player:

- with the curriculum beside it, or behind a control on a phone;
- with the course's progress, previous and next;
- with one action that finishes the lesson and opens the next open one.

Finishing a course's last required lesson SHALL say so in the player and offer the certificate where there is one.

The app area SHALL NOT carry the reader's courses, and `/app/courses` SHALL forward to `/courses`.

Administrators SHALL see each course's enrollments, each person's progress, completion rates and the lesson where people stop most. Readers SHALL get an email when a lesson opens after they started (once per lesson, and at most one lesson email a day to a person) and when they finish.

#### Scenario: a new lesson opens

- **WHEN** a drip course opens a lesson for somebody enrolled before it opened
- **THEN** one email is owed for it, the next lesson waits until the following day, and no lesson is owed twice

Verified by: `packages/kit/modules/courses/tests/courses-db.test.mts`

#### Scenario: the library for a reader part way through

- **WHEN** a signed-in reader who has started one course and finished another opens `/courses`
- **THEN** the course in progress leads, naming its next lesson, the finished course is listed with its certificate, and the courses they are not in follow with what getting in takes

Verified by: `packages/kit/modules/courses/tests/courses-db.test.mts` (what `courses_list` answers) and the library rendered at 1280 and 390 px, light and dark

#### Scenario: complete and continue

- **WHEN** a reader presses Complete and continue on an open lesson
- **THEN** the lesson is recorded done and the player opens the next open lesson; on the last required lesson, it shows the course complete instead

Verified by: the player driven in a browser on the demo

#### Scenario: the app area's address

- **WHEN** somebody opens `/app/courses`, including on a site whose own place claims `/app`
- **THEN** they arrive at `/courses`

Verified by: `packages/kit/modules/courses/tests/courses.test.mts`

#### Scenario: a course page's tabs

- **WHEN** a guest, and then an enrolled reader, opens a course whose page has a description
- **THEN** the guest sees the Overview tab open and the enrolled reader sees Contents, each with the reader's card beside it, and a course with no description shows its curriculum without tabs

Verified by: the course page rendered at 1280 and 390 px, light and dark, for a guest, an enrolled reader and a course without a description

### Requirement: Courses live on their own pages and in the community

Courses SHALL have pages of their own at `/courses`. Where the spaces and network modules are on, Courses SHALL also be a place in the community's navigation, at `<community>/courses`, with the same library, overview and player in the community's frame. The library, overview and player SHALL be the same component, the same data and the same rules in both places. A certificate SHALL keep its public address. A site that sets `courses.where` SHALL be refused, by name, with what replaced it. No site SHALL register a place of its own called `courses`.

#### Scenario: a course in the community

- **WHEN** a site with the community on opens its community
- **THEN** Courses is a row of its navigation, `<community>/courses/<slug>` draws the course in the community's frame with Courses selected, and `/courses/<slug>` still draws it on a page of its own

Verified by: `packages/kit/modules/courses/tests/courses.test.mts` (the place and its claim) and the demo rendered at 1280 and 390 px

#### Scenario: a community with no network

- **WHEN** a site has courses on and the network module off
- **THEN** courses have their own pages only, and the community's navigation has no Courses row

Verified by: `packages/kit/modules/courses/tests/courses.test.mts`

### Requirement: A lesson may be of a kind the site registers

A course file SHALL be able to name, as a lesson's `kind`, any kind the site registers in `courses.kinds` as well as the kit's own. The build SHALL refuse a lesson whose kind is neither, naming the lesson and the kind, and SHALL run the registered kind's check of the lesson's `ref` where it has one. The player SHALL render a registered kind's lesson with the site's component, given the lesson, its `ref` and the reader's enrollment. The component SHALL complete the lesson as a reader marks a text lesson complete, and the server SHALL record it the same way, subject to the same opening, ordering and drip rules.

#### Scenario: a site's lesson in a course

- **WHEN** the demo registers its self-rating kind and a demo course names a lesson of it
- **THEN** the build accepts the course, the player shows the self-rating where the lesson's words would be, finishing it marks the lesson complete, and the next lesson opens as after any other

Verified by: `packages/kit/modules/courses/tests/courses.test.mts` and the demo course in the player

#### Scenario: a kind nobody registered

- **WHEN** a course names a kind that is neither the kit's nor registered
- **THEN** the build refuses the course, naming the lesson and the kind

Verified by: `packages/kit/modules/courses/tests/courses.test.mts`

### Requirement: A section can show a site kind's measure

A registered kind MAY provide a progress measure. Where a section holds a lesson of such a kind, the section's bar and percentage in the player's sidebar and the course outline SHALL show that measure for the reader (a number from 0 to 100, or nothing yet), in place of lessons done out of lessons total. The course's completion, certificate and overall percentage SHALL still count lessons.

#### Scenario: a measured section

- **WHEN** a section holds a lesson whose kind measures the reader at 40
- **THEN** that section's bar reads 40% while the course's overall percentage still counts lessons done

Verified by: the demo's self-rating kind, whose measure is the reader's rating, in the player at 1280 px and 390 px

### Requirement: A lesson marks its key ideas as the e-book does

A lesson's text and a course's description SHALL draw the house marks, `==text==` with an optional colour (`{sun}`, `{leaf}`, `{sky}`, `{ocean}`, `{ember}`; sun by default), exactly as the e-book reader draws them: a wavy coloured underline, with no background. A mark SHALL keep the markdown inside it.

#### Scenario: a marked line in a lesson

- **WHEN** a lesson's text contains `==You choose, and God does the work.=={sun}`
- **THEN** the player shows the sentence with the sun wave under it and without the markup

Verified by: a lesson rendered in the player at 1280 px light and 390 px dark, and a book in the e-book reader still drawing its marks

### Requirement: A quiz runs in its lesson and keeps its score

A form lesson SHALL show its form inside the lesson player, after the lesson's own text, and SHALL NOT send the reader to another page to answer it. When the reader finishes it, the player SHALL show the result in place of the form's own end:

- passed, or an unscored form finished: the score where it is scored, the lesson complete, and the way on to the next lesson;
- not passed: the score, the pass mark and a way to try again.

A form lesson already passed SHALL show the reader's best score and SHALL let them take it again; another attempt SHALL NOT undo the completion. The course SHALL show, against each scored form lesson in the curriculum, the reader's best score. Administrators SHALL see, for each person enrolled, their best score on each scored form lesson and how many attempts they made.

#### Scenario: answering in the lesson

- **WHEN** a reader opens an open form lesson and answers the form to its end with enough right answers
- **THEN** the form ran inside the player, the player says it is passed with the score, the curriculum marks the lesson done with that score, and the next lesson is offered

Verified by: the player driven in a browser on the demo, at 1280 and 390 px, light and dark

#### Scenario: trying again

- **WHEN** a reader finishes the form below its pass mark and chooses to try again
- **THEN** the form starts again from its first question in the lesson, and passing it then completes the lesson

Verified by: the player driven in a browser on the demo

#### Scenario: the staff's view

- **WHEN** an administrator opens a course's enrollments
- **THEN** each person shows their best score on each scored form lesson and how many attempts they made

Verified by: `build/courses-db.test.mts`

### Requirement: The curriculum shows progress and pass or fail at every level

In the lesson player's curriculum and on the course overview, every lesson SHALL show one state: done, a quiz passed (with its score), a quiz attempted and not yet passed (with the best score), open, or closed. Every section SHALL show how many of its required lessons are done, a bar of that progress, and a mark when all of them are.

#### Scenario: a quiz not yet passed

- **WHEN** a reader has finished a scored form lesson's form below its pass mark
- **THEN** the curriculum shows that lesson as not yet passed with the best score, distinct from done and from open

Verified by: the player and the overview rendered on the demo at 1280 and 390 px, light and dark

### Requirement: Every quiz passed earns an achievement

Each scored form lesson of a published course SHALL have an achievement, declared by the achievements push from the course file: titled after the lesson's section unless the lesson's `achievement` gives a title, a line and an icon of its own, and absent where it says `achievement: false`. The first time a reader passes that lesson, the server SHALL record a `quiz_passed` event naming the course and the lesson, and the achievements module SHALL award the achievement from it. No client SHALL be able to award it. The player SHALL name the achievement when the quiz is passed, and the achievement SHALL have its own page.

#### Scenario: passing a quiz

- **WHEN** an enrolled reader passes a quiz lesson for the first time
- **THEN** a `quiz_passed` event is recorded, the reader holds that quiz's achievement, and a second pass records no second event

Verified by: `build/courses-db.test.mts`

#### Scenario: the declaration

- **WHEN** the achievements push runs over a site whose course has scored form lessons
- **THEN** each has an achievement titled after its section, one with its own `achievement` uses that, and one that says `achievement: false` has none

Verified by: `build/courses.test.mts`

### Requirement: A lesson can carry a workbook form

A text lesson SHALL be able to name a form in the course file, shown in the lesson under its text. The course file SHALL say whether answering is required (`answers: required`) or optional (`answers: optional`, the default). With required answers, the lesson SHALL NOT complete until the form is finished. With optional answers, it SHALL complete as a text lesson does. The build SHALL refuse a lesson naming a form that doesn't exist.

#### Scenario: required answers

- **WHEN** a reader opens a lesson whose form is required and presses Complete before finishing the form
- **THEN** the lesson is not completed and the player points them to the form; once the form is finished, the lesson completes

Verified by: `build/courses-db.test.mts` and the player in a browser

### Requirement: A course has a workbook

Each course SHALL have a workbook page for the reader, at `<course>/workbook`, showing every workbook answer they have given in the course by module and lesson, in course order, with lists in their order. It SHALL print cleanly and be linked from the course page and the player.

#### Scenario: the reader's workbook

- **WHEN** a reader who has answered forms in two modules opens the workbook
- **THEN** both modules' answers appear under their lessons in course order, and the page prints without the site's navigation

Verified by: the demo's workbook rendered at 1280 and 390 px, light and dark, and printed to PDF

### Requirement: A reader shares a workbook with a coach

A reader's workbook answers SHALL be private to them by default. A coach here is anyone the site has given the platform's `coach` or `provider` role. A reader SHALL be able to share a course's workbook with a particular coach, and to withdraw it. A coach SHALL be able to read the workbooks shared with them, and SHALL NOT be able to read any others. Each share SHALL be a record of its own, with the reader, the coach, the course, and when it was granted and withdrawn.

#### Scenario: sharing and withdrawing

- **WHEN** a reader shares their workbook for a course with one coach, and later withdraws it
- **THEN** while it is shared, that coach can read it and another coach cannot; after it is withdrawn, neither can

Verified by: `build/courses-db.test.mts`

### Requirement: A library of one course opens the course

Where the library has exactly one course for the reader, `/courses` and `<community>/courses` SHALL show that course's overview in place of the library, at the library's own address, without forwarding. The page's canonical link SHALL name the course's own address. The overview SHALL NOT offer a way back to all courses in this case. With two or more courses the library SHALL show as before, and with none it SHALL show its empty state.

#### Scenario: a site with one course

- **WHEN** a guest, and then a reader enrolled in it, opens `/courses` and `<community>/courses` on a site with one published course
- **THEN** each sees the course's overview with its curriculum and the right next step for them, the address is unchanged, the community's navigation stays, and there is no link back to all courses

Verified by: the demo rendered with one course at 1280 and 390 px, light and dark

#### Scenario: a second course

- **WHEN** a second course is published
- **THEN** both addresses show the library again

Verified by: the demo rendered with its courses

### Requirement: A quiz says what a failed attempt retakes

A scored form with a pass mark SHALL accept `#! on-failure = retake-all | retake-missed`; `retake-all` SHALL be the default. With `retake-all`, an attempt after a failed one SHALL ask every question. With `retake-missed`, an attempt after a failed one SHALL ask only the scored questions answered wrong in that attempt, SHALL carry its right answers into the new attempt, and SHALL grade the new attempt on every scored question. The setting SHALL be refused on a form without a pass mark, on a workbook form, and on a form allowing one response.

#### Scenario: only the missed questions

- **WHEN** a reader fails a `retake-missed` quiz with 19 of 25 and starts again
- **THEN** only the six questions they got wrong are asked, and answering them all right scores 25 of 25 and passes

Verified by: a course quiz lesson driven in a browser

#### Scenario: the whole quiz by default

- **WHEN** a reader fails a quiz that does not set `on-failure` and starts again
- **THEN** every question is asked

Verified by: a course quiz lesson driven in a browser

#### Scenario: a setting that cannot apply

- **WHEN** a form sets `on-failure` without a pass mark, or alongside `workbook` or `once`
- **THEN** the form's parse reports an error on that line

Verified by: `build/forms.test.mts`
