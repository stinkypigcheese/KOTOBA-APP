import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { FIELD_LIMITS } from './src/types/kotoba';
import { isValidEntryId, validateKotobaEntry } from './src/utils/kotobaLogic';

// Phase 0 Security Specification Verification:
// Verifies firestore.rules contains all required Eight Pillars guards and
// that the Dirty Dozen adversarial payloads are rejected by our blueprint schema rules.

const rulesContent = fs.readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');

test('firestore.rules enforces global default-deny, verified ownership, parent anchor, and secure list queries', () => {
  assert.match(rulesContent, /rules_version\s*=\s*'2';/);
  assert.match(rulesContent, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
  assert.match(rulesContent, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesContent, /allow list:\s*if false;/);
  assert.match(rulesContent, /exists\(\/databases\/\$\(database\)\/documents\/users\/\$\(userId\)\)/);
  assert.match(rulesContent, /allow list: if isVerifiedOwner\(userId\)[\s\S]*existing\(\)\.ownerId == request\.auth\.uid;/);
  assert.match(rulesContent, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesContent, /incoming\(\)\.updatedAt == request\.time/);
  assert.match(rulesContent, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
  assert.match(rulesContent, /incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly\(/);
});

test('Dirty Dozen adversarial payloads fail schema validation (ID poisoning, oversized strings, bad enum)', () => {
  // Payload 7: ID poisoning
  assert.equal(isValidEntryId('bad$id..'), false);
  assert.equal(isValidEntryId('a'.repeat(FIELD_LIMITS.idMax + 1)), false);

  // Payload 8: Oversized kana (> 160 chars)
  const oversizedKana = validateKotobaEntry({
    kana: 'あ'.repeat(161),
    romaji: 'test',
    meaning: 'test',
    week: 'Week 1',
    category: 'Nouns',
    mastery: 'New',
  });
  assert.equal(oversizedKana.valid, false);

  // Payload 9: Invalid mastery enum
  const invalidMastery = validateKotobaEntry({
    kana: 'テスト',
    romaji: 'tesuto',
    meaning: 'test',
    week: 'Week 1',
    category: 'Nouns',
    mastery: 'Fluent' as never,
  });
  assert.equal(invalidMastery.valid, false);
});
