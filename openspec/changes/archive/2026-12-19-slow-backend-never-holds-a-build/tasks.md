## 1. The build on a failing connection

- [x] 1.1 A card photographed when drawn; three failures in a row end the step; a page keeps a picture that exists. Verified by `share-images.test.mts`.
- [x] 1.2 A folder of rows read in one request, and each request limited. Verified by `store-folder.test.mts`.
- [x] 1.3 A stalled model file or clip cut off and reported. Verified by the read-aloud module's `engines.test.mts`.
- [x] 1.4 The time each step took, and the versions installed, in the log. Verified in the log of the rehearsal; the versions line waits for a host's log.
- [x] 1.5 `platformkit rehearse --slow` passes. Verified: 458 seconds, every picture drawn, each read of the rows one request.
