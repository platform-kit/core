## Why

A build reads its content from the backend and opens its own pages in a browser to draw their pictures. When the connection to the backend failed, each of those waited on it: every picture took the full thirty seconds and failed, the same pictures were then tried again, and a declaration of a few files took minutes because each file was a request of its own. The log named no step as slow, and nothing ever gave up.

## What Changes

- A share picture is taken once its card is drawn. A call to the backend that never ends no longer holds it.
- Three pictures failing in a row end the step, and the pages keep a picture that exists.
- Content kept in rows is read a folder at a time, and a request for rows has a time limit.
- The deploy's copies of read-aloud model files and voice clips have a time limit each.
- The log says how long each step took and which versions were installed.
- `platformkit rehearse --slow` rehearses a deploy on a failing connection.

## Impact

Specs: `deploy`, `build-steps`, `cloud-content`, `host-rules`, `test-environment`. Code: the share pictures, the pages step, the content store, the step runner, the deploy, the read-aloud module's deploy step, the rehearsal. A site changes nothing.
