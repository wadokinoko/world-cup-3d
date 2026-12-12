/**
 * Security rules verification harness specification for Dirty Dozen payloads.
 * Validates schema boundaries, identity integrity, immutable fields, and query scoping.
 */
export interface DirtyDozenCheck {
  id: number;
  name: string;
  collection: 'clubs' | 'leaderboard';
  expected: 'PERMISSION_DENIED';
  reason: string;
}

export const DIRTY_DOZEN_CHECKS: DirtyDozenCheck[] = [
  { id: 1, name: 'Unauthenticated club write', collection: 'clubs', expected: 'PERMISSION_DENIED', reason: 'isSignedIn() is false' },
  { id: 2, name: 'Unverified email club write', collection: 'clubs', expected: 'PERMISSION_DENIED', reason: 'email_verified != true' },
  { id: 3, name: 'OwnerId spoofing on create', collection: 'clubs', expected: 'PERMISSION_DENIED', reason: 'incoming().ownerId != request.auth.uid' },
  { id: 4, name: 'Cross-user club write', collection: 'clubs', expected: 'PERMISSION_DENIED', reason: 'clubId != request.auth.uid' },
  { id: 5, name: 'ID poisoning with invalid characters', collection: 'leaderboard', expected: 'PERMISSION_DENIED', reason: 'isValidId() rejects non-alphanumeric chars' },
  { id: 6, name: 'Shadow field injection (isAdmin)', collection: 'clubs', expected: 'PERMISSION_DENIED', reason: 'keys().hasOnly() rejects unknown fields' },
  { id: 7, name: 'Timestamp spoofing', collection: 'leaderboard', expected: 'PERMISSION_DENIED', reason: 'updatedAt != request.time' },
  { id: 8, name: 'Immutable createdAt mutation', collection: 'clubs', expected: 'PERMISSION_DENIED', reason: 'incoming().createdAt != existing().createdAt' },
  { id: 9, name: 'Oversized clubName string', collection: 'leaderboard', expected: 'PERMISSION_DENIED', reason: 'clubName.size() > 40' },
  { id: 10, name: 'Unbounded array payload', collection: 'clubs', expected: 'PERMISSION_DENIED', reason: 'ownedPlayers.size() > 80' },
  { id: 11, name: 'Invalid elo type or negative value', collection: 'leaderboard', expected: 'PERMISSION_DENIED', reason: 'elo is not number or < 0' },
  { id: 12, name: 'Unscoped clubs list query', collection: 'clubs', expected: 'PERMISSION_DENIED', reason: 'resource.data.ownerId != request.auth.uid' }
];
