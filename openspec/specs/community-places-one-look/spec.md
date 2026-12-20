# community-places-one-look Specification

## Purpose
One look for every place inside the community, so that moving between them moves nothing.

## Requirements

### Requirement: Every community place is drawn to one measure

The community page SHALL define the page width and padding, the card ground, edge, corner and shadow, the gap between cards, and the title face and size, and Home, the Courses place and the sessions SHALL draw with them; a site's own place MAY read them. A page outside the community SHALL keep its own look.

#### Scenario: moving between places

- **WHEN** a member opens Home, the Courses place, the sessions and a place of the site's own in turn
- **THEN** each starts at the same left edge and height, with the same title face and size and the same card ground and corner

Verified by: the five places measured and screenshotted in a browser at 1290 (light and dark) and 390

### Requirement: Every community place that is a page opens with one head

Every community place that is a page (Home, the course, the sessions, a space, Browse spaces and a site's own place) SHALL open with the same head: the same distance below the header and the same left edge, an optional eyebrow drawn in the page eyebrow style and read from the place's strings (empty by default), and the title in the place's title face and size. A place's own controls MAY stand at the head's right. The sessions SHALL wear the sessions inbox's eyebrow, never the community's. An inbox is not a page and does not take this head.

#### Scenario: moving between places

- **WHEN** a member opens Home, the course, the sessions, a space and Browse spaces in turn
- **THEN** each title starts at the same left edge and the same height, in the same face and size, with any eyebrow in the same style above it

Verified by: the places measured and screenshotted in a browser at 1440 (light and dark) and 390

### Requirement: Cards, tags and tabs are drawn one way in the community

Every card in a community place SHALL use the place's card ground, edge, corner and shadow; every small tag SHALL use one tag style, in the body's face and the words' own case; a place's sections SHALL be one underline tab row and a filter one segmented control.

#### Scenario: the sessions and a space

- **WHEN** a member opens the sessions and a space's feed
- **THEN** the booking card and a post are drawn as Home's cards are, and the sessions' sections are the same underline tabs as a space's

Verified by: screenshots of the sessions, a space and Home at 1440 and 390

### Requirement: Every inbox filters by state with one dropdown

Every inbox that lets a reader switch between states of its conversations SHALL offer them in one shared dropdown, each state with its count, its words read from that inbox's strings.

#### Scenario: the tickets queue and the support admin

- **WHEN** staff open the tickets queue and the support admin
- **THEN** each shows the same dropdown in place of its own tabs or filter, and choosing a state shows that state's conversations

Verified by: the dropdown chosen in a browser in each inbox, and the list it leaves checked

### Requirement: Every inbox is drawn as one inbox

Every inbox (the staff's queues, the tickets, a customer's own tickets and the sessions inbox) SHALL open on a toolbar of one row (its name at the interface's size, its state, its one action), with search and filters in one row under it only where it has them, and the open conversation's toolbar SHALL be the list's height. Every text in an inbox SHALL be at least 11px and at least 4.5:1 against its ground, in light and dark. A row SHALL be at most three lines, its last line holding one tag, what is owed (or, on a ticket with nothing owed, how urgent it is), in every inbox alike, never the page somebody wrote from. The open conversation's title bar SHALL hold its title or the person's name and the actions on it, and no data: when it was opened, where it came from, who the contact is, what is owed and why it is held SHALL open behind a Details button, in a modal. A held comment SHALL open as its page's whole discussion, threaded as the page draws it, with a decision and a reply on every comment and no decision for the thread as a whole. An open ticket SHALL show its properties (state, priority, who is on it, the conversations it came from) as one row of small pickers, its description or form answers as the thread's first entry, and choose between a reply and a team note with a switch in the reply box.

#### Scenario: staff move between inboxes

- **WHEN** staff open Support Chat, Support Tickets and the sessions inbox in turn
- **THEN** each list opens on the same one-row toolbar, the list's and the conversation's toolbars rule off at the same height, each conversation's title bar shows only its title and actions with the rest behind Details, and every date, time, reference, count and tag reads at 4.5:1 or more

Verified by: every inbox's text measured in a browser in light and dark, and screenshots at 1440 (light and dark) and 390

### Requirement: An inbox conversation reads as a conversation

An open conversation SHALL be said by days and runs: each day once, on a hairline across the thread; each run of one person's lines headed once by who and when, on the run's side; the lines themselves carrying only what was said. The other side's lines SHALL sit on a raised sheet (lighter than the paper, with a hairline ring) and the reader's own on the accent's tint, both in the ink, at most about 72% of the thread's width. The list SHALL sit a shade under the paper and its open row SHALL be raised as the lines are. What happened rather than was said SHALL be one quiet centred line, and a change that changed nothing SHALL not be shown. A person SHALL show their picture or a generated avatar; no conversation picked SHALL show one quiet line, and a conversation with nothing said yet one quiet line where the first message will land; the composer SHALL be a raised box at the foot of the thread whose send button fills with the ink once there is something to send.

#### Scenario: a host opens a conversation

- **WHEN** a host opens a member's conversation in the inbox
- **THEN** each day is said once on a hairline, each run of lines is headed once by the sender's name and time, and the lines carry no time of their own

#### Scenario: a ticket's state is set to what it already was

- **WHEN** a ticket's timeline holds a status change from Open to Open
- **THEN** the thread shows no line for it

Verified by: screenshots of all six inboxes at 1440 (light, dark) and 390

### Requirement: Comments are moderated where they are

A comment thread SHALL be drawn as a tree wherever it appears, the inbox included. Whoever may moderate a thread SHALL see, on every comment in it, that comment's own decision (publish or refuse a held comment, with the reason it was held; remove a published one) wherever the thread is drawn: the page, the embed and the inbox. Anyone else SHALL see the thread as before. In the inbox the thread SHALL open on the comment its row is about, under a link to the page the comments are on (shortened to one line, whole on hover), and the same link SHALL be in the thread's Details. A comment's reaction palette SHALL open on a press and close on a pick, Escape or a press elsewhere.

#### Scenario: a moderator works through a held reply

- **WHEN** a moderator opens a held reply from the Comments inbox
- **THEN** the page's whole thread opens on that reply, nested as on the page, under the page's address, each comment carrying its own decision, and publishing the reply makes it live and takes it off the list while the thread stays open

Verified by: a browser run publishing a seeded held reply, with the thread's shape, the fold, the palette, the inline reply and the Details lines read from the page; the embed read as a moderator and as a member

#### Scenario: a member reads the same thread

- **WHEN** a member who may not moderate opens the embed
- **THEN** they see no decisions and no other person's held comment
