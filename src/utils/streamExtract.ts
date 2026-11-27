import type { ExtractionRequest, ExtractSSEEvent } from '../../shared/types.ts';

export async function runStreamingExtraction(params: {
  request: ExtractionRequest;
  localApiKey?: string;
  signal: AbortSignal;
  onEvent: (event: ExtractSSEEvent) => void;
}): Promise<void> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (params.localApiKey?.trim()) {
    headers['x-gemini-api-key'] = params.localApiKey.trim();
  }

  const response = await fetch('/api/extract', {
    method: 'POST',
    headers,
    body: JSON.stringify(params.request),
    signal: params.signal,
  });

  if (!response.ok) {
    let errorMessage = `Request failed (${response.status})`;
    let errorCode: string | undefined;
    try {
      const errJson = (await response.json()) as { message?: string; code?: string };
      if (errJson.message) errorMessage = errJson.message;
      if (errJson.code) errorCode = errJson.code;
    } catch {
      // Keep fallback message
    }
    params.onEvent({ type: 'error', message: errorMessage, code: errorCode });
    return;
  }

  if (!response.body) {
    params.onEvent({ type: 'error', message: 'Server returned an empty stream.' });
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let receivedTerminalEvent = false;

  const emitFrame = (frame: string) => {
    const dataLines = frame
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim());

    if (dataLines.length === 0) return;
    const rawJson = dataLines.join('\n');
    try {
      const parsed = JSON.parse(rawJson) as ExtractSSEEvent;
      if (parsed.type === 'done' || parsed.type === 'error') {
        receivedTerminalEvent = true;
      }
      params.onEvent(parsed);
    } catch {
      // Ignore malformed partial frame
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split('\n\n');
    buffer = frames.pop() ?? '';

    for (const frame of frames) {
      emitFrame(frame);
    }
  }

  buffer += decoder.decode();
  if (buffer.trim()) {
    for (const frame of buffer.split('\n\n')) {
      emitFrame(frame);
    }
  }

  if (!receivedTerminalEvent && !params.signal.aborted) {
    params.onEvent({
      type: 'error',
      code: 'STREAM_ENDED',
      message: 'Extraction stream closed without returning a completion or error event. Check the server terminal logs.',
    });
  }
}
