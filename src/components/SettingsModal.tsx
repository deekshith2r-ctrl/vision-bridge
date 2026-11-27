import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  HardDrive,
  KeyRound,
  Loader2,
  ShieldCheck,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ImageCompressionPreset, KeyStatusResponse } from '../../shared/types.ts';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  keyStatus: KeyStatusResponse | null;
  localApiKey: string;
  compressionPreset: ImageCompressionPreset;
  onChangeCompressionPreset: (preset: ImageCompressionPreset) => void;
  onSaveLocalApiKey: (key: string) => void;
  onRefreshKeyStatus: () => Promise<void>;
}

const COMPRESSION_OPTIONS: {
  id: ImageCompressionPreset;
  label: string;
  desc: string;
}[] = [
  {
    id: 'high_ocr',
    label: 'High-DPI OCR (Recommended)',
    desc: 'Caps longest edge at 2400px using crisp lossless/near-lossless WebP/PNG so tiny code & UI text stays razor-sharp.',
  },
  {
    id: 'balanced',
    label: 'Balanced Batch',
    desc: 'Caps longest edge at 1600px for ultra-fast uploads when pasting 5+ large Retina screenshots together.',
  },
  {
    id: 'original',
    label: 'Original Unmodified',
    desc: 'Sends raw decoded pixels without resizing (fastest locally, larger upload payload up to 20MB Gemini inline limit).',
  },
];

