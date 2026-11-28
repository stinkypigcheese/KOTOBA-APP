import test from 'node:test';
import assert from 'node:assert/strict';
import {
  base64ToArrayBuffer,
  getNextPreloadTexts,
  makeAudioCacheKey,
  selectPreferredJapaneseVoice,
} from './audioUtils';

test('makeAudioCacheKey normalizes furigana hints and whitespace', () => {
  assert.equal(makeAudioCacheKey('食べる (たべる)'), 'Kore::食べる');
  assert.equal(makeAudioCacheKey('おはようございます'), 'Kore::おはようございます');
  assert.equal(makeAudioCacheKey('   '), '');
});

test('selectPreferredJapaneseVoice prioritizes localService === true with ja-JP', () => {
  const voices = [
    { lang: 'en-US', localService: true, name: 'Samantha' },
    { lang: 'ja-JP', localService: false, name: 'Google 日本語' },
    { lang: 'ja', localService: true, name: 'Local Generic JP' },
    { lang: 'ja-JP', localService: true, name: 'Kyoko' },
  ];

  const chosen = selectPreferredJapaneseVoice(voices);
  assert.equal(chosen?.name, 'Kyoko');
  assert.equal(chosen?.localService, true);

  // Falls back to non-local ja-JP if no local Japanese voice exists
  const remoteOnly = [
    { lang: 'en-US', localService: true, name: 'Samantha' },
    { lang: 'ja-JP', localService: false, name: 'Google 日本語' },
  ];
  assert.equal(selectPreferredJapaneseVoice(remoteOnly)?.name, 'Google 日本語');

  // Returns null if no Japanese voice is installed
  assert.equal(selectPreferredJapaneseVoice([{ lang: 'en-US', localService: true, name: 'Alex' }]), null);
});

test('getNextPreloadTexts returns unique spoken texts for the next 3 cards without overflowing', () => {
  const deck = [
    { kana: 'おはようございます' },
    { kana: '食べる (たべる)' },
    { kana: 'いってきます' },
    { kana: '食べる (たべる)' }, // duplicate spoken form
    { kana: 'すみません' },
  ];

  assert.deepEqual(getNextPreloadTexts(deck, 0, 3), ['食べる', 'いってきます']);
  assert.deepEqual(getNextPreloadTexts(deck, 1, 3), ['いってきます', '食べる', 'すみません']);
  assert.deepEqual(getNextPreloadTexts(deck, 4, 3), []);
});

test('base64ToArrayBuffer decodes bytes accurately', () => {
  const buf = base64ToArrayBuffer('UklGRg=='); // "RIFF"
  const view = new Uint8Array(buf);
  assert.deepEqual(Array.from(view), [0x52, 0x49, 0x46, 0x46]);
});
