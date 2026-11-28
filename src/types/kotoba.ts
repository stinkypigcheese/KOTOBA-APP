export type MasteryLevel = 'New' | 'Review' | 'Mastered';

export type QuizStyle = 'reading' | 'listening';

export type ActiveView = 'notes' | 'flashcards';

export interface KotobaEntry {
  id: string;
  ownerId?: string;
  kana: string;
  romaji: string;
  meaning: string;
  usageContext: string;
  exampleJapanese: string;
  exampleEnglish: string;
  week: string;
  category: string;
  mastery: MasteryLevel;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface KotobaDraft {
  kana: string;
  romaji: string;
  meaning: string;
  usageContext: string;
  exampleJapanese: string;
  exampleEnglish: string;
  week: string;
  category: string;
  mastery?: MasteryLevel;
}

export interface FilterState {
  search: string;
  week: string;
  category: string;
  drillWeakOnly: boolean;
}

// Synchronized verbatim with firebase-blueprint.json
export const FIELD_LIMITS = {
  idMax: 128,
  idPattern: /^[a-zA-Z0-9_-]+$/,
  kanaMin: 1,
  kanaMax: 160,
  romajiMin: 1,
  romajiMax: 200,
  meaningMin: 1,
  meaningMax: 240,
  usageContextMax: 500,
  exampleJapaneseMax: 320,
  exampleEnglishMax: 320,
  weekMin: 1,
  weekMax: 60,
  categoryMin: 1,
  categoryMax: 60,
  displayNameMax: 120,
} as const;

export const MASTERY_LEVELS: readonly MasteryLevel[] = ['New', 'Review', 'Mastered'] as const;

export const DEFAULT_CATEGORIES: readonly string[] = [
  'Greetings',
  'Daily Actions',
  'Classroom Phrases',
  'Nouns',
  'Polite Expressions',
  'Food & Dining',
  'Time & Places',
  'Adjectives',
] as const;

export function createStarterEntries(now = Date.now()): KotobaEntry[] {
  return [
    {
      id: 'starter-ohayou-gozaimasu',
      kana: 'おはようございます',
      romaji: 'ohayou gozaimasu',
      meaning: 'Good morning',
      usageContext: 'Polite morning greeting used with teachers, colleagues, and acquaintances until around 10:30 AM. Drop "gozaimasu" with close friends.',
      exampleJapanese: 'せんせい、おはようございます。きょうもよろしくおねがいします。',
      exampleEnglish: 'Good morning, teacher. Thank you for today’s lesson.',
      week: 'Week 1',
      category: 'Greetings',
      mastery: 'New',
      createdAtMs: now - 5000,
      updatedAtMs: now - 5000,
    },
    {
      id: 'starter-ittekimasu',
      kana: 'いってきます',
      romaji: 'ittekimasu',
      meaning: 'I’m heading out (and will come back)',
      usageContext: 'Said when leaving home, a dorm, or an office to people staying behind. They reply with "いってらっしゃい" (itterasshai).',
      exampleJapanese: 'もう はちじ ですね。がっこう へ いってきます。',
      exampleEnglish: 'It’s already 8 o’clock. I’m heading off to school.',
      week: 'Week 1',
      category: 'Daily Actions',
      mastery: 'New',
      createdAtMs: now - 4000,
      updatedAtMs: now - 4000,
    },
    {
      id: 'starter-itadakimasu',
      kana: 'いただきます',
      romaji: 'itadakimasu',
      meaning: 'Thank you for this meal / Let’s eat',
      usageContext: 'Spoken with hands together right before eating or drinking to express gratitude for the food and everyone who prepared it.',
      exampleJapanese: 'おいしそう！それでは、いただきます。',
      exampleEnglish: 'That looks delicious! Well then, thank you for the meal.',
      week: 'Week 1',
      category: 'Daily Actions',
      mastery: 'Review',
      createdAtMs: now - 3000,
      updatedAtMs: now - 3000,
    },
    {
      id: 'starter-sumimasen',
      kana: 'すみません',
      romaji: 'sumimasen',
      meaning: 'Excuse me / I’m sorry / Thank you (for the trouble)',
      usageContext: 'Versatile polite phrase used to get someone’s attention, apologize lightly, or thank someone who went out of their way.',
      exampleJapanese: 'すみません、えき は どこ です か。',
      exampleEnglish: 'Excuse me, where is the train station?',
      week: 'Week 1',
      category: 'Classroom Phrases',
      mastery: 'Review',
      createdAtMs: now - 2000,
      updatedAtMs: now - 2000,
    },
    {
      id: 'starter-arigatou-gozaimasu',
      kana: 'ありがとうございます',
      romaji: 'arigatou gozaimasu',
      meaning: 'Thank you very much',
      usageContext: 'Standard polite expression of gratitude appropriate in class, shops, and daily life. Use "ありがとうございました" for something already finished.',
      exampleJapanese: 'てつだって くれて、ありがとうございます。',
      exampleEnglish: 'Thank you very much for helping me.',
      week: 'Week 1',
      category: 'Greetings',
      mastery: 'Mastered',
      createdAtMs: now - 1000,
      updatedAtMs: now - 1000,
    },
  ];
}
