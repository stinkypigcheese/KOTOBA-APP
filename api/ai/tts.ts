import { GoogleGenAI } from '@google/genai';
import { createHash } from 'node:crypto';
import { BlobAccessError, get, put, type BlobAccessType } from '@vercel/blob';
import { waitUntil } from '@vercel/functions';

// ---- Permanent Vercel Blob audio cache ----
// Bump this if the TTS model, voice style, or prompt changes so old clips are regenerated.
const CACHE_VERSION = 'v1';

// Default to a private store; set BLOB_ACCESS=public if your Blob store was created as public.
let preferredAccess: BlobAccessType = process.env.BLOB_ACCESS === 'public' ? 'public' : 'private';

function otherAccess(access: BlobAccessType): BlobAccessType {
  return access === 'private' ? 'public' : 'private';
}

function isBlobCacheEnabled(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
}

function makeTtsBlobPath(text: string, voiceName: string): string {
  const hash = createHash('sha256').update(`${CACHE_VERSION}|${voiceName}|${text}`).digest('hex');
  return `tts/${CACHE_VERSION}/${voiceName}/${hash}.wav`;
}

interface BlobStreamHit {
  stream: ReadableStream<Uint8Array>;
  contentType: string;
  size: number | null;
}

async function tryGetStream(pathname: string, access: BlobAccessType): Promise<BlobStreamHit | null> {
  const result = await get(pathname, { access });
  if (!result || result.statusCode !== 200 || !result.stream) return null;
  return {
    stream: result.stream,
    contentType: result.blob.contentType || 'audio/wav',
    size: typeof result.blob.size === 'number' && result.blob.size > 0 ? result.blob.size : null,
  };
}

/** Returns a direct ReadableStream for the permanently stored audio clip, or null if not cached. */
async function readCachedTtsStream(pathname: string): Promise<BlobStreamHit | null> {
  if (!isBlobCacheEnabled()) return null;
  try {
    return await tryGetStream(pathname, preferredAccess);
  } catch (firstErr) {
    // Only retry with the alternate access mode when the store access type mismatches.
    if (firstErr instanceof BlobAccessError) {
      try {
        const alt = otherAccess(preferredAccess);
        const result = await tryGetStream(pathname, alt);
        preferredAccess = alt;
        return result;
      } catch (secondErr) {
        console.warn('Blob cache read failed after access fallback:', secondErr);
        return null;
      }
    }
    console.warn('Blob cache read failed:', firstErr);
    return null;
  }
}

/** Permanently stores a generated audio clip so every device can reuse it. */
async function writeCachedTts(
  pathname: string,
  bytes: Uint8Array,
  contentType: string
): Promise<void> {
  if (!isBlobCacheEnabled()) return;
  const body = Buffer.from(bytes);
  const options = {
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType,
    cacheControlMaxAge: 31536000,
  };
  try {
    await put(pathname, body, { ...options, access: preferredAccess });
  } catch (firstErr) {
    if (firstErr instanceof BlobAccessError) {
      try {
        const alt = otherAccess(preferredAccess);
        await put(pathname, body, { ...options, access: alt });
        preferredAccess = alt;
        return;
      } catch (secondErr) {
        console.warn('Blob cache write failed after access fallback:', secondErr);
        return;
      }
    }
    console.warn('Blob cache write failed:', firstErr);
  }
}
// ---- End Blob cache ----

const ALLOWED_VOICES = new Set(['Kore', 'Zephyr', 'Puck', 'Charon', 'Fenrir']);
// Prefer Flash-Lite TTS for lowest latency; automatically fall back to Flash TTS if rate-limited.
const TTS_MODELS = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'] as const;

// In-memory per-model cooldown so warm instances skip rate-limited models in 0ms instead of waiting on 429s.
const modelCooldownUntil = new Map<string, number>();

const CACHE_HEADERS = {
  'Cache-Control': 'public, max-age=31536000, s-maxage=31536000, immutable',
  'CDN-Cache-Control': 'public, s-maxage=31536000, immutable',
  'Vercel-CDN-Cache-Control': 'public, s-maxage=31536000, immutable',
};

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey: string | undefined;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw Object.assign(
      new Error('GEMINI_API_KEY is not configured. Please add it in your Vercel Project Settings > Environment Variables.'),
      { status: 500 }
    );
  }
  if (cachedClient && cachedApiKey === apiKey) {
    return cachedClient;
  }
  cachedApiKey = apiKey;
  cachedClient = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      timeout: 12000,
      retryOptions: { attempts: 1 },
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  return cachedClient;
}

function isRateLimitError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  const statusCandidate =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : NaN;
  return statusCandidate === 429 || raw.includes('RESOURCE_EXHAUSTED');
}

function recordModelCooldown(model: string, err: unknown): void {
  const raw = err instanceof Error ? err.message : String(err);
  // Look for Google's retryDelay (e.g. "retryDelay":"21s" or "65826s") and clamp to 30s..10m.
  const match = raw.match(/"retryDelay"\s*:\s*"(\d+)s"/);
  const parsedSec = match ? Number(match[1]) : 60;
  const clampedSec = Math.min(600, Math.max(30, Number.isFinite(parsedSec) ? parsedSec : 60));
  modelCooldownUntil.set(model, Date.now() + clampedSec * 1000);
}

function getErrorStatusAndMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const statusCandidate =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : NaN;

  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || statusCandidate === 403) {
    return {
      status: 403,
      message: 'Gemini API authentication failed. Please verify your GEMINI_API_KEY environment variable.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || statusCandidate === 429) {
    return {
      status: 429,
      message: 'Gemini API rate limit reached. Please wait a moment and try again.',
    };
  }
  if (Number.isFinite(statusCandidate) && statusCandidate >= 400 && statusCandidate < 600) {
    return { status: statusCandidate, message: raw };
  }
  return {
    status: 500,
    message: raw || 'An unexpected error occurred while contacting Gemini.',
  };
}

