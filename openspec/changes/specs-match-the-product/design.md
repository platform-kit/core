# Design

## Context

Counted on 2026-12-19: 81 changes not filed. 56 have every task ticked, and none of the 138 requirements they add is in the main specifications. 25 have open tasks, of which about 5 describe finished or moved work, 2 wait on a decision, 9 need only a last check and 9 hold real work.

## Decisions

**Settle by evidence.** A tick needs a test, a stored result or a rendered state, named beside it. A ticked task is not taken as proof that the thing works: the first change settled had shipped and did not.

**One change at a time.** Each is a conversation with the maintainer, because some hold a decision that only they can make. The next one starts when the last is agreed.

**File in date order.** Several finished changes touch the same specification. Filing them oldest first keeps the newest wording.

**A check, not a rule to remember.** The guide already says to file a finished change. The check says which ones are not. It is added last: until the finished ones are filed it would only fail.

## Deliberately not built

No tool that judges whether a task is true. It would read the same files a person does and be believed more.

## Risks

- A filed specification may be out of date the day it is filed, if a later change altered the behavior without a requirement. Each is read against the code as it is filed.
