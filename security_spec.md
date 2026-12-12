# Security Specification & Red-Team Payloads

## 1. Data Invariants
1. `clubs/{clubId}`: Only the authenticated, email-verified owner (`request.auth.uid == clubId` and `ownerId == request.auth.uid`) may read, list, create, or update their own club document. `ownerId` and `createdAt` are immutable after creation.
2. `leaderboard/{entryId}`: Contains zero PII (no email, phone, or address). Any authenticated user may read public entries (`isPublic == true`), while only the verified owner (`request.auth.uid == entryId` and `ownerId == request.auth.uid`) may create or update their own ranking record.
3. All string fields enforce explicit `.size()` bounds; all array fields enforce `.size() <= MAX` bounds and element type/shape checks on the first element; all timestamps (`createdAt`, `updatedAt`) strictly require `request.time`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated write to `/clubs/user123`.
2. Unverified email write (`email_verified: false`) to `/clubs/user123`.
3. Identity spoofing: `ownerId` does not match `request.auth.uid`.
4. Path mismatch: Writing to `/clubs/otherUser` while authenticated as `user123`.
5. ID poisoning: Document ID exceeding 128 chars or containing invalid symbols (`../bad`).
6. Shadow/Ghost field injection: Adding `isAdmin: true` to `/clubs/user123` or `/leaderboard/user123`.
7. Timestamp spoofing: Setting `createdAt` or `updatedAt` to a client-supplied past/future Date instead of `request.time`.
8. Immutable field tampering: Updating `ownerId` or `createdAt` on an existing document.
9. Oversized string DoW attack: Sending a 2,000-character `clubName` (limit: 40).
10. Unbounded array DoW attack: Sending 200 items in `ownedPlayers` (limit: 80) or `unlockedCelebrations` (limit: 30).
11. Value poisoning: Setting `elo: "9999"` (string instead of number) or `elo: -500` (negative out-of-range).
12. Blanket query scraping on `/clubs` without scoping `ownerId == request.auth.uid`.
