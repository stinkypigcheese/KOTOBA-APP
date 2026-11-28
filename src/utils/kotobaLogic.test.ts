import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarterEntries, FIELD_LIMITS } from '../types/kotoba';
import {
  computeSessionProgress,
  extractSpokenJapanese,
  filterEntries,
  getUniqueCategories,
  getUniqueWeeks,
  isValidEntryId,
  mergeImportedEntries,
  nextMasteryLevel,
  parseBackupJson,
  sanitizeKotobaDraft,
  serializeBackup,
  validateKotobaEntry,
} from './kotobaLogic';

test('createStarterEntries provides the exact 5 Japanese greetings/phrases', () => {
  const starters = createStarterEntries(1700000000000);
  assert.equal(starters.length, 5);
  const kanas = starters.map((s) => s.kana);
  assert.deepEqual(kanas, [
    'おはようございます',
    'いってきます',
    'いただきます',
    'すみません',
    'ありがとうございます',
  ]);
});

test('nextMasteryLevel cycles New -> Review -> Mastered -> New', () => {
  assert.equal(nextMasteryLevel('New'), 'Review');
  assert.equal(nextMasteryLevel('Review'), 'Mastered');
  assert.equal(nextMasteryLevel('Mastered'), 'New');
});

test('filterEntries filters by search, week, category, and drillWeakOnly', () => {
  const starters = createStarterEntries(1700000000000);

  // Search across meaning
  const thanks = filterEntries(starters, {
    search: 'thank you very much',
    week: 'All',
    category: 'All',
    drillWeakOnly: false,
  });
  assert.equal(thanks.length, 1);
  assert.equal(thanks[0].kana, 'ありがとうございます');

  // Search across Kana
  const sumimasen = filterEntries(starters, {
    search: 'すみません',
    week: 'All',
    category: 'All',
    drillWeakOnly: false,
  });
  assert.equal(sumimasen.length, 1);
  assert.equal(sumimasen[0].romaji, 'sumimasen');

  // Drill Weak Words includes only New and Review (excludes Mastered)
  const weak = filterEntries(starters, {
    search: '',
    week: 'All',
    category: 'All',
    drillWeakOnly: true,
  });
  assert.equal(weak.length, 4);
  assert.equal(weak.some((e) => e.mastery === 'Mastered'), false);

  // Category filter
  const greetings = filterEntries(starters, {
    search: '',
    week: 'All',
    category: 'Greetings',
    drillWeakOnly: false,
  });
  assert.equal(greetings.length, 2);
});

test('extractSpokenJapanese strips parenthetical and bracketed hints for single natural TTS playback', () => {
  assert.equal(extractSpokenJapanese('食べる (たべる)'), '食べる');
  assert.equal(extractSpokenJapanese('飲む（のむ）'), '飲む');
  assert.equal(extractSpokenJapanese('たべる (食べる)'), 'たべる');
  assert.equal(extractSpokenJapanese('食べる (taberu)'), '食べる');
  assert.equal(extractSpokenJapanese('食べる [たべる]'), '食べる');
  assert.equal(extractSpokenJapanese('おはようございます'), 'おはようございます');
});

test('validateKotobaEntry enforces required fields and blueprint length limits', () => {
  const emptyResult = validateKotobaEntry({ kana: '', romaji: '', meaning: '' });
  assert.equal(emptyResult.valid, false);
  assert.ok(emptyResult.errors.kana);
  assert.ok(emptyResult.errors.romaji);
  assert.ok(emptyResult.errors.meaning);

  const oversized = validateKotobaEntry({
    kana: 'あ'.repeat(FIELD_LIMITS.kanaMax + 1),
    romaji: 'a',
    meaning: 'test',
    week: 'Week 1',
    category: 'Nouns',
  });
  assert.equal(oversized.valid, false);
  assert.ok(oversized.errors.kana);

  assert.equal(isValidEntryId('valid_id-123'), true);
  assert.equal(isValidEntryId('bad/id..$'), false);
});

test('serializeBackup, parseBackupJson, and mergeImportedEntries strictly preserve JSON schema', () => {
  const starters = createStarterEntries(1700000000000);
  const json = serializeBackup(starters, new Date('2026-11-22T00:00:00.000Z'));
  const rawObj = JSON.parse(json) as { version: number; exportedAt: string; entries: unknown[] };
  assert.equal(rawObj.version, 1);
  assert.equal(rawObj.exportedAt, '2026-11-22T00:00:00.000Z');
  assert.equal(rawObj.entries.length, 5);

  const parsed = parseBackupJson(json);
  assert.equal(parsed.error, undefined);
  assert.equal(parsed.entries.length, 5);

  const extra = sanitizeKotobaDraft({
    kana: '食べる (たべる)',
    romaji: 'tabemasu',
    meaning: 'to eat',
    usageContext: 'Polite everyday verb',
    exampleJapanese: 'ごはん を たべます。',
    exampleEnglish: 'I eat a meal.',
    week: 'Week 2',
    category: 'Daily Actions',
    mastery: 'New',
  });

  const { merged, addedCount, updatedCount } = mergeImportedEntries(starters, [
    parsed.entries[0],
    {
      id: 'new-tabemasu',
      ...extra,
      mastery: 'New',
      createdAtMs: 1700000005000,
      updatedAtMs: 1700000005000,
    },
  ]);

  assert.equal(addedCount, 1);
  assert.equal(updatedCount, 1);
  assert.equal(merged.length, 6);
});

test('getUniqueWeeks sorts numerically, getUniqueCategories sorts alphabetically, and computeSessionProgress rounds accurately', () => {
  const starters = createStarterEntries(1700000000000);
  const withMoreWeeks = [
    ...starters,
    { ...starters[0], id: 'w10', week: 'Week 10', mastery: 'New' as const },
    { ...starters[0], id: 'w2', week: 'Week 2', mastery: 'Review' as const },
  ];

  assert.deepEqual(getUniqueWeeks(withMoreWeeks), ['Week 1', 'Week 2', 'Week 10']);
  assert.deepEqual(getUniqueCategories(starters), ['Classroom Phrases', 'Daily Actions', 'Greetings']);
  assert.equal(computeSessionProgress(3, 5), 60);
  assert.equal(computeSessionProgress(0, 0), 0);
});
