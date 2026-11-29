import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw Object.assign(
      new Error('GEMINI_API_KEY is not configured. Please check Settings > Secrets.'),
      { status: 500 }
    );
  }
  return new GoogleGenAI({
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
      message: 'Gemini API authentication failed. Please verify your API key in Settings > Secrets.',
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

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const msg = error instanceof Error ? error.message : String(error);
      const isTransient =
        msg.includes('503') ||
        msg.includes('500') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('fetch failed');
      if (!isTransient || attempt === maxAttempts) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
    }
  }
  throw lastError;
}

const app = express();
app.use(express.json({ limit: '1mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Natural Japanese Audio (Gemini TTS)
const ALLOWED_VOICES = new Set(['Kore', 'Zephyr', 'Puck', 'Charon', 'Fenrir']);
const TTS_MODELS = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'] as const;
const modelCooldownUntil = new Map<string, number>();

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
  const match = raw.match(/"retryDelay"\s*:\s*"(\d+)s"/);
  const parsedSec = match ? Number(match[1]) : 60;
  const clampedSec = Math.min(600, Math.max(30, Number.isFinite(parsedSec) ? parsedSec : 60));
  modelCooldownUntil.set(model, Date.now() + clampedSec * 1000);
}

async function generateTtsAudio(
  text: string,
  voiceName: string
): Promise<{ audioBase64: string; mimeType: string }> {
  const ai = getAiClient();
  const now = Date.now();
  let lastErr: unknown;
  let triedAny = false;

  for (let i = 0; i < TTS_MODELS.length; i++) {
    const model = TTS_MODELS[i];
    if ((modelCooldownUntil.get(model) ?? 0) > now) {
      continue;
    }

    triedAny = true;
    try {
      const interaction = await withRetry(() =>
        ai.interactions.create({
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
        })
      );
      const audioBase64 = interaction.output_audio?.data;
      const mimeType = interaction.output_audio?.mime_type || 'audio/wav';
      if (audioBase64) {
        modelCooldownUntil.delete(model);
        return { audioBase64, mimeType };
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
    throw Object.assign(new Error('Gemini API rate limit reached (cooldown active).'), { status: 429 });
  }
  throw lastErr;
}

app.get('/api/ai/tts', async (req, res) => {
  try {
    const text = typeof req.query?.text === 'string' ? req.query.text.trim() : '';
    const requestedVoice = typeof req.query?.voice === 'string' ? req.query.voice : 'Kore';
    const voiceName = ALLOWED_VOICES.has(requestedVoice) ? requestedVoice : 'Kore';
    const cacheOnly = req.query?.cacheOnly === '1';

    if (!text) {
      res.status(400).json({ error: 'Text is required for speech generation.' });
      return;
    }
    if (text.length > 500) {
      res.status(400).json({ error: 'Text is too long for a single TTS request.' });
      return;
    }
    if (cacheOnly) {
      res.status(204).end();
      return;
    }

    const { audioBase64, mimeType } = await generateTtsAudio(text, voiceName);
    const audioBytes = Buffer.from(audioBase64, 'base64');
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(audioBytes);
  } catch (err) {
    const { status, message } = getErrorStatusAndMessage(err);
    console.error('Error in GET /api/ai/tts:', err);
    res.status(status).json({ error: message });
  }
});

app.post('/api/ai/tts', async (req, res) => {
  try {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const requestedVoice = typeof req.body?.voiceName === 'string' ? req.body.voiceName : 'Kore';
    const voiceName = ALLOWED_VOICES.has(requestedVoice) ? requestedVoice : 'Kore';

    if (!text) {
      res.status(400).json({ error: 'Text is required for speech generation.' });
      return;
    }
    if (text.length > 500) {
      res.status(400).json({ error: 'Text is too long for a single TTS request.' });
      return;
    }

    const { audioBase64, mimeType } = await generateTtsAudio(text, voiceName);
    res.json({ audioBase64, mimeType });
  } catch (err) {
    const { status, message } = getErrorStatusAndMessage(err);
    console.error('Error in POST /api/ai/tts:', err);
    res.status(status).json({ error: message });
  }
});

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kotoba server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Kotoba server:', err);
  process.exit(1);
});
