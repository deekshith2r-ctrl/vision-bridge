import { GoogleGenAI } from '@google/genai';
import type {
  ExtractionRequest,
  ExtractionStats,
  ExtractionUsage,
  ExtractSSEEvent,
  MediaResolution,
  ModelId,
  ThinkingLevel,
} from '../shared/types.ts';
import { DEFAULT_MODEL_ID, MODELS } from '../shared/presets.ts';
import { buildPrompts } from './prompts.ts';

const VALID_MODELS = new Set<string>(MODELS.map((m) => m.id));

function resolveModel(model?: string): ModelId {
  if (model && VALID_MODELS.has(model)) {
    return model as ModelId;
  }
  return DEFAULT_MODEL_ID;
}

function resolveMediaResolution(res?: string): MediaResolution {
  if (res === 'medium' || res === 'high' || res === 'ultra_high') {
    return res;
  }
  return 'high';
}

function resolveThinkingLevel(level?: string): ThinkingLevel {
  if (level === 'low' || level === 'medium' || level === 'high') {
    return level;
  }
  return 'medium';
}

function normalizeUsage(raw: Record<string, unknown> | undefined): ExtractionUsage | null {
  if (!raw) return null;
  const inputTokens = Number(raw.total_input_tokens ?? 0);
  const outputTokens = Number(raw.total_output_tokens ?? 0);
  const thoughtTokens = Number(raw.total_thought_tokens ?? 0);
  const totalTokens = Number(raw.total_tokens ?? inputTokens + outputTokens + thoughtTokens);
  return {
    inputTokens,
    outputTokens,
    thoughtTokens,
    totalTokens,
  };
}

export function formatGeminiError(err: unknown, model: ModelId): { message: string; code?: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  const lower = rawMessage.toLowerCase();

  if (lower.includes('503') || lower.includes('service_unavailable') || lower.includes('high demand') || lower.includes('unavailable')) {
    return {
      code: 'SERVICE_UNAVAILABLE',
      message: `Model "${model}" is temporarily overloaded (503 high demand). Retry in a moment or switch to Gemini 3.5 Flash-Lite (Free Tier).`,
    };
  }
  if (lower.includes('api_key_invalid') || lower.includes('api key not valid') || lower.includes('401') || lower.includes('unauthenticated')) {
    return {
      code: 'INVALID_API_KEY',
      message: 'Invalid Gemini API key. Open Settings to paste a valid key from aistudio.google.com.',
    };
  }
  if (lower.includes('quota') || lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('rate limit')) {
    const paidOnlyHint =
      model === 'gemini-4-argon' || model === 'gemini-4-carbon'
        ? ` Note: ${model} requires a Paid Tier AI Studio project — switch to Gemini 4 Hydrogen for the Free Tier.`
        : ' Wait a few seconds and retry, or switch to Gemini 3.5 Flash-Lite.';
    return {
      code: 'RATE_LIMIT',
      message: `Gemini API rate limit or quota exceeded (${model}).${paidOnlyHint}`,
    };
  }
  if (lower.includes('not found') || lower.includes('permission_denied') || lower.includes('403') || lower.includes('paid tier')) {
    return {
      code: 'MODEL_UNAVAILABLE',
      message: `Model "${model}" is unavailable for this API key (${rawMessage}). Try Gemini 4 Hydrogen (Free Tier).`,
    };
  }
  return {
    code: 'GEMINI_ERROR',
    message: rawMessage || 'Unexpected error calling Gemini API.',
  };
}

export async function testGeminiConnection(apiKey: string): Promise<{ ok: boolean; model: string; latencyMs: number }> {
  const ai = new GoogleGenAI({ apiKey });
  const startedAt = Date.now();
  const interaction = await ai.interactions.create(
    {
      model: 'gemini-3.5-flash-lite',
      input: [{ type: 'user_input', content: [{ type: 'text', text: 'Reply with: OK' }] }],
      generation_config: {
        thinking_level: 'low',
        max_output_tokens: 64,
      },
      store: false,
    },
    { retries: { strategy: 'none' } },
  );
  const text = interaction.output_text?.trim() ?? '';
  if (!text && !interaction.id) {
    throw new Error('Empty verification response from Gemini API.');
  }
  return {
    ok: true,
    model: 'gemini-3.5-flash-lite',
    latencyMs: Date.now() - startedAt,
  };
}

