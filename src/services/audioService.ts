import {
  base64ToArrayBuffer,
  makeAudioCacheKey,
  selectPreferredJapaneseVoice,
} from '../utils/audioUtils';
import { extractSpokenJapanese } from '../utils/kotobaLogic';

interface CachedAudioRecord {
  key: string;
  buffer: ArrayBuffer;
  mimeType: string;
  updatedAt: number;
}

const DB_NAME = 'kotoba_tts_audio_cache_v2';
const STORE_NAME = 'clips';
const DB_VERSION = 1;

// L1 fast in-memory caches for instant 0ms replay
const rawBufferCache = new Map<string, { buffer: ArrayBuffer; mimeType: string }>();
const decodedBufferCache = new Map<string, AudioBuffer>();
const inFlightFetches = new Map<string, Promise<{ buffer: ArrayBuffer; mimeType: string }>>();

let dbPromise: Promise<IDBDatabase | null> | null = null;
let sharedAudioContext: AudioContext | null = null;
let audioUnlocked = false;
let unlockListenersAttached = false;

let playbackSeq = 0;
let activeBufferSource: AudioBufferSourceNode | null = null;
let activeAudioElement: HTMLAudioElement | null = null;
let activeAudioObjectUrl: string | null = null;
let activePlaybackResolve: (() => void) | null = null;

// --- IndexedDB Audio Cache Helpers ---

function openAudioDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

async function readClipFromIdb(
  key: string
): Promise<{ buffer: ArrayBuffer; mimeType: string } | null> {
  const db = await openAudioDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const record = req.result as CachedAudioRecord | undefined;
        if (record && record.buffer instanceof ArrayBuffer && record.buffer.byteLength > 0) {
          resolve({ buffer: record.buffer, mimeType: record.mimeType || 'audio/wav' });
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeClipToIdb(
  key: string,
  buffer: ArrayBuffer,
  mimeType: string
): Promise<void> {
  const db = await openAudioDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const record: CachedAudioRecord = {
        key,
        buffer,
        mimeType: mimeType || 'audio/wav',
        updatedAt: Date.now(),
      };
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

// --- iPadOS Safari Audio Unlock ---

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (sharedAudioContext) return sharedAudioContext;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  try {
    sharedAudioContext = new Ctx();
    return sharedAudioContext;
  } catch {
    return null;
  }
}

/**
 * Unlocks Web Audio playback synchronously on the first user gesture for iPadOS Safari compatibility.
 */
export function unlockAudioPlayback(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // ignore if not inside user gesture yet
      });
    }

    if (!audioUnlocked) {
      // Play a 1-sample silent buffer synchronously inside the tap to unlock iOS/iPadOS Safari
      const silentBuffer = ctx.createBuffer(1, 1, 22050);
      const source = ctx.createBufferSource();
      source.buffer = silentBuffer;
      source.connect(ctx.destination);
      source.start(0);
      audioUnlocked = true;
    }
  } catch {
    // ignore unlock errors
  }

  // Warm up browser speech synthesis voices list early
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.getVoices();
    } catch {
      // ignore
    }
  }
}

function attachFirstTapUnlockListeners(): void {
  if (typeof window === 'undefined' || unlockListenersAttached) return;
  unlockListenersAttached = true;

  const onFirstGesture = () => {
    unlockAudioPlayback();
    window.removeEventListener('pointerdown', onFirstGesture, true);
    window.removeEventListener('touchstart', onFirstGesture, true);
    window.removeEventListener('keydown', onFirstGesture, true);
  };

  window.addEventListener('pointerdown', onFirstGesture, { capture: true, passive: true });
  window.addEventListener('touchstart', onFirstGesture, { capture: true, passive: true });
  window.addEventListener('keydown', onFirstGesture, { capture: true, passive: true });

  // Warm up speechSynthesis voices when the browser loads them asynchronously
  if ('speechSynthesis' in window) {
    try {
      window.speechSynthesis.getVoices();
      window.speechSynthesis.addEventListener?.('voiceschanged', () => {
        window.speechSynthesis.getVoices();
      });
    } catch {
      // ignore
    }
  }
}

attachFirstTapUnlockListeners();
// Eagerly open IndexedDB on startup so the first Play tap doesn't wait on DB initialization.
void openAudioDb();

const TTS_FETCH_TIMEOUT_MS = 8000;

async function fetchWithTimeout(url: string, timeoutMs = TTS_FETCH_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method: 'GET',
      credentials: 'omit',
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timer);
  }
}

// --- Immediate Stop / Interruption ---

export function stopAllAudio(): void {
  playbackSeq += 1;

  if (activeBufferSource) {
    const src = activeBufferSource;
    activeBufferSource = null;
    try {
      src.onended = null;
      src.stop();
      src.disconnect();
    } catch {
      // already stopped
    }
  }

  if (activeAudioElement) {
    const el = activeAudioElement;
    activeAudioElement = null;
    try {
      el.onended = null;
      el.onerror = null;
      el.pause();
      el.currentTime = 0;
    } catch {
      // ignore
    }
  }

  if (activeAudioObjectUrl) {
    URL.revokeObjectURL(activeAudioObjectUrl);
    activeAudioObjectUrl = null;
  }

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }

  if (activePlaybackResolve) {
    const resolve = activePlaybackResolve;
    activePlaybackResolve = null;
    resolve();
  }
}

