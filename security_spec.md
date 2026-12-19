# Security Specification & Threat Model — P.K. THE ENGLISH HUB POLL

## 1. Data Invariants
1. **PII Isolation**: User email addresses reside exclusively in `/users/{userId}` and `/admins/{adminId}`. Public leaderboard documents under `/sessions/{sessionId}/leaderboard/{userId}` never store `email`.
2. **Answer Key Secrecy**: Unrevealed answer keys reside exclusively in `/sessions/{sessionId}/answer_key/sheet` (readable only by verified Admin). Students only see `revealedCorrectOption` on `/sessions/{sessionId}` after `showResult == true`.
3. **One-Vote Lock**: Student votes in `/sessions/{sessionId}/answers/{answerId}` are create-only (`allow update, delete: if isAdmin()`), keyed deterministically as `q{questionNo}_{userId}` and verified against an existing parent session and active poll state (`isPollActive == true`).
4. **Role Protection**: Admin actions (`portal_config`, `sessions` mutations, `answer_key`, `chat_feed` writes, `yt_chat` proxy votes) require `isAdmin()` with `email_verified == true`. Students cannot self-elevate to `/admins/{uid}`.
5. **Temporal Integrity**: All `createdAt` and `updatedAt` timestamps must match `request.time`.

## 2. Dirty Dozen Adversarial Payloads
1. Student attempts to read another student's `/users/{otherId}` (PII leak) -> `PERMISSION_DENIED`.
2. Student attempts to write `/admins/{myUid}` to grant self admin access -> `PERMISSION_DENIED`.
3. Unverified email account attempts to spoof admin email -> `PERMISSION_DENIED`.
4. Student attempts to read `/sessions/{sessionId}/answer_key/sheet` during active poll -> `PERMISSION_DENIED`.
5. Student attempts to read `/portal_config/admin_secrets` -> `PERMISSION_DENIED`.
6. Student attempts to vote when `isPollActive == false` -> `PERMISSION_DENIED`.
7. Student attempts to vote with `userId` set to another user's UID (Identity Spoofing) -> `PERMISSION_DENIED`.
8. Student attempts to update their existing vote document in `/answers/` to change option -> `PERMISSION_DENIED`.
9. Student injects an extra ghost field (`isAdmin: true`) into `/users/{uid}` or `/leaderboard/{uid}` -> `PERMISSION_DENIED`.
10. Attacker passes 1500-char garbage string as `sessionId` or `answerId` -> `PERMISSION_DENIED`.
11. Student attempts to spoof `createdAt` in `/answers/` to fake `responseMs` or timestamp -> `PERMISSION_DENIED`.
12. Student attempts to modify `/sessions/{sessionId}` (`isPollActive`, `revealedCorrectOption`, `counts`) -> `PERMISSION_DENIED`.
