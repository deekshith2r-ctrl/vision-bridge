import dotenv from 'dotenv';
import express from 'express';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { ExtractionRequest, ExtractSSEEvent } from '../shared/types.ts';
import { DEFAULT_MODEL_ID } from '../shared/presets.ts';
import { ENV_LOCAL_PATH, getActiveEnvKey, maskApiKey, saveEnvLocalApiKey } from './envStore.ts';
import { formatGeminiError, streamExtraction, testGeminiConnection } from './gemini.ts';

dotenv.config({ path: ENV_LOCAL_PATH });
dotenv.config();

const execFileAsync = promisify(execFile);
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const HOST = process.env.HOST || (IS_PROD ? '0.0.0.0' : '127.0.0.1');

function resolveApiKey(req: express.Request): string | null {
  const headerKey = req.header('x-gemini-api-key')?.trim();
  if (headerKey) return headerKey;
  return getActiveEnvKey();
}

function writeSSE(res: express.Response, payload: ExtractSSEEvent): void {
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '32mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, port: PORT });
  });

  app.get('/api/settings/status', (_req, res) => {
    const envKey = getActiveEnvKey();
    res.json({
      hasEnvKey: Boolean(envKey),
      maskedEnvKey: maskApiKey(envKey),
      envFilePath: '.env.local',
    });
  });

  app.post('/api/settings/key', async (req, res) => {
    try {
      const apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey : '';
      const result = await saveEnvLocalApiKey(apiKey);
      res.json({
        ok: true,
        hasEnvKey: Boolean(result.maskedKey),
        maskedEnvKey: result.maskedKey,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to write .env.local';
      res.status(500).json({ ok: false, message });
    }
  });

  app.post('/api/settings/test', async (req, res) => {
    const bodyKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
    const apiKey = bodyKey || resolveApiKey(req);
    if (!apiKey) {
      res.status(400).json({
        ok: false,
        message: 'No API key configured. Paste a Gemini API key from aistudio.google.com first.',
      });
      return;
    }
    try {
      const result = await testGeminiConnection(apiKey);
      res.json(result);
    } catch (err) {
      const formatted = formatGeminiError(err, DEFAULT_MODEL_ID);
      res.status(400).json({ ok: false, message: formatted.message, code: formatted.code });
    }
  });

  app.post('/api/heic-preview', async (req, res) => {
    if (process.platform !== 'darwin') {
      res.status(501).json({ ok: false, message: 'Server HEIC conversion is only available on macOS.' });
      return;
    }
    const base64 = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64 : '';
    if (!base64) {
      res.status(400).json({ ok: false, message: 'Missing image payload.' });
      return;
    }

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'visionbridge-heic-'));
    const inPath = path.join(tmpDir, 'input.heic');
    const outPath = path.join(tmpDir, 'output.jpg');

    try {
      await fs.writeFile(inPath, Buffer.from(base64, 'base64'));
      await execFileAsync('/usr/bin/sips', [
        '-s',
        'format',
        'jpeg',
        '-s',
        'formatOptions',
        '90',
        '-Z',
        '2400',
        inPath,
        '--out',
        outPath,
      ]);
      const jpegBuffer = await fs.readFile(outPath);
      res.json({
        ok: true,
        mimeType: 'image/jpeg',
        dataBase64: jpegBuffer.toString('base64'),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'HEIC conversion failed.';
      res.status(422).json({ ok: false, message });
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  app.post('/api/extract', async (req, res) => {
    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      res.status(401).json({
        message: 'Gemini API key is not configured. Open Settings to add your Google AI Studio key.',
        code: 'MISSING_API_KEY',
      });
      return;
    }

    const body = req.body as Partial<ExtractionRequest> | undefined;
    if (!body || !Array.isArray(body.images) || body.images.length === 0) {
      res.status(400).json({ message: 'Provide at least one image to analyze.' });
      return;
    }

    if (body.images.length > 20) {
      res.status(400).json({ message: 'Batch size is limited to 20 images per extraction.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const abortController = new AbortController();
    const onResponseClose = () => {
      // Only abort if the client closed the connection before the response finished naturally
      if (!res.writableEnded) {
        console.log('[VisionBridge] Client closed SSE stream early, aborting Gemini request');
        abortController.abort();
      }
    };
    res.on('close', onResponseClose);

    console.log(
      `[VisionBridge] POST /api/extract mode=${body.mode || 'general'} model=${body.model || DEFAULT_MODEL_ID} images=${body.images.length}`,
    );

    try {
      await streamExtraction({
        apiKey,
        request: {
          images: body.images,
          mode: body.mode || 'general',
          model: body.model || DEFAULT_MODEL_ID,
          extraFocus: body.extraFocus,
          mediaResolution: body.mediaResolution,
          thinkingLevel: body.thinkingLevel,
        },
        signal: abortController.signal,
        onEvent: (event) => {
          if (event.type === 'done') {
            console.log(
              `[VisionBridge] /api/extract completed model=${event.stats.model} latency=${event.stats.latencyMs}ms tokens=${event.stats.usage?.totalTokens ?? '?'}`,
            );
          }
          if (!res.writableEnded) {
            writeSSE(res, event);
          }
        },
      });
    } catch (err) {
      if (!abortController.signal.aborted && !res.writableEnded) {
        const formatted = formatGeminiError(err, body.model || DEFAULT_MODEL_ID);
        console.error('[VisionBridge] /api/extract error:', formatted.code, formatted.message);
        writeSSE(res, {
          type: 'error',
          message: formatted.message,
          code: formatted.code,
        });
      }
    } finally {
      res.off('close', onResponseClose);
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  if (IS_PROD) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = app.listen(PORT, HOST, (err?: Error) => {
    if (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === 'EADDRINUSE') {
        console.error(
          `[VisionBridge] Error: Port ${PORT} is already in use by another process.\n` +
            `Stop the existing process on port ${PORT} or run with another port (e.g. PORT=3001 npm run dev).`,
        );
      } else {
        console.error('[VisionBridge] Server failed to start:', err);
      }
      process.exit(1);
    }
    console.log(
      `VisionBridge ready at http://${HOST === '0.0.0.0' ? '0.0.0.0' : 'localhost'}:${PORT}`,
    );
  });
  server.on('error', (err: NodeJS.ErrnoException) => {
    console.error('[VisionBridge] Server socket error:', err.message);
    process.exit(1);
  });
}

createServer().catch((err) => {
  console.error('Failed to start VisionBridge server:', err);
  process.exit(1);
});