// --- Hybrid Fetch + IndexedDB Cache ---

async function loadOrFetchClip(
  spokenText: string,
  cacheKey: string,
  voiceName: string
): Promise<{ buffer: ArrayBuffer; mimeType: string }> {
  // 1. L1 Memory cache
  const mem = rawBufferCache.get(cacheKey);
  if (mem) return mem;

  // 2. L2 IndexedDB persistent cache (works offline too)
  const idbClip = await readClipFromIdb(cacheKey);
  if (idbClip) {
    rawBufferCache.set(cacheKey, idbClip);
    return idbClip;
  }

  // 3. Deduplicate concurrent in-flight network requests for the same word
  const existingPromise = inFlightFetches.get(cacheKey);
  if (existingPromise) {
    return existingPromise;
  }

  // 4. Offline check before calling network
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Device is offline and audio clip is not cached.');
  }

  const fetchPromise = (async () => {
    const params = new URLSearchParams({ text: spokenText, voice: voiceName });
    // Use GET with credentials: 'omit' so Vercel's Edge CDN caches the binary WAV across all devices.
    const response = await fetchWithTimeout(`/api/ai/tts?${params.toString()}`);

    if (!response.ok) {
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error || `TTS request failed (${response.status})`);
    }

    const contentType = response.headers.get('content-type') || 'audio/wav';
    let buffer: ArrayBuffer;
    let mimeType: string;

    if (contentType.includes('application/json')) {
      const data = (await response.json()) as { audioBase64?: string; mimeType?: string };
      if (!data.audioBase64) {
        throw new Error('No audio returned from Gemini TTS');
      }
      buffer = base64ToArrayBuffer(data.audioBase64);
      mimeType = data.mimeType || 'audio/wav';
    } else {
      buffer = await response.arrayBuffer();
      if (buffer.byteLength === 0) {
        throw new Error('Empty audio returned from Gemini TTS');
      }
      mimeType = contentType.split(';')[0].trim() || 'audio/wav';
    }

    const clip = { buffer, mimeType };

    // Always store into L1 + L2 IndexedDB so the API is never called twice on this device
    rawBufferCache.set(cacheKey, clip);
    void writeClipToIdb(cacheKey, buffer, mimeType);

    return clip;
  })();

  inFlightFetches.set(cacheKey, fetchPromise);
  try {
    return await fetchPromise;
  } finally {
    inFlightFetches.delete(cacheKey);
  }
}

// --- Playback Engines (1.0x Normal Speed Only) ---

async function playWithWebAudio(
  cacheKey: string,
  clip: { buffer: ArrayBuffer; mimeType: string },
  mySeq: number,
  onPlaybackStart?: () => void
): Promise<void> {
  const ctx = getAudioContext();
  if (!ctx) {
    throw new Error('AudioContext unavailable');
  }

  if (ctx.state === 'suspended') {
    await ctx.resume();
  }

  let audioBuffer = decodedBufferCache.get(cacheKey);
  if (!audioBuffer) {
    // Pass a copy because decodeAudioData detaches the ArrayBuffer
    audioBuffer = await ctx.decodeAudioData(clip.buffer.slice(0));
    decodedBufferCache.set(cacheKey, audioBuffer);
  }

  if (mySeq !== playbackSeq) return;

  await new Promise<void>((resolve) => {
    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.playbackRate.value = 1.0;
    source.connect(ctx.destination);

    activeBufferSource = source;
    activePlaybackResolve = resolve;

    source.onended = () => {
      if (activeBufferSource === source) {
        activeBufferSource = null;
      }
      if (activePlaybackResolve === resolve) {
        activePlaybackResolve = null;
      }
      try {
        source.disconnect();
      } catch {
        // ignore
      }
      resolve();
    };

    onPlaybackStart?.();
    source.start(0);
  });
}

async function playWithHtmlAudioElement(
  clip: { buffer: ArrayBuffer; mimeType: string },
  mySeq: number,
  onPlaybackStart?: () => void
): Promise<void> {
  if (mySeq !== playbackSeq) return;

  const blob = new Blob([clip.buffer], { type: clip.mimeType || 'audio/wav' });
  const url = URL.createObjectURL(blob);

  await new Promise<void>((resolve, reject) => {
    const audio = new Audio(url);
    audio.playbackRate = 1.0;
    activeAudioElement = audio;
    activeAudioObjectUrl = url;
    activePlaybackResolve = resolve;

    const cleanup = () => {
      if (activeAudioElement === audio) activeAudioElement = null;
      if (activeAudioObjectUrl === url) {
        URL.revokeObjectURL(url);
        activeAudioObjectUrl = null;
      }
      if (activePlaybackResolve === resolve) activePlaybackResolve = null;
    };

    audio.onended = () => {
      cleanup();
      resolve();
    };
    audio.onerror = () => {
      cleanup();
      reject(new Error('Failed to decode audio stream.'));
    };

    onPlaybackStart?.();
    audio.play().catch((err) => {
      cleanup();
      reject(err);
    });
  });
}

