// Security specification test definitions for the Dirty Dozen payloads against firestore.rules.
// Run with @firebase/rules-unit-testing when local Firestore emulator is available.

export const DIRTY_DOZEN_CASES = [
  {
    name: '1. Unauthenticated read on /users/{userId}/private/info',
    operation: 'get',
    path: '/users/alice/private/info',
    auth: null,
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '2. Cross-user PII read on /users/alice/private/info',
    operation: 'get',
    path: '/users/alice/private/info',
    auth: { uid: 'bob', email_verified: true },
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '3. Post creation with spoofed authorId',
    operation: 'create',
    path: '/posts/post_1',
    auth: { uid: 'bob', email_verified: true },
    data: { id: 'post_1', authorId: 'alice', visibility: 'public', mediaType: 'none', likeCount: 0, commentCount: 0 },
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '4. Post shadow update injecting unauthorized field',
    operation: 'update',
    path: '/posts/post_1',
    auth: { uid: 'alice', email_verified: true },
    data: { isAdmin: true },
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '5. Forged createdAt timestamp on post creation',
    operation: 'create',
    path: '/posts/post_2',
    auth: { uid: 'alice', email_verified: true },
    data: { id: 'post_2', authorId: 'alice', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '6. Friend reading unpublished wiki draft',
    operation: 'get',
    path: '/users/alice/wikis/draft_1',
    auth: { uid: 'bob', email_verified: true },
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '7. Stranger reading published friend-only wiki',
    operation: 'get',
    path: '/users/alice/wikis/pub_1',
    auth: { uid: 'eve', email_verified: true },
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '8. Non-member reading conversation messages',
    operation: 'list',
    path: '/conversations/conv_1/messages',
    auth: { uid: 'eve', email_verified: true },
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '9. Non-leader closing reading room',
    operation: 'update',
    path: '/rooms/room_1',
    auth: { uid: 'bob', email_verified: true },
    data: { status: 'closed' },
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '10. Mutating terminally closed reading room',
    operation: 'update',
    path: '/rooms/closed_room',
    auth: { uid: 'alice', email_verified: true },
    data: { currentPage: 5 },
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '11. Resource poisoning oversized ID',
    operation: 'create',
    path: `/posts/${'x'.repeat(300)}`,
    auth: { uid: 'alice', email_verified: true },
    expected: 'PERMISSION_DENIED'
  },
  {
    name: '12. Deleting another user comment',
    operation: 'delete',
    path: '/posts/post_1/comments/alice_comment',
    auth: { uid: 'bob', email_verified: true },
    expected: 'PERMISSION_DENIED'
  }
];