function isTransientOverload(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  const status = (err as { statusCode?: number; status?: number })?.statusCode ?? (err as { status?: number })?.status;
  return status === 503 || msg.includes('503') || msg.includes('service_unavailable') || msg.includes('high demand');
}

export async function streamExtraction(params: {
  apiKey: string;
  request: ExtractionRequest;
  signal: AbortSignal;
  onEvent: (event: ExtractSSEEvent) => void;
}): Promise<void> {
  const { apiKey, request, signal, onEvent } = params;
  const requestedModel = resolveModel(request.model);
  const mediaResolution = resolveMediaResolution(request.mediaResolution);
  const thinkingLevel = resolveThinkingLevel(request.thinkingLevel);

  const { systemInstruction, userPrompt } = buildPrompts({
    mode: request.mode,
    images: request.images,
    extraFocus: request.extraFocus,
  });

  const userContent = [
    { type: 'text' as const, text: userPrompt },
    ...request.images.flatMap((img, idx) => [
      {
        type: 'text' as const,
        text: `--- Image ${idx + 1}: ${img.name} (${img.width || '?'}x${img.height || '?'}px) ---`,
      },
      {
        type: 'image' as const,
        data: img.dataBase64,
        mime_type: img.mimeType,
        resolution: mediaResolution,
      },
    ]),
  ];

  const ai = new GoogleGenAI({ apiKey });
  const startedAt = Date.now();
  let firstTokenMs: number | null = null;
  let usage: ExtractionUsage | null = null;
  let activeModel: ModelId = requestedModel;

  const runModelStream = async (modelToRun: ModelId) => {
    onEvent({
      type: 'status',
      stage: 'connecting',
      message: `Sending ${request.images.length} image${request.images.length > 1 ? 's' : ''} to ${modelToRun}...`,
    });

    const stream = await ai.interactions.create(
      {
        model: modelToRun,
        system_instruction: systemInstruction,
        input: [
          {
            type: 'user_input',
            content: userContent,
          },
        ],
        generation_config: {
          thinking_level: thinkingLevel,
          max_output_tokens: 65536,
        },
        store: false,
        stream: true,
      },
      { signal, retries: { strategy: 'none' } },
    );

    for await (const event of stream) {
      if (signal.aborted) break;

      if (event.event_type === 'step.start') {
        const stepType = (event as { step?: { type?: string } }).step?.type;
        if (stepType === 'thought') {
          onEvent({ type: 'status', stage: 'thinking', message: 'Analyzing visual layout and text...' });
        } else if (stepType === 'model_output') {
          onEvent({ type: 'status', stage: 'streaming', message: 'Streaming structured description...' });
        }
      } else if (event.event_type === 'step.delta') {
        const delta = (event as { delta?: { type?: string; text?: string; content?: { text?: string } } }).delta;
        if (!delta) continue;

        if (delta.type === 'text' && typeof delta.text === 'string' && delta.text.length > 0) {
          if (firstTokenMs === null) {
            firstTokenMs = Date.now() - startedAt;
          }
          onEvent({ type: 'delta', text: delta.text });
        } else if (delta.type === 'thought_summary' && typeof delta.content?.text === 'string') {
          onEvent({ type: 'thought', text: delta.content.text });
        }
      } else if (event.event_type === 'interaction.completed') {
        const interaction = (event as { interaction?: { usage?: Record<string, unknown> } }).interaction;
        usage = normalizeUsage(interaction?.usage);
      } else if (event.event_type === 'error') {
        const errObj = (event as { error?: { message?: string; code?: string } }).error;
        throw new Error(errObj?.message || 'Gemini stream error');
      }
    }
  };

  try {
    await runModelStream(activeModel);
  } catch (err) {
    if (
      !signal.aborted &&
      firstTokenMs === null &&
      activeModel === 'gemini-4-hydrogen' &&
      isTransientOverload(err)
    ) {
      activeModel = 'gemini-3.5-flash-lite';
      onEvent({
        type: 'status',
        stage: 'connecting',
        message: 'gemini-4-hydrogen is busy (503) — falling back to gemini-3.5-flash-lite (Free Tier)...',
      });
      await runModelStream(activeModel);
    } else {
      throw err;
    }
  }

  if (!signal.aborted) {
    const stats: ExtractionStats = {
      model: activeModel,
      latencyMs: Date.now() - startedAt,
      firstTokenMs,
      usage,
    };
    onEvent({ type: 'done', stats });
  }
}
