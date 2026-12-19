# Firebase Firestore Security Rules — P.K. THE ENGLISH HUB POLL

Only the verified Owner Gmail account (`request.auth.token.email.lower()`) can control polls, start/end live classes, edit or delete `class_history`, block/unblock students, adjust points, or delete leaderboard entries.

## Owner Email Configuration
1. Client UI guard: `src/config/owner.ts` (`OWNER_EMAILS`)
2. Server-side Firestore Rules guard (`firestore.rules`):
   ```
   function isAdmin() {
     return isSignedIn()
       && request.auth.token.email is string
       && request.auth.token.email.lower() in ['pramodshaw29@gmail.com'];
   }
   ```

## Full Rules Snippet (`firestore.rules`)
- `/users/{userId}`: Students can read/create their own profile (`status: 'active'`). Only the Owner (`isAdmin()`) can list all registered students, change `status` (`'active'` / `'blocked'`), or delete a student.
- `/sessions/{sessionId}`: Signed-in students can read live session status. Only the Owner (`isAdmin()`) can start/end a live class, toggle `isPollActive`, pin announcements, or modify scoring rules.
- `/sessions/{sessionId}/answers/{answerId}`: Non-blocked students (`isNotBlocked()`) can submit one immutable vote per question ONLY while `sessionStatus == 'live'` and `isPollActive == true`.
- `/sessions/{sessionId}/leaderboard/{userId}`: Only the Owner (`isAdmin()`) can adjust student points (`+10`, `+50`, `-10`, `-50`, custom), delete an individual entry, or clear the leaderboard.
- `/class_history/{historyId}`: Signed-in users can view saved live/recorded classes. Only the Owner (`isAdmin()`) can create, edit, or delete class history entries.
