import {
  FIELD_LIMITS,
  MASTERY_LEVELS,
  type FilterState,
  type KotobaDraft,
  type KotobaEntry,
  type MasteryLevel,
} from '../types/kotoba';

export function nextMasteryLevel(current: MasteryLevel): MasteryLevel {
  const index = MASTERY_LEVELS.indexOf(current);
  if (index === -1) return 'New';
  return MASTERY_LEVELS[(index + 1) % MASTERY_LEVELS.length];
}

export function isValidMastery(value: unknown): value is MasteryLevel {
  return typeof value === 'string' && (MASTERY_LEVELS as readonly string[]).includes(value);
}

export function generateEntryId(): string {
  const randomPart = Math.random().toString(36).slice(2, 10);
  const timePart = Date.now().toString(36);
  return `ktb_${timePart}_${randomPart}`;
}

export function isValidEntryId(id: string): boolean {
  return (
    typeof id === 'string' &&
    id.length >= 1 &&
    id.length <= FIELD_LIMITS.idMax &&
    FIELD_LIMITS.idPattern.test(id)
  );
}

export function clampString(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

export function sanitizeKotobaDraft(draft: Partial<KotobaDraft>): KotobaDraft {
  return {
    kana: clampString(draft.kana, FIELD_LIMITS.kanaMax),
    romaji: clampString(draft.romaji, FIELD_LIMITS.romajiMax),
    meaning: clampString(draft.meaning, FIELD_LIMITS.meaningMax),
    usageContext: clampString(draft.usageContext, FIELD_LIMITS.usageContextMax),
    exampleJapanese: clampString(draft.exampleJapanese, FIELD_LIMITS.exampleJapaneseMax),
    exampleEnglish: clampString(draft.exampleEnglish, FIELD_LIMITS.exampleEnglishMax),
    week: clampString(draft.week || 'Week 1', FIELD_LIMITS.weekMax) || 'Week 1',
    category: clampString(draft.category || 'Greetings', FIELD_LIMITS.categoryMax) || 'Greetings',
    mastery: isValidMastery(draft.mastery) ? draft.mastery : 'New',
  };
}

export interface ValidationResult {
  valid: boolean;
  errors: Partial<Record<keyof KotobaDraft | 'id', string>>;
}

export function validateKotobaEntry(draft: Partial<KotobaDraft>, id?: string): ValidationResult {
  const errors: Partial<Record<keyof KotobaDraft | 'id', string>> = {};

  if (id !== undefined && !isValidEntryId(id)) {
    errors.id = 'Entry ID must be 1-128 alphanumeric, hyphen, or underscore characters.';
  }

  const kana = (draft.kana ?? '').trim();
  if (kana.length < FIELD_LIMITS.kanaMin) {
    errors.kana = 'Kana / Kanji is required.';
  } else if (kana.length > FIELD_LIMITS.kanaMax) {
    errors.kana = `Kana / Kanji must be at most ${FIELD_LIMITS.kanaMax} characters.`;
  }

  const romaji = (draft.romaji ?? '').trim();
  if (romaji.length < FIELD_LIMITS.romajiMin) {
    errors.romaji = 'Romaji pronunciation is required.';
  } else if (romaji.length > FIELD_LIMITS.romajiMax) {
    errors.romaji = `Romaji must be at most ${FIELD_LIMITS.romajiMax} characters.`;
  }

  const meaning = (draft.meaning ?? '').trim();
  if (meaning.length < FIELD_LIMITS.meaningMin) {
    errors.meaning = 'Practical meaning is required.';
  } else if (meaning.length > FIELD_LIMITS.meaningMax) {
    errors.meaning = `Meaning must be at most ${FIELD_LIMITS.meaningMax} characters.`;
  }

  const usageContext = (draft.usageContext ?? '').trim();
  if (usageContext.length > FIELD_LIMITS.usageContextMax) {
    errors.usageContext = `Usage context must be at most ${FIELD_LIMITS.usageContextMax} characters.`;
  }

  const exampleJapanese = (draft.exampleJapanese ?? '').trim();
  if (exampleJapanese.length > FIELD_LIMITS.exampleJapaneseMax) {
    errors.exampleJapanese = `Japanese example must be at most ${FIELD_LIMITS.exampleJapaneseMax} characters.`;
  }

  const exampleEnglish = (draft.exampleEnglish ?? '').trim();
  if (exampleEnglish.length > FIELD_LIMITS.exampleEnglishMax) {
    errors.exampleEnglish = `English translation must be at most ${FIELD_LIMITS.exampleEnglishMax} characters.`;
  }

  const week = (draft.week ?? '').trim();
  if (week.length < FIELD_LIMITS.weekMin) {
    errors.week = 'Week is required.';
  } else if (week.length > FIELD_LIMITS.weekMax) {
    errors.week = `Week must be at most ${FIELD_LIMITS.weekMax} characters.`;
  }

  const category = (draft.category ?? '').trim();
  if (category.length < FIELD_LIMITS.categoryMin) {
    errors.category = 'Category is required.';
  } else if (category.length > FIELD_LIMITS.categoryMax) {
    errors.category = `Category must be at most ${FIELD_LIMITS.categoryMax} characters.`;
  }

  if (draft.mastery !== undefined && !isValidMastery(draft.mastery)) {
    errors.mastery = 'Mastery must be New, Review, or Mastered.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function filterEntries(entries: KotobaEntry[], filters: FilterState): KotobaEntry[] {
  const query = filters.search.trim().toLowerCase();

  return entries.filter((entry) => {
    if (filters.week !== 'All' && entry.week !== filters.week) {
      return false;
    }
    if (filters.category !== 'All' && entry.category !== filters.category) {
      return false;
    }
    if (filters.drillWeakOnly && entry.mastery !== 'New' && entry.mastery !== 'Review') {
      return false;
    }

    if (query) {
      const haystack = [
        entry.kana,
        entry.romaji,
        entry.meaning,
        entry.usageContext,
        entry.exampleJapanese,
        entry.exampleEnglish,
        entry.week,
        entry.category,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) {
        return false;
      }
    }

    return true;
  });
}

function parseWeekOrder(weekLabel: string): number {
  const match = weekLabel.match(/\d+/);
  return match ? Number(match[0]) : Number.MAX_SAFE_INTEGER;
}

export function getUniqueWeeks(entries: KotobaEntry[]): string[] {
  const set = new Set<string>();
  for (const e of entries) {
    if (e.week.trim()) set.add(e.week.trim());
  }
  return Array.from(set).sort((a, b) => {
    const diff = parseWeekOrder(a) - parseWeekOrder(b);
    return diff !== 0 ? diff : a.localeCompare(b);
  });
}

export function getUniqueCategories(entries: KotobaEntry[]): string[] {
  const set = new Set<string>();
  for (const e of entries) {
    if (e.category.trim()) set.add(e.category.trim());
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

/**
 * Strips parenthetical or bracketed reading/translation hints like
 * "食べる (たべる)", "たべる (食べる)", "食べる (taberu)", or "食べる [たべる]"
 * so Japanese TTS pronounces the word once naturally instead of twice.
 */
export function extractSpokenJapanese(text: string): string {
  const cleaned = text
    .replace(/\s*[（(][^）)]*[）)]/g, '')
    .replace(/\s*[【\[][^】\]]*[】\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || text.trim();
}

export function computeSessionProgress(completedCount: number, totalCount: number): number {
  if (totalCount <= 0) return 0;
  return Math.min(100, Math.round((completedCount / totalCount) * 100));
}

export interface BackupPayload {
  version: 1;
  exportedAt: string;
  entries: KotobaEntry[];
}

export function serializeBackup(entries: KotobaEntry[], now = new Date()): string {
  const payload: BackupPayload = {
    version: 1,
    exportedAt: now.toISOString(),
    entries: entries.map((e) => ({
      id: e.id,
      kana: e.kana,
      romaji: e.romaji,
      meaning: e.meaning,
      usageContext: e.usageContext,
      exampleJapanese: e.exampleJapanese,
      exampleEnglish: e.exampleEnglish,
      week: e.week,
      category: e.category,
      mastery: e.mastery,
      createdAtMs: e.createdAtMs,
      updatedAtMs: e.updatedAtMs,
    })),
  };
  return JSON.stringify(payload, null, 2);
}

export function parseBackupJson(rawJson: string): { entries: KotobaEntry[]; error?: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { entries: [], error: 'Invalid JSON file. Please select a valid Kotoba JSON backup.' };
  }

  const rawList: unknown[] | null = Array.isArray(parsed)
    ? parsed
    : typeof parsed === 'object' &&
        parsed !== null &&
        Array.isArray((parsed as { entries?: unknown }).entries)
      ? (parsed as { entries: unknown[] }).entries
      : null;

  if (!rawList) {
    return {
      entries: [],
      error: 'Unrecognized backup structure. Expected a JSON array or an object with an "entries" array.',
    };
  }

  const now = Date.now();
  const validEntries: KotobaEntry[] = [];

  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i];
    if (typeof item !== 'object' || item === null) continue;
    const record = item as Record<string, unknown>;
    const sanitized = sanitizeKotobaDraft({
      kana: typeof record.kana === 'string' ? record.kana : '',
      romaji: typeof record.romaji === 'string' ? record.romaji : '',
      meaning: typeof record.meaning === 'string' ? record.meaning : '',
      usageContext: typeof record.usageContext === 'string' ? record.usageContext : '',
      exampleJapanese: typeof record.exampleJapanese === 'string' ? record.exampleJapanese : '',
      exampleEnglish: typeof record.exampleEnglish === 'string' ? record.exampleEnglish : '',
      week: typeof record.week === 'string' ? record.week : 'Week 1',
      category: typeof record.category === 'string' ? record.category : 'Greetings',
      mastery: isValidMastery(record.mastery) ? record.mastery : 'New',
    });

    const validation = validateKotobaEntry(sanitized);
    if (!validation.valid) continue;

    const rawId = typeof record.id === 'string' && isValidEntryId(record.id) ? record.id : generateEntryId();
    const createdAtMs = typeof record.createdAtMs === 'number' && Number.isFinite(record.createdAtMs)
      ? record.createdAtMs
      : now - (rawList.length - i) * 100;
    const updatedAtMs = typeof record.updatedAtMs === 'number' && Number.isFinite(record.updatedAtMs)
      ? record.updatedAtMs
      : now;

    validEntries.push({
      id: rawId,
      kana: sanitized.kana,
      romaji: sanitized.romaji,
      meaning: sanitized.meaning,
      usageContext: sanitized.usageContext,
      exampleJapanese: sanitized.exampleJapanese,
      exampleEnglish: sanitized.exampleEnglish,
      week: sanitized.week,
      category: sanitized.category,
      mastery: sanitized.mastery ?? 'New',
      createdAtMs,
      updatedAtMs,
    });
  }

  if (validEntries.length === 0) {
    return {
      entries: [],
      error: 'No valid Kotoba entries were found in this file (entries require kana, romaji, and meaning).',
    };
  }

  return { entries: validEntries };
}

export function mergeImportedEntries(
  existing: KotobaEntry[],
  imported: KotobaEntry[]
): { merged: KotobaEntry[]; addedCount: number; updatedCount: number } {
  const byId = new Map<string, KotobaEntry>();
  const byKanaKey = new Map<string, string>();

  for (const entry of existing) {
    byId.set(entry.id, entry);
    byKanaKey.set(entry.kana.trim().toLowerCase(), entry.id);
  }

  let addedCount = 0;
  let updatedCount = 0;

  for (const incoming of imported) {
    const kanaKey = incoming.kana.trim().toLowerCase();
    const matchedId = byId.has(incoming.id) ? incoming.id : byKanaKey.get(kanaKey);

    if (matchedId && byId.has(matchedId)) {
      const prev = byId.get(matchedId)!;
      byId.set(matchedId, {
        ...incoming,
        id: matchedId,
        createdAtMs: prev.createdAtMs,
        updatedAtMs: Date.now(),
      });
      updatedCount += 1;
    } else {
      const newId = byId.has(incoming.id) ? generateEntryId() : incoming.id;
      byId.set(newId, { ...incoming, id: newId });
      byKanaKey.set(kanaKey, newId);
      addedCount += 1;
    }
  }

  const merged = Array.from(byId.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
  return { merged, addedCount, updatedCount };
}
