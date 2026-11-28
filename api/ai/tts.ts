import { GoogleGenAI } from '@google/genai';

const ALLOWED_VOICES = new Set(['Kore', 'Zephyr', 'Puck', 'Charon', 'Fenrir']);
const TTS_MODELS = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'] as const;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw Object.assign(
      new Error('GEMINI_API_KEY is not configured. Please add it in your Vercel Project Settings > Environment Variables.'),
      { status: 500 }
    );
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isRateLimitError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  const statusCandidate =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : NaN;
  return statusCandidate === 429 || raw.includes('RESOURCE_EXHAUSTED');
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
  let lastErr: unknown;

  for (let i = 0; i < TTS_MODELS.length; i++) {
    const model = TTS_MODELS[i];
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
        return {
          audioBase64: audio.data,
          mimeType: audio.mime_type || 'audio/wav',
        };
      }
      throw Object.assign(new Error('Gemini TTS did not return audio data.'), { status: 502 });
    } catch (err) {
      lastErr = err;
      // If rate-limited on the primary model, fall back to the next TTS model
      if (isRateLimitError(err) && i < TTS_MODELS.length - 1) {
        console.warn(`TTS model ${model} rate-limited, falling back to ${TTS_MODELS[i + 1]}`);
        continue;
      }
      throw err;
    }
  }

  throw lastErr;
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

    const ai = getAiClient();
    const { audioBase64, mimeType } = await synthesizeWithGemini(ai, text, voiceName);

    return Response.json({ audioBase64, mimeType });
  } catch (err) {
    const { status, message } = getErrorStatusAndMessage(err);
    console.error('Error in /api/ai/tts:', err);
    return Response.json({ error: message }, { status });
  }
}
