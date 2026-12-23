## ADDED Requirements

### Requirement: One service model

Every read-aloud service, cloud or in-browser, SHALL be an entry in one list of the site's services, each with its kind, its voices and one switch for the whole site; the kit's own engine SHALL be one of them, on unless switched off. A site MAY have several cloud services. The service read first SHALL be named apart from the switches and SHALL NOT turn a service on. The earlier provider, engine and browser settings SHALL be read into the same list. An article or a book MAY turn any service on or off for itself. Inside the kit every voice SHALL be known by its service and its name together, in the picker, the reader's remembered choice, the recording's name, the allow-list and the speech function, and the reader SHALL see only the voice's label and its service's credit. One implementation SHALL make, find, continue and join a recording for any service over a list of pages, and every player SHALL use it.

#### Scenario: two services with a voice of the same name

- **WHEN** two services on for an item each have a voice with the same name
- **THEN** the picker shows both, each with its service's credit, and each reads in its own service

#### Scenario: an article and a book read the same way

- **WHEN** a reader plays an article and a book chapter with the same services on
- **THEN** both list the same voices and both are made, found and continued by the same implementation
- **Verified by:** unit tests of the service list and the voice pairs, and browser inspection of an article and a book

### Requirement: A cloud service names how it is reached and its model

A cloud service SHALL name how it is reached: an OpenAI-shaped speech endpoint (text in, an audio file out), the default, or OpenAI's Realtime API (a websocket session that streams raw audio). The model SHALL be the site's setting and SHALL NOT be fixed by the kit; a service configured before the model had to be named SHALL keep the model it had. A part made through the Realtime API SHALL be kept as every other part is, so the player joins it with the rest. The speech function SHALL serve every cloud service the site has, each with its own model, key and adapter, and SHALL refuse a service or a voice not on for the item before anything is spoken. The copilot's voice SHALL reach a service the same two ways, with the model a setting.

#### Scenario: one service on the speech endpoint, one on the Realtime API

- **WHEN** a site has a cloud service reached as `speech` and another reached as `realtime`, and a reader plays a part in each
- **THEN** the first is asked of the speech endpoint and the second of a Realtime session told to read the words as written, each with its own model and key, and both parts are kept and play
- **Verified by:** `modules/tts/tests/tts-speak.test.mts`, `modules/tts/tests/realtime.test.mts`, and one part made by the live service on the dev site

#### Scenario: a service off for the item

- **WHEN** an item turns a cloud service off for itself and a request asks that service for one of its parts
- **THEN** the speech function refuses it before calling the service
- **Verified by:** `modules/tts/tests/tts-speak.test.mts`

#### Scenario: the copilot on the Realtime API

- **WHEN** the copilot's speech is set to the Realtime API with a model named
- **THEN** its voice streams as PCM at the session's rate, and a session refused before any audio is answered as a refusal without the credential
- **Verified by:** `modules/copilot/tests/copilot.test.mts`
