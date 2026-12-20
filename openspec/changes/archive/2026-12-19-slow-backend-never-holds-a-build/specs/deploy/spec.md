## ADDED Requirements

### Requirement: A backend that does not answer cannot hold a deploy

Drawing the share pictures and copying the read-aloud files SHALL never wait without a limit. A share picture SHALL be taken once its card is drawn: the site's own files and the card's images, fonts and styles are waited for, for ten seconds at most, and a call to anywhere else is not. After three pictures in a row fail, no more SHALL be tried in that build, and the build SHALL go on and say so. Each read-aloud model file and voice clip the deploy copies SHALL have a time limit, and one that does not arrive SHALL be reported and left for the next deploy.

#### Scenario: the backend never answers

- **WHEN** a build draws its pictures while every call to a function hangs
- **THEN** each picture is taken as soon as its card is drawn

Verified by: `build/share-images.test.mts`; `platformkit rehearse --slow`

#### Scenario: no picture can be taken

- **WHEN** three pictures in a row fail
- **THEN** the rest are not tried, neither then nor after the pages are written, and the build finishes

Verified by: `build/share-images.test.mts`

#### Scenario: a model file stalls

- **WHEN** a model file stops arriving partway
- **THEN** it is cut off at the limit and named in the log, and the files after it are copied

Verified by: `modules/tts/tests/engines.test.mts`

### Requirement: A deploy's log says what took the time

The deploy SHALL print the versions of Node and the main libraries it runs with, how long each command took, and how long the whole deploy took.

#### Scenario: two deploys compared

- **WHEN** one deploy takes far longer than another
- **THEN** the two logs show which command took the time, and whether the installed versions differ

Verified by: reading the log of a deploy; NOT VERIFIED until the first deploy with it
