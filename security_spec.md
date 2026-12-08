# Security Specification & Payload-First TDD

## 1. Data Invariants
- **PII Isolation**: User email addresses and private preferences live exclusively in `/users/{userId}/private/info` and are only readable/writable by `request.auth.uid == userId`. Public `/users/{userId}` documents contain zero PII.
- **Identity Integrity**: Every created `post`, `comment`, `wiki`, `friendRequest`, `message`, and `room` enforces that `authorId`/`senderId`/`fromUid`/`leaderId` equals `request.auth.uid`.
- **Master Gate & Membership**:
  - Conversation messages can only be read or written by users listed in `get(/databases/$(database)/documents/conversations/$(convId)).data.participantIds`.
  - Published wikis are readable only by the author or approved friends (`exists(/databases/$(database)/documents/users/$(userId)/friends/$(request.auth.uid))`); unpublished drafts (`published == false`) are readable only by the author.
  - Reading room leader controls (`status`, `leaderId`, `readerMode`, `autoScroll`, `youtubePlaying`, `currentPage`, `currentChapterId`) can only be mutated by the current `leaderId`, and once `status == 'closed'`, the room is terminally locked.
- **Temporal Integrity & Path Hardening**: All document IDs are checked with `isValidId()` (`^[a-zA-Z0-9_\-]+$`, `<= 128` chars), and `createdAt`/`updatedAt` timestamps must equal `request.time`.

## 2. Dirty Dozen Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated read on `/users/{userId}/private/info`.
2. Reading another user's `/users/otherUid/private/info` while authenticated as `attackerUid`.
3. Creating `/posts/post1` with `authorId: "victimUid"` (identity spoofing).
4. Updating `/posts/post1` with a shadow field `{"isAdmin": true}` or modifying `authorId`.
5. Creating `/posts/post1` with `createdAt` set to a forged past client timestamp instead of `request.time`.
6. Reading `/users/alice/wikis/draft1` where `published == false` as a friend `bob`.
7. Reading `/users/alice/wikis/pub1` where `published == true` as a stranger `eve` who is not in `alice/friends`.
8. Reading or writing `/conversations/conv1/messages/msg1` by a user not in `conv1.participantIds`.
9. Updating `/rooms/room1` (`status: "closed"`) as a non-leader participant.
10. Updating `/rooms/closedRoom` after `status == "closed"` (terminal state bypass).
11. Injecting a 2KB oversized ID into `/posts/{postId}` (`isValidId` poison test).
12. Deleting another user's post `/posts/alicePost` or another user's comment `/posts/p1/comments/aliceComment`.
