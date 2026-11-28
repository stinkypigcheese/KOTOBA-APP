import { extractSpokenJapanese } from './kotobaLogic';

export interface VoiceLike {
  lang: string;
  localService: boolean;
  name?: string;
}

/**
 * Generates a deterministic IndexedDB/memory cache key from Japanese text/reading and voice.
 */
export function makeAudioCacheKey(rawText: string, voiceName = 'Kore'): string {
  const spoken = extractSpokenJapanese(rawText).replace(/\s+/g, ' ').trim();
  if (!spoken) return '';
  return `${voiceName}::${spoken}`;
}

/**
 * Selects the best Japanese speech synthesis voice, strictly prioritizing local device voices
 * (voice.localService === true) with lang "ja-JP" for offline/instant iPadOS & desktop fallback.
 */
export function selectPreferredJapaneseVoice<T extends VoiceLike>(voices: readonly T[]): T | null {
  const japaneseVoices = voices.filter((voice) => {
    const lang = voice.lang.toLowerCase().replace('_', '-');
    return lang === 'ja' || lang.startsWith('ja-');
  });

  if (japaneseVoices.length === 0) return null;

  const isExactJaJp = (v: T) => v.lang.toLowerCase().replace('_', '-') === 'ja-jp';

  return (
    japaneseVoices.find((v) => v.localService === true && isExactJaJp(v)) ??
    japaneseVoices.find((v) => v.localService === true) ??
    japaneseVoices.find((v) => isExactJaJp(v)) ??
    japaneseVoices[0]
  );
}

/**
 * Computes the unique list of spoken Japanese texts to silently preload for the next 2-3 flashcards.
 */
export function getNextPreloadTexts(
  entries: ReadonlyArray<{ kana: string; exampleJapanese?: string }>,
  currentIndex: number,
  lookaheadCount = 3
): string[] {
  if (entries.length === 0 || currentIndex < 0 || lookaheadCount <= 0) {
    return [];
  }

  const seen = new Set<string>();
  const result: string[] = [];
  const end = Math.min(entries.length, currentIndex + 1 + lookaheadCount);

  for (let i = currentIndex + 1; i < end; i++) {
    const entry = entries[i];
    if (!entry) continue;
    const spokenWord = extractSpokenJapanese(entry.kana);
    if (spokenWord && !seen.has(spokenWord)) {
      seen.add(spokenWord);
      result.push(spokenWord);
    }
  }

  return result;
}

/**
 * Decodes a base64 string into an ArrayBuffer safely in both browser and Node environments.
 */
export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary =
    typeof atob === 'function'
      ? atob(base64)
      : Buffer.from(base64, 'base64').toString('binary');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}