async function synthesizeWithGemini(
  ai: GoogleGenAI,
  text: string,
  voiceName: string
): Promise<{ audioBase64: string; mimeType: string }> {
  const now = Date.now();
  let lastErr: unknown;
  let triedAny = false;

  for (let i = 0; i < TTS_MODELS.length; i++) {
    const model = TTS_MODELS[i];
    const cooldownEnd = modelCooldownUntil.get(model) ?? 0;
    if (cooldownEnd > now) {
      continue;
    }

    triedAny = true;
    try {
      const interaction = await ai.interactions.create({
        model,
        store: false,
        input: [
          {
            type: 'user_input',
            content: [
              {
                type: 'text',
                text,
                annotations: [
                  {
                    type: 'speech_metadata',
                    style: 'clear, natural standard Japanese pronunciation, spoken once',
                  },
                ],
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [{ voice: voiceName }],
        },
      });

      const audio = interaction.output_audio;
      if (audio?.data) {
        modelCooldownUntil.delete(model);
        return {
          audioBase64: audio.data,
          mimeType: audio.mime_type || 'audio/wav',
        };
      }
      throw Object.assign(new Error('Gemini TTS did not return audio data.'), { status: 502 });
    } catch (err) {
      lastErr = err;
      if (isRateLimitError(err)) {
        recordModelCooldown(model, err);
        if (i < TTS_MODELS.length - 1) {
          console.warn(`TTS model ${model} rate-limited, falling back to ${TTS_MODELS[i + 1]}`);
          continue;
        }
      }
      throw err;
    }
  }

  if (!triedAny) {
    throw Object.assign(
      new Error('Gemini API rate limit reached (cooldown active).'),
      { status: 429 }
    );
  }
  throw lastErr;
}

// Fast CDN-cacheable GET endpoint returning raw binary audio/wav.
// Supports ?cacheOnly=1 for free, zero-quota background preloading of already-saved Blob clips.
export async function GET(request: Request): Promise<Response> {
  try {
    const url = new URL(request.url);
    const text = (url.searchParams.get('text') || '').trim();
    const requestedVoice = url.searchParams.get('voice') || 'Kore';
    const voiceName = ALLOWED_VOICES.has(requestedVoice) ? requestedVoice : 'Kore';
    const cacheOnly = url.searchParams.get('cacheOnly') === '1';

    if (!text) {
      return Response.json({ error: 'Text is required for speech generation.' }, { status: 400 });
    }
    if (text.length > 500) {
      return Response.json({ error: 'Text is too long for a single TTS request.' }, { status: 400 });
    }

    const blobPath = makeTtsBlobPath(text, voiceName);

    // 1. Permanent storage: stream directly from Vercel Blob without double-buffering in memory.
    const cached = await readCachedTtsStream(blobPath);
    if (cached) {
      const headers: Record<string, string> = {
        'Content-Type': cached.contentType,
        'X-Kotoba-Audio-Source': 'blob',
        ...CACHE_HEADERS,
      };
      if (cached.size !== null) {
        headers['Content-Length'] = String(cached.size);
      }
      return new Response(cached.stream, { status: 200, headers });
    }

    // 2. For background preloading (?cacheOnly=1), never spend Gemini quota—return 204 immediately.
    if (cacheOnly) {
      return new Response(null, {
        status: 204,
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    // 3. First time this word is requested: generate with Gemini, return immediately, and persist to Blob in background.
    const ai = getAiClient();
    const { audioBase64, mimeType } = await synthesizeWithGemini(ai, text, voiceName);
    const audioBytes = Buffer.from(audioBase64, 'base64');

    waitUntil(writeCachedTts(blobPath, audioBytes, mimeType));

    return new Response(audioBytes, {
      status: 200,
      headers: {
        'Content-Type': mimeType,
        'Content-Length': String(audioBytes.byteLength),
        'X-Kotoba-Audio-Source': 'gemini',
        ...CACHE_HEADERS,
      },
    });
  } catch (err) {
    const { status, message } = getErrorStatusAndMessage(err);
    console.error('Error in GET /api/ai/tts:', err);
    return Response.json(
      { error: message },
      { status, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      text?: unknown;
      voiceName?: unknown;
    };

    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    const requestedVoice = typeof body?.voiceName === 'string' ? body.voiceName : 'Kore';
    const voiceName = ALLOWED_VOICES.has(requestedVoice) ? requestedVoice : 'Kore';

    if (!text) {
      return Response.json({ error: 'Text is required for speech generation.' }, { status: 400 });
    }
    if (text.length > 500) {
      return Response.json({ error: 'Text is too long for a single TTS request.' }, { status: 400 });
    }

    const blobPath = makeTtsBlobPath(text, voiceName);
    const cached = await readCachedTtsStream(blobPath);
    if (cached) {
      const buf = Buffer.from(await new Response(cached.stream).arrayBuffer());
      return Response.json({ audioBase64: buf.toString('base64'), mimeType: cached.contentType });
    }

    const ai = getAiClient();
    const { audioBase64, mimeType } = await synthesizeWithGemini(ai, text, voiceName);
    waitUntil(writeCachedTts(blobPath, Buffer.from(audioBase64, 'base64'), mimeType));

    return Response.json({ audioBase64, mimeType });
  } catch (err) {
    const { status, message } = getErrorStatusAndMessage(err);
    console.error('Error in POST /api/ai/tts:', err);
    return Response.json({ error: message }, { status });
  }
}
