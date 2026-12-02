# Security Specification — Radio Westhill Firestore Collections

## 1. Data Invariants

### A. `listener_comments/{commentId}`
1. Every document must have a safe alphanumeric/hyphen/underscore `commentId` (`1..128` chars).
2. Strict keys: `['authorName', 'message', 'episodeCode', 'episodeTitle', 'createdAt']`, with `['authorName', 'message', 'createdAt']` required.
3. `authorName` (`1..50` chars) and `message` (`1..500` chars) are bounded strings; optional `episodeCode` (`<= 16`) and `episodeTitle` (`<= 120`).
4. `createdAt == request.time`.
5. Zero PII; append-only for public listeners (`update` forbidden); `delete` restricted to verified owner (`sebastiangs2012@gmail.com`, `email_verified == true`).

### B. `radio_status/{statusId}` (`statusId == 'live'`)
1. Only `statusId == 'live'` is accessible; `list` is forbidden.
2. Public `get` allowed so any listener can detect live broadcasts (`youtube`, `webrtc`, or `zeno`).
3. Create, update, and delete are strictly restricted to the verified station owner (`email_verified == true`).
4. Strict keys: `['isLive', 'mode', 'sessionId', 'streamUrl', 'showTitle', 'hostName', 'listenerCount', 'updatedAt']`, `mode` in `['youtube', 'webrtc', 'zeno']`, `listenerCount` integer `0..500`, `updatedAt == request.time`.

### C. `radio_status/live/listeners/{listenerId}`
1. `isValidId(listenerId)` (`1..128` safe chars) enforced on single-document operations.
2. Create (public listener join): must pass Master Gate (`get(/databases/$(database)/documents/radio_status/live).data.isLive == true` and `mode == 'webrtc'` and `incoming().sessionId == live.sessionId`), cannot include `answerSdp` or `answeredAt`, and `createdAt == request.time`.
3. Update (broadcaster answer): strictly restricted to verified owner (`email_verified == true`), `affectedKeys().hasOnly(['answerSdp', 'answeredAt'])`, `sessionId`/`offerSdp`/`createdAt` immutable, `answeredAt == request.time`.
4. List & Delete: strictly restricted to verified owner (`list` limited to `<= 50`).

## 2. Adversarial Payloads ("Dirty Dozen")
1. Missing `authorName` or `message` in `listener_comments`.
2. Oversized `authorName` (`51+` chars) or `message` (`501+` chars).
3. Ghost/shadow field (`isAdmin: true` or `verified: true`) on comment, `radio_status/live`, or `listeners`.
4. Spoofed `createdAt` or `updatedAt` timestamp != `request.time`.
5. Unauthenticated `update` or `delete` on `listener_comments`.
6. Owner email with `email_verified == false` attempting `radio_status/live` write or comment `delete`.
7. Non-owner attempting to hijack `radio_status/live`.
8. Invalid `mode` (e.g. `'rtmp'`) or negative/huge `listenerCount` (`-1` or `9999`) on `radio_status/live`.
9. Listener attempting to create a signaling doc when `/radio_status/live` is off-air (`isLive == false`) or with mismatched `sessionId`.
10. Listener pre-injecting `answerSdp` during `create` on `listeners/{listenerId}`.
11. Non-owner attempting to `update` `answerSdp` or `list` active listener offers.
12. Poisoned 1MB `offerSdp` or oversized `listenerId` string.
