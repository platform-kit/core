## ADDED Requirements

### Requirement: Written pages share one answer, and the wait has an end
While a build writes its pages, a question of the backend that several pages ask SHALL be asked once and its answer shared by them. A page SHALL wait at most 20 seconds for an answer; one that does not come, or fails, SHALL leave the page written with the placeholder that part already has, never with a statement that there is nothing, and the browser SHALL ask when the page is opened. After three pages in a row go unanswered the build SHALL stop asking and say so, still drawing the answers it has. The build SHALL name the pages that took over a second.

#### Scenario: a course of many lessons
- **WHEN** a build writes the overview and every lesson of a course
- **THEN** the backend is asked for the course once

#### Scenario: the backend does not answer
- **WHEN** no question is answered while the pages are written
- **THEN** three pages wait to the limit, the rest are written without asking, and the build finishes

Verified by: `page-server-wait.test.mts`; `platformkit rehearse --slow`
