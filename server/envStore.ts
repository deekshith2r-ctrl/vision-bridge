import fs from 'node:fs/promises';
import path from 'node:path';

export const ENV_LOCAL_PATH = path.resolve(process.cwd(), '.env.local');

export function maskApiKey(key: string | undefined | null): string | null {
  if (!key) return null;
  const trimmed = key.trim();
  if (!trimmed) return null;
  if (trimmed.length <= 10) return `${trimmed.slice(0, 3)}••••`;
  return `${trimmed.slice(0, 6)}••••••${trimmed.slice(-4)}`;
}

export function getActiveEnvKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  return key ? key : null;
}

export async function saveEnvLocalApiKey(apiKey: string): Promise<{ maskedKey: string | null }> {
  const cleanKey = apiKey.trim();
  let lines: string[] = [];

  try {
    const existing = await fs.readFile(ENV_LOCAL_PATH, 'utf8');
    lines = existing.split(/\r?\n/);
  } catch (err) {
    const nodeErr = err as NodeJS.ErrnoException;
    if (nodeErr.code !== 'ENOENT') {
      throw err;
    }
  }

  const filtered = lines.filter((line) => !/^\s*GEMINI_API_KEY\s*=/.test(line));
  while (filtered.length > 0 && filtered[filtered.length - 1] === '') {
    filtered.pop();
  }

  if (cleanKey) {
    const serializedValue = /[\s#"']/.test(cleanKey)
      ? JSON.stringify(cleanKey)
      : cleanKey;
    filtered.push(`GEMINI_API_KEY=${serializedValue}`);
    process.env.GEMINI_API_KEY = cleanKey;
  } else {
    delete process.env.GEMINI_API_KEY;
  }

  const nextContent = filtered.length > 0 ? `${filtered.join('\n')}\n` : '';
  await fs.writeFile(ENV_LOCAL_PATH, nextContent, { encoding: 'utf8', mode: 0o600 });

  return { maskedKey: maskApiKey(cleanKey) };
}