function playWithBrowserSpeechSynthesis(
  spokenText: string,
  mySeq: number,
  onPlaybackStart?: () => void
): Promise<void> {
  return new Promise((resolve) => {
    if (
      mySeq !== playbackSeq ||
      typeof window === 'undefined' ||
      !('speechSynthesis' in window)
    ) {
      resolve();
      return;
    }

    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(spokenText);
      utterance.lang = 'ja-JP';
      utterance.rate = 1.0;

      const voices = window.speechSynthesis.getVoices();
      const preferredVoice = selectPreferredJapaneseVoice(voices);
      if (preferredVoice) {
        utterance.voice = preferredVoice;
      }

      activePlaybackResolve = resolve;

      const finish = () => {
        if (activePlaybackResolve === resolve) {
          activePlaybackResolve = null;
        }
        resolve();
      };

      utterance.onend = finish;
      utterance.onerror = finish;
      onPlaybackStart?.();
      window.speechSynthesis.speak(utterance);
    } catch {
      resolve();
    }
  });
}

/**
 * Plays Japanese pronunciation at normal 1.0x speed using hybrid cached Gemini TTS (Memory -> IndexedDB -> API),
 * with automatic fallback to local browser ja-JP speechSynthesis if offline or uncached TTS fails.
 */
export async function playJapaneseAudio(
  rawText: string,
  voiceName = 'Kore',
  onPlaybackStart?: () => void
): Promise<{ source: 'gemini' | 'fallback' | 'cancelled' }> {
  const spokenText = extractSpokenJapanese(rawText);
  const cacheKey = makeAudioCacheKey(rawText, voiceName);
  if (!spokenText || !cacheKey) return { source: 'cancelled' };

  // Synchronously unlock audio on the user's tap for iPadOS Safari
  unlockAudioPlayback();

  // Immediately stop any active clip so rapid taps never overlap or queue
  stopAllAudio();
  const mySeq = playbackSeq;

  let playbackStarted = false;
  const markStarted = () => {
    playbackStarted = true;
    onPlaybackStart?.();
  };

  try {
    // Ultra-fast path: already decoded in memory
    if (decodedBufferCache.has(cacheKey) && rawBufferCache.has(cacheKey)) {
      await playWithWebAudio(cacheKey, rawBufferCache.get(cacheKey)!, mySeq, markStarted);
      return { source: mySeq === playbackSeq ? 'gemini' : 'cancelled' };
    }

    const clip = await loadOrFetchClip(spokenText, cacheKey, voiceName);
    if (mySeq !== playbackSeq) {
      return { source: 'cancelled' };
    }

    try {
      await playWithWebAudio(cacheKey, clip, mySeq, markStarted);
    } catch {
      if (playbackStarted || mySeq !== playbackSeq) {
        return { source: playbackStarted ? 'gemini' : 'cancelled' };
      }
      await playWithHtmlAudioElement(clip, mySeq, markStarted);
    }

    return { source: mySeq === playbackSeq ? 'gemini' : 'cancelled' };
  } catch {
    if (playbackStarted || mySeq !== playbackSeq) {
      return { source: playbackStarted ? 'gemini' : 'cancelled' };
    }
    await playWithBrowserSpeechSynthesis(spokenText, mySeq, markStarted);
    return { source: mySeq === playbackSeq ? 'fallback' : 'cancelled' };
  }
}

/**
 * Silently preloads ALREADY-CACHED Vercel Blob audio (?cacheOnly=1) into local IndexedDB.
 * Never calls Gemini, uses zero API quota, never plays audio, and quietly no-ops on cache miss (204).
 */
export async function preloadJapaneseAudio(rawText: string, voiceName = 'Kore'): Promise<void> {
  const spokenText = extractSpokenJapanese(rawText);
  const cacheKey = makeAudioCacheKey(rawText, voiceName);
  if (!spokenText || !cacheKey) return;

  if (rawBufferCache.has(cacheKey) || inFlightFetches.has(cacheKey)) return;

  try {
    const idbClip = await readClipFromIdb(cacheKey);
    if (idbClip) {
      rawBufferCache.set(cacheKey, idbClip);
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return;
    }

    const params = new URLSearchParams({ text: spokenText, voice: voiceName, cacheOnly: '1' });
    const response = await fetchWithTimeout(`/api/ai/tts?${params.toString()}`, 5000);
    if (response.status === 204 || !response.ok) {
      return;
    }

    const buffer = await response.arrayBuffer();
    if (buffer.byteLength === 0) return;
    const contentType = response.headers.get('content-type') || 'audio/wav';
    const mimeType = contentType.split(';')[0].trim() || 'audio/wav';
    const clip = { buffer, mimeType };

    rawBufferCache.set(cacheKey, clip);
    void writeClipToIdb(cacheKey, buffer, mimeType);
  } catch {
    // Silent background preload: swallow network errors quietly
  }
}
