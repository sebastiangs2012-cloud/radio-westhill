# Security Specification — Radio Westhill Listener Comments

## 1. Data Invariants
1. Every document in `listener_comments/{commentId}` must have a safe alphanumeric/hyphen/underscore `commentId` (`<= 128` chars).
2. Every comment must strictly contain only `['authorName', 'message', 'episodeCode', 'episodeTitle', 'createdAt']`, with `['authorName', 'message', 'createdAt']` required.
3. `authorName` must be a non-empty string (`1..50` chars); `message` must be a non-empty string (`1..500` chars).
4. Optional `episodeCode` (`<= 16` chars) and `episodeTitle` (`<= 120` chars) must be strings if present.
5. `createdAt` must strictly equal `request.time` (server timestamp).
6. Comments contain zero PII (no emails, user IDs, phone numbers, or addresses).
7. Comments are append-only for public listeners: updates are forbidden (`allow update: if false`), and deletion is strictly restricted to the verified station owner (`sebastiangs2012@gmail.com` with `email_verified == true`).

## 2. Adversarial Payloads ("Dirty Dozen")
1. Missing `authorName`.
2. Empty `authorName` (`""`).
3. Oversized `authorName` (`51+` chars).
4. Missing `message`.
5. Oversized `message` (`501+` chars).
6. Wrong type for `message` (number or object instead of string).
7. Ghost/shadow field (`isAdmin: true` or `verified: true`).
8. Spoofed `createdAt` timestamp (client-supplied past/future timestamp != `request.time`).
9. Oversized `episodeCode` (`17+` chars) or `episodeTitle` (`121+` chars).
10. Unauthenticated or non-owner `update` attempt on an existing comment.
11. Unauthenticated or non-owner `delete` attempt on an existing comment.
12. Owner email without `email_verified == true` attempting `delete`.