export function SettingsModal({
  isOpen,
  onClose,
  keyStatus,
  localApiKey,
  compressionPreset,
  onChangeCompressionPreset,
  onSaveLocalApiKey,
  onRefreshKeyStatus,
}: SettingsModalProps) {
  const [draftKey, setDraftKey] = useState('');
  const [storageTarget, setStorageTarget] = useState<'env_local' | 'browser'>('env_local');
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setDraftKey(localApiKey || '');
    setStorageTarget(localApiKey && !keyStatus?.hasEnvKey ? 'browser' : 'env_local');
    setFeedback(null);
  }, [isOpen, localApiKey, keyStatus?.hasEnvKey]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSave = async () => {
    const trimmed = draftKey.trim();
    if (!trimmed) {
      setFeedback({ type: 'error', message: 'Paste a Gemini API key first, or click Clear to remove.' });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      if (storageTarget === 'env_local') {
        const resp = await fetch('/api/settings/key', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ apiKey: trimmed }),
        });
        const json = (await resp.json()) as { ok?: boolean; message?: string };
        if (!resp.ok || !json.ok) {
          throw new Error(json.message || 'Failed to save to .env.local');
        }
        onSaveLocalApiKey('');
        await onRefreshKeyStatus();
        setDraftKey('');
        setFeedback({
          type: 'success',
          message: 'Saved securely to .env.local on disk. Ready to extract.',
        });
      } else {
        onSaveLocalApiKey(trimmed);
        setFeedback({
          type: 'success',
          message: 'Saved to browser localStorage. Ready to extract.',
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to save API key.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      onSaveLocalApiKey('');
      await fetch('/api/settings/key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: '' }),
      });
      await onRefreshKeyStatus();
      setDraftKey('');
      setFeedback({ type: 'success', message: 'Cleared stored API keys.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to clear key.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setFeedback(null);
    try {
      const candidate = draftKey.trim() || localApiKey.trim();
      const resp = await fetch('/api/settings/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(candidate ? { apiKey: candidate } : {}),
      });
      const json = (await resp.json()) as {
        ok?: boolean;
        model?: string;
        latencyMs?: number;
        message?: string;
      };
      if (!resp.ok || !json.ok) {
        throw new Error(json.message || 'Verification failed.');
      }
      setFeedback({
        type: 'success',
        message: `Connected! Verified with ${json.model} in ${json.latencyMs}ms.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Connection test failed.',
      });
    } finally {
      setTesting(false);
    }
  };

  const activeSourceLabel = localApiKey
    ? 'Active via browser localStorage'
    : keyStatus?.hasEnvKey
      ? `Active via .env.local (${keyStatus.maskedEnvKey})`
      : 'Not configured yet';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-800 bg-[#0d111a] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800/80 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-sky-500/25 bg-sky-500/10 text-sky-400">
              <KeyRound className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                VisionBridge Settings
              </h2>
              <p className="text-xs text-slate-400">
                Configure your local Gemini API key &amp; client OCR optimizer
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
            aria-label="Close settings"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[78vh] space-y-5 overflow-y-auto p-5">
          {/* API Key Section */}
          <div className="space-y-3 rounded-xl border border-slate-800/90 bg-[#090b10] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Google AI Studio API Key
                </span>
                <div className="mt-0.5 flex items-center gap-1.5 text-xs">
                  <span
                    className={`inline-block h-2 w-2 rounded-full ${
                      localApiKey || keyStatus?.hasEnvKey
                        ? 'bg-emerald-400'
                        : 'bg-amber-400'
                    }`}
                  />
                  <span className="text-slate-400">{activeSourceLabel}</span>
                </div>
              </div>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1.5 text-xs font-medium text-sky-300 transition hover:bg-sky-500/20"
              >
                <span>Get Free Key</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>

            <div className="relative">
              <input
                type={showKey ? 'text' : 'password'}
                value={draftKey}
                onChange={(e) => setDraftKey(e.target.value)}
                placeholder={
                  keyStatus?.hasEnvKey
                    ? `Current .env.local key: ${keyStatus.maskedEnvKey} (paste to replace)`
                    : 'AIzaSy...'
                }
                className="w-full rounded-lg border border-slate-800 bg-[#0d111a] py-2.5 pl-3.5 pr-10 font-mono text-xs text-slate-100 placeholder-slate-500 outline-none transition focus:border-sky-500/60 focus:ring-1 focus:ring-sky-500/40"
                autoComplete="off"
                spellCheck={false}
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-500 transition hover:text-slate-200"
                title={showKey ? 'Hide key' : 'Show key'}
              >
                {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setStorageTarget('env_local')}
                className={`flex items-start gap-2 rounded-lg border p-2.5 text-left transition ${
                  storageTarget === 'env_local'
                    ? 'border-sky-500/50 bg-sky-500/10 text-slate-100'
                    : 'border-slate-800 bg-[#0d111a]/60 text-slate-400 hover:border-slate-700'
                }`}
              >
                <HardDrive className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400" />
                <div>
                  <div className="text-xs font-medium">Save to .env.local</div>
                  <div className="text-[11px] text-slate-400">
                    Server-side only, gitignored
                  </div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setStorageTarget('browser')}
                className={`flex items-start gap-2 rounded-lg border p-2.5 text-left transition ${
                  storageTarget === 'browser'
                    ? 'border-sky-500/50 bg-sky-500/10 text-slate-100'
                    : 'border-slate-800 bg-[#0d111a]/60 text-slate-400 hover:border-slate-700'
                }`}
              >
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-400" />
                <div>
                  <div className="text-xs font-medium">Browser localStorage</div>
                  <div className="text-[11px] text-slate-400">
                    Sent per request over localhost
                  </div>
                </div>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-50"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Save Key</span>
                </button>
                <button
                  type="button"
                  onClick={handleTest}
                  disabled={testing}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-800 disabled:opacity-50"
                >
                  {testing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
                  ) : (
                    <Zap className="h-3.5 w-3.5 text-amber-400" />
                  )}
                  <span>Test Key</span>
                </button>
              </div>
              {(keyStatus?.hasEnvKey || localApiKey) && (
                <button
                  type="button"
                  onClick={handleClear}
                  disabled={saving}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs text-rose-400 transition hover:bg-rose-500/10"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear Key</span>
                </button>
              )}
            </div>

            {feedback && (
              <div
                className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
                  feedback.type === 'success'
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                    : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                }`}
              >
                {feedback.type === 'success' && (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                )}
                <span>{feedback.message}</span>
              </div>
            )}
          </div>

          {/* Client Image Optimization */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Client-Side Image Optimization
            </div>
            <div className="space-y-2">
              {COMPRESSION_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeCompressionPreset(opt.id)}
                  className={`w-full rounded-xl border p-3 text-left transition ${
                    compressionPreset === opt.id
                      ? 'border-sky-500/50 bg-sky-500/10'
                      : 'border-slate-800/90 bg-[#090b10] hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-100">
                      {opt.label}
                    </span>
                    <span
                      className={`h-3.5 w-3.5 rounded-full border ${
                        compressionPreset === opt.id
                          ? 'border-sky-400 bg-sky-400 shadow-[0_0_0_3px_rgba(56,189,248,0.2)]'
                          : 'border-slate-600'
                      }`}
                    />
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                    {opt.desc}
                  </p>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
