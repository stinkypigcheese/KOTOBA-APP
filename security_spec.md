# Kotoba Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Strict Ownership**: Every document under `/users/{userId}` and `/users/{userId}/entries/{entryId}` is exclusively readable and writable by the verified authenticated user whose `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. **Parent Anchor (Master Gate)**: A vocabulary entry under `/users/{userId}/entries/{entryId}` can only be created, read (`get`), updated, or deleted if the parent `/users/{userId}` document exists (for `list`, ownership is strictly enforced via `resource.data.ownerId == request.auth.uid && request.auth.uid == userId` without `get()`/`exists()` to avoid O(n) read amplification).
3. **No PII Leakage**: `/users/{userId}` stores only `uid`, `displayName`, `createdAt`, `updatedAt` (never email/phone/address) and disallows all non-owner reads and collection-wide `list` queries.
4. **Blueprint-Synchronized Schema**: Every string field enforces exact `minLength`/`maxLength` limits from `firebase-blueprint.json`. `mastery` is restricted to `['New', 'Review', 'Mastered']`. No unknown shadow fields are permitted.
5. **Temporal & Identity Immutability**: `createdAt` must equal `request.time` on create and remain immutable on update. `updatedAt` must equal `request.time` on create and update. `id` and `ownerId` must match path/auth and remain immutable on update.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated Read**: `get(/users/alice/entries/word1)` with `auth == null`.
2. **Unverified Email Write**: `create(/users/alice/entries/word1)` with `auth.uid == 'alice'` and `email_verified == false`.
3. **Cross-User Read (PII/Data Isolation)**: `get(/users/alice/entries/word1)` with `auth.uid == 'bob'`.
4. **Cross-User List**: `list(/users/alice/entries)` with `auth.uid == 'bob'`.
5. **Identity Spoofing on Create**: `create(/users/alice/entries/word1)` with `ownerId: 'bob'`.
6. **Shadow Field Injection**: `create(/users/alice/entries/word1)` with extra key `isAdmin: true`.
7. **ID Poisoning (Path Traversal / Oversized ID)**: `create(/users/alice/entries/bad$id..)` or 200-char ID.
8. **Value Poisoning (Oversized Kana)**: `create(/users/alice/entries/word1)` with `kana` length > 160 chars.
9. **Invalid Mastery Enum**: `update(/users/alice/entries/word1)` setting `mastery: 'Fluent'`.
10. **Immutable Field Tampering**: `update(/users/alice/entries/word1)` modifying `createdAt` or `ownerId`.
11. **Client Timestamp Forgery**: `create(/users/alice/entries/word1)` with client-supplied `createdAt != request.time`.
12. **Orphaned Entry Without Parent User Doc**: `create(/users/alice/entries/word1)` when `/users/alice` does not exist.
