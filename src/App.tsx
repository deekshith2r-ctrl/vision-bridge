import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Code,
  Copy,
  Eye,
  KeyRound,
  Layers,
  PanelLeftOpen,
  Play,
  RefreshCw,
  ScanEye,
  Settings,
  Sparkles,
  Square,
  Timer,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ExtractionStats,
  HistoryItem,
  KeyStatusResponse,
  ModelId,
} from '../shared/types.ts';
import {
  DEFAULT_MODEL_ID,
  formatPromptReadyText,
  MODE_MAP,
  MODELS,
} from '../shared/presets.ts';
import { HistorySidebar } from './components/HistorySidebar.tsx';
import { type AddFilesSource, ImageQueue } from './components/ImageQueue.tsx';
import { MarkdownOutput } from './components/MarkdownOutput.tsx';
import { ModeSelector } from './components/ModeSelector.tsx';
import { SettingsModal } from './components/SettingsModal.tsx';
import type { ProcessedImage } from './utils/imageProcessor.ts';
import {
  isSupportedImageFile,
  processImageFile,
  toPayload,
} from './utils/imageProcessor.ts';
import {
  loadHistory,
  loadLocalApiKey,
  loadPrefs,
  saveHistory,
  saveLocalApiKey,
  savePrefs,
  type UserPrefs,
} from './utils/storage.ts';
import { runStreamingExtraction } from './utils/streamExtract.ts';

export function App() {
  const [prefs, setPrefs] = useState<UserPrefs>(() => loadPrefs());
  const [localApiKey, setLocalApiKey] = useState<string>(() => loadLocalApiKey());
  const [keyStatus, setKeyStatus] = useState<KeyStatusResponse | null>(null);

  const [images, setImages] = useState<ProcessedImage[]>([]);
  const [isProcessingFiles, setIsProcessingFiles] = useState(false);
  const [extraFocus, setExtraFocus] = useState('');

  const [markdown, setMarkdown] = useState('');
  const [thoughtTrace, setThoughtTrace] = useState('');
  const [showThoughts, setShowThoughts] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [stats, setStats] = useState<ExtractionStats | null>(null);
  const [errorBanner, setErrorBanner] = useState<{ message: string; code?: string } | null>(null);

  const [viewMode, setViewMode] = useState<'rendered' | 'raw'>('rendered');
  const [copiedKind, setCopiedKind] = useState<'prompt' | 'raw' | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [history, setHistory] = useState<HistoryItem[]>(() => loadHistory());
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);
  const [activeHistoryMeta, setActiveHistoryMeta] = useState<HistoryItem | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<ProcessedImage | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const markdownBufferRef = useRef('');
  const thoughtBufferRef = useRef('');

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  const updatePrefs = useCallback((patch: Partial<UserPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      savePrefs(next);
      return next;
    });
  }, []);

  const refreshKeyStatus = useCallback(async () => {
    try {
      const resp = await fetch('/api/settings/status');
      if (resp.ok) {
        const data = (await resp.json()) as KeyStatusResponse;
        setKeyStatus(data);
      }
    } catch {
      // Ignore network status error
    }
  }, []);

  useEffect(() => {
    void refreshKeyStatus();
  }, [refreshKeyStatus]);

  const hasConfiguredKey = Boolean(localApiKey.trim() || keyStatus?.hasEnvKey);

  const startExtraction = useCallback(
    async (targetImages: ProcessedImage[], overrideModel?: ModelId) => {
      if (targetImages.length === 0 || isStreaming) return;
      if (!hasConfiguredKey) {
        setErrorBanner({
          code: 'MISSING_API_KEY',
          message:
            'Add your free Google AI Studio API key in Settings before extracting.',
        });
        setSettingsOpen(true);
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setIsStreaming(true);
      setErrorBanner(null);
      setMarkdown('');
      setThoughtTrace('');
      setStats(null);
      setStatusMessage('Preparing request...');
      setActiveHistoryId(null);
      setActiveHistoryMeta(null);
      markdownBufferRef.current = '';
      thoughtBufferRef.current = '';

      const payloadImages = toPayload(targetImages);
      const snapshotMode = prefs.mode;
      const snapshotModel = overrideModel ?? prefs.model;
      const snapshotFocus = extraFocus;
      const snapshotThumbs = targetImages.slice(0, 3).map((img) => ({
        name: img.name,
        dataUrl: img.thumbnailUrl || img.previewUrl,
        width: img.width,
        height: img.height,
      }));
      const snapshotCount = targetImages.length;

      try {
        await runStreamingExtraction({
          request: {
            images: payloadImages,
            mode: snapshotMode,
            model: snapshotModel,
            extraFocus: snapshotFocus,
            mediaResolution: prefs.mediaResolution,
            thinkingLevel: prefs.thinkingLevel,
          },
          localApiKey,
          signal: controller.signal,
          onEvent: (event) => {
            if (event.type === 'status') {
              setStatusMessage(event.message);
            } else if (event.type === 'thought') {
              thoughtBufferRef.current += event.text;
              setThoughtTrace(thoughtBufferRef.current);
            } else if (event.type === 'delta') {
              markdownBufferRef.current += event.text;
              setMarkdown(markdownBufferRef.current);
            } else if (event.type === 'done') {
              setStats(event.stats);
              setStatusMessage('');

              const finalText = markdownBufferRef.current.trim();
              if (finalText) {
                const entry: HistoryItem = {
                  id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                  createdAt: Date.now(),
                  mode: snapshotMode,
                  model: event.stats.model,
                  extraFocus: snapshotFocus,
                  imageCount: snapshotCount,
                  thumbnails: snapshotThumbs,
                  markdown: finalText,
                  stats: event.stats,
                };
                setHistory((prev) => saveHistory([entry, ...prev]));
                setActiveHistoryId(entry.id);
                setActiveHistoryMeta(entry);
              }
            } else if (event.type === 'error') {
              setErrorBanner({ message: event.message, code: event.code });
              setStatusMessage('');
            }
          },
        });
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setErrorBanner({
            message: err instanceof Error ? err.message : 'Extraction stream interrupted.',
          });
        }
      } finally {
        setIsStreaming(false);
        setStatusMessage('');
      }
    },
    [
      extraFocus,
      hasConfiguredKey,
      isStreaming,
      localApiKey,
      prefs.mediaResolution,
      prefs.mode,
      prefs.model,
      prefs.thinkingLevel,
    ],
  );

  const handleExtract = useCallback(async () => {
    await startExtraction(images);
  }, [images, startExtraction]);

  const handleAddFiles = useCallback(
    async (rawFiles: File[], source: AddFilesSource) => {
      const supported = rawFiles.filter(isSupportedImageFile);
      const unsupportedCount = rawFiles.length - supported.length;

      if (supported.length === 0) {
        if (rawFiles.length > 0) {
          setErrorBanner({
            message: 'Unsupported file type. Drop PNG, JPG, WEBP, or HEIC images.',
          });
        }
        return;
      }

      setErrorBanner(null);
      setIsProcessingFiles(true);
      try {
        const processed = await Promise.all(
          supported.map((f) => processImageFile(f, prefs.compressionPreset)),
        );

        const isSinglePasteOrDrop =
          processed.length === 1 && (source === 'paste' || source === 'drop');
        const shouldReplaceCompletedPaste =
          source === 'paste' &&
          processed.length === 1 &&
          prefs.autoExtract &&
          images.length === 1 &&
          markdown.trim().length > 0 &&
          !isStreaming;
        const shouldAutoExtract =
          isSinglePasteOrDrop &&
          prefs.autoExtract &&
          !isStreaming &&
          hasConfiguredKey &&
          (images.length === 0 || shouldReplaceCompletedPaste);

        if (shouldReplaceCompletedPaste) {
          setImages([processed[0]]);
        } else {
          setImages((prev) => [...prev, ...processed].slice(0, 20));
        }

        setActiveHistoryId(null);
        setActiveHistoryMeta(null);

        if (shouldAutoExtract) {
          showToast('Auto-extracting image...');
          void startExtraction([processed[0]]);
        } else if (unsupportedCount > 0) {
          showToast(
            `Added ${processed.length} image${processed.length > 1 ? 's' : ''} (${unsupportedCount} unsupported skipped)`,
          );
        } else {
          showToast(
            `Added ${processed.length} image${processed.length > 1 ? 's' : ''}`,
          );
        }
      } catch (err) {
        setErrorBanner({
          message:
            err instanceof Error ? err.message : 'Failed to decode selected image(s).',
        });
      } finally {
        setIsProcessingFiles(false);
      }
    },
    [
      hasConfiguredKey,
      images.length,
      isStreaming,
      markdown,
      prefs.autoExtract,
      prefs.compressionPreset,
      showToast,
      startExtraction,
    ],
  );

  // Global clipboard Cmd+V / Ctrl+V anywhere on the page
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      const pastedFiles: File[] = [];
      for (const item of Array.from(items)) {
        if (item.kind === 'file') {
          const file = item.getAsFile();
          if (file && isSupportedImageFile(file)) {
            const ext = file.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
            const namedFile =
              file.name && file.name !== 'image.png'
                ? file
                : new File(
                    [file],
                    `clipboard-${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}.${ext}`,
                    { type: file.type || 'image/png' },
                  );
            pastedFiles.push(namedFile);
          }
        }
      }

      if (pastedFiles.length > 0) {
        e.preventDefault();
        void handleAddFiles(pastedFiles, 'paste');
      }
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleAddFiles]);

  // Keyboard shortcuts: Cmd/Ctrl + Enter to extract, Escape to close lightbox
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        if (images.length > 0 && !isStreaming && !settingsOpen) {
          e.preventDefault();
          void handleExtract();
        }
      } else if (e.key === 'Escape' && lightboxImage) {
        setLightboxImage(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleExtract, images.length, isStreaming, lightboxImage, settingsOpen]);

  const handleStop = () => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setStatusMessage('');
  };

  const activeModeForCopy = activeHistoryMeta?.mode ?? prefs.mode;
  const activeModelForCopy = activeHistoryMeta?.model ?? stats?.model ?? prefs.model;
  const activeImageCountForCopy =
    activeHistoryMeta?.imageCount ?? Math.max(1, images.length);
  const activeFocusForCopy = activeHistoryMeta?.extraFocus ?? extraFocus;

  const promptReadyText = useMemo(() => {
    if (!markdown.trim()) return '';
    return formatPromptReadyText({
      markdown,
      mode: activeModeForCopy,
      model: activeModelForCopy,
      imageCount: activeImageCountForCopy,
      extraFocus: activeFocusForCopy,
    });
  }, [
    activeFocusForCopy,
    activeImageCountForCopy,
    activeModeForCopy,
    activeModelForCopy,
    markdown,
  ]);

  const handleCopy = async (kind: 'prompt' | 'raw') => {
    const text = kind === 'prompt' ? promptReadyText : markdown;
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKind(kind);
      setTimeout(() => setCopiedKind(null), 1800);
    } catch {
      setErrorBanner({ message: 'Browser blocked clipboard access. Select text manually.' });
    }
  };

  const handleSelectHistory = (item: HistoryItem) => {
    if (isStreaming) handleStop();
    setActiveHistoryId(item.id);
    setActiveHistoryMeta(item);
    setMarkdown(item.markdown);
    setStats(item.stats);
    setErrorBanner(null);
    setThoughtTrace('');
    updatePrefs({ mode: item.mode, model: item.model });
    setExtraFocus(item.extraFocus || '');
  };

  const handleDeleteHistory = (id: string) => {
    setHistory((prev) => saveHistory(prev.filter((item) => item.id !== id)));
    if (activeHistoryId === id) {
      setActiveHistoryId(null);
      setActiveHistoryMeta(null);
    }
  };

  const handleClearHistory = () => {
    setHistory(saveHistory([]));
    setActiveHistoryId(null);
    setActiveHistoryMeta(null);
  };

  const currentModelMeta =
    MODELS.find((m) => m.id === prefs.model) || MODELS[0];

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#090b10] text-slate-100">
      {/* Top Navigation / Control Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-800/80 bg-[#0b0e15]/95 px-4 backdrop-blur-md">
        <div className="flex items-center gap-2.5">
          {!prefs.sidebarOpen && (
            <button
              type="button"
              onClick={() => updatePrefs({ sidebarOpen: true })}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#0d111a] px-2.5 py-1.5 text-xs text-slate-300 transition hover:border-slate-700 hover:text-white"
              title="Open session history"
            >
              <PanelLeftOpen className="h-3.5 w-3.5 text-sky-400" />
              <span className="hidden sm:inline">History</span>
              {history.length > 0 && (
                <span className="rounded bg-slate-800 px-1 font-mono text-[10px] text-slate-400">
                  {history.length}
                </span>
              )}
            </button>
          )}

          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 to-indigo-500 text-slate-950 shadow-[0_0_20px_rgba(56,189,248,0.28)]">
              <ScanEye className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold tracking-tight text-white">
                  VisionBridge
                </h1>
                <span className="hidden rounded-full border border-sky-500/25 bg-sky-500/10 px-2 py-0.5 font-mono text-[10px] text-sky-300 md:inline-block">
                  {typeof window !== 'undefined' ? window.location.host : 'localhost:3000'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Header Controls */}
        <div className="flex items-center gap-2">
          {/* Model Selector Dropdown */}
          <div className="relative flex items-center">
            <select
              aria-label="Gemini Model"
              value={prefs.model}
              onChange={(e) => updatePrefs({ model: e.target.value as ModelId })}
              title={currentModelMeta.description}
              className="appearance-none rounded-xl border border-slate-800 bg-[#0d111a] py-1.5 pl-3 pr-8 text-xs font-medium text-slate-100 outline-none transition hover:border-slate-700 focus:border-sky-500/60"
            >
              {MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} ({m.tierLabel})
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-slate-400" />
          </div>

          <span
            className={`hidden rounded-lg border px-2 py-1 font-mono text-[10.5px] lg:inline-flex ${
              currentModelMeta.freeTier
                ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
                : 'border-indigo-500/25 bg-indigo-500/10 text-indigo-300'
            }`}
            title={currentModelMeta.description}
          >
            {currentModelMeta.freeTier ? 'Free Tier' : 'Paid Tier'}
          </span>

          {/* API Key / Settings Trigger */}
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
              hasConfiguredKey
                ? 'border-slate-800 bg-[#0d111a] text-slate-200 hover:border-slate-700 hover:bg-slate-800/70'
                : 'border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                hasConfiguredKey ? 'bg-emerald-400' : 'animate-pulse bg-amber-400'
              }`}
            />
            <KeyRound className="h-3.5 w-3.5 hidden sm:block" />
            <span>{hasConfiguredKey ? 'Settings' : 'Add API Key'}</span>
            <Settings className="h-3.5 w-3.5 text-slate-400 hidden md:block" />
          </button>
        </div>
      </header>

      {/* Main Layout */}
      <div className="flex min-h-0 flex-1">
        <HistorySidebar
          isOpen={prefs.sidebarOpen}
          items={history}
          activeId={activeHistoryId}
          onToggle={() => updatePrefs({ sidebarOpen: false })}
          onSelect={handleSelectHistory}
          onDelete={handleDeleteHistory}
          onClearAll={handleClearHistory}
        />

        {/* Split-Screen Workspace */}
        <main className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12">
          {/* Left Pane: Input & Extraction Config */}
          <section className="flex min-h-0 flex-col border-b border-slate-800/80 bg-[#090b10] lg:col-span-5 lg:border-b-0 lg:border-r">
            <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
              <ImageQueue
                images={images}
                isProcessingFiles={isProcessingFiles}
                onAddFiles={handleAddFiles}
                onRemoveImage={(id) =>
                  setImages((prev) => prev.filter((item) => item.id !== id))
                }
                onClearAll={() => setImages([])}
                onInspectImage={setLightboxImage}
              />

              <ModeSelector
                mode={prefs.mode}
                extraFocus={extraFocus}
                mediaResolution={prefs.mediaResolution}
                thinkingLevel={prefs.thinkingLevel}
                onChangeMode={(mode) => updatePrefs({ mode })}
                onChangeExtraFocus={setExtraFocus}
                onChangeMediaResolution={(mediaResolution) =>
                  updatePrefs({ mediaResolution })
                }
                onChangeThinkingLevel={(thinkingLevel) =>
                  updatePrefs({ thinkingLevel })
                }
              />
            </div>

            {/* Sticky Action Bar */}
            <div className="shrink-0 border-t border-slate-800/80 bg-[#0b0e15]/90 px-4 py-3 sm:px-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  role="switch"
                  aria-checked={prefs.autoExtract}
                  onClick={() => updatePrefs({ autoExtract: !prefs.autoExtract })}
                  className="inline-flex items-center gap-2 rounded-lg py-1 text-left transition hover:text-slate-100"
                  title="Automatically start extraction immediately when pasting (⌘V) or dropping a single image"
                >
                  <span
                    className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full border transition-colors ${
                      prefs.autoExtract
                        ? 'border-sky-400/60 bg-sky-500/30'
                        : 'border-slate-700 bg-slate-800'
                    }`}
                  >
                    <span
                      className={`inline-block h-2.5 w-2.5 rounded-full transition-transform ${
                        prefs.autoExtract
                          ? 'translate-x-3.5 bg-sky-300'
                          : 'translate-x-0.5 bg-slate-400'
                      }`}
                    />
                  </span>
                  <span className="text-[11px] font-medium text-slate-300">
                    Auto-extract on paste / drop
                  </span>
                </button>

                {isStreaming ? (
                  <button
                    type="button"
                    onClick={handleStop}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 px-5 py-2.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25 sm:w-auto"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                    <span>Stop Generation</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleExtract()}
                    disabled={images.length === 0 || isProcessingFiles}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-400 to-cyan-300 px-5 py-2.5 text-xs font-bold text-slate-950 shadow-[0_0_24px_rgba(56,189,248,0.22)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none sm:w-auto"
                  >
                    {markdown && images.length > 0 ? (
                      <RefreshCw className="h-3.5 w-3.5" />
                    ) : (
                      <Play className="h-3.5 w-3.5 fill-current" />
                    )}
                    <span>
                      {markdown && images.length > 0
                        ? 'Re-Extract Context'
                        : 'Extract Context'}
                    </span>
                    <kbd className="hidden rounded bg-slate-950/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold sm:inline-block">
                      ⌘↩
                    </kbd>
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Right Pane: Output & Copy Handoff */}
          <section className="flex min-h-0 flex-col bg-[#080a0f] lg:col-span-7">
            {/* Output Toolbar */}
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-[#0b0e15]/80 px-4 py-2.5 sm:px-5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopy('prompt')}
                  disabled={!markdown.trim()}
                  className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                    copiedKind === 'prompt'
                      ? 'bg-emerald-500 text-slate-950 shadow-[0_0_20px_rgba(16,185,129,0.3)]'
                      : 'bg-sky-500 text-slate-950 shadow-[0_0_20px_rgba(56,189,248,0.2)] hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none'
                  }`}
                >
                  {copiedKind === 'prompt' ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      <span>Copied Prompt-Ready Text!</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Copy Prompt-Ready Text</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void handleCopy('raw')}
                  disabled={!markdown.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#0d111a] px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {copiedKind === 'raw' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span className="text-emerald-300">Copied Raw</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-slate-400" />
                      <span>Copy Raw Markdown</span>
                    </>
                  )}
                </button>
              </div>

              {/* Rendered vs Raw Toggle */}
              <div className="flex items-center rounded-lg border border-slate-800 bg-[#090b10] p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('rendered')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                    viewMode === 'rendered'
                      ? 'bg-slate-800 text-slate-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Eye className="h-3 w-3" />
                  Rendered
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('raw')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                    viewMode === 'raw'
                      ? 'bg-slate-800 text-slate-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Code className="h-3 w-3" />
                  Raw MD
                </button>
              </div>
            </div>

            {/* Telemetry Bar */}
            {(stats || isStreaming || activeHistoryMeta) && (
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800/60 bg-[#090b10] px-4 py-1.5 font-mono text-[11px] text-slate-400 sm:px-5">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1.5 text-sky-300">
                    <Layers className="h-3 w-3" />
                    {activeModeForCopy in MODE_MAP
                      ? MODE_MAP[activeModeForCopy].shortLabel
                      : activeModeForCopy}
                  </span>
                  <span>·</span>
                  <span className="text-slate-300">{activeModelForCopy}</span>
                  {statusMessage && (
                    <>
                      <span>·</span>
                      <span className="animate-pulse text-sky-400">{statusMessage}</span>
                    </>
                  )}
                </div>

                {stats && (
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-1 text-slate-300">
                      <Timer className="h-3 w-3 text-emerald-400" />
                      {(stats.latencyMs / 1000).toFixed(2)}s
                      {stats.firstTokenMs !== null && (
                        <span className="text-slate-500">
                          (TTFT {(stats.firstTokenMs / 1000).toFixed(2)}s)
                        </span>
                      )}
                    </span>
                    {stats.usage && (
                      <span className="text-slate-400">
                        {stats.usage.inputTokens.toLocaleString()} in ·{' '}
                        {stats.usage.outputTokens.toLocaleString()} out
                        {stats.usage.thoughtTokens > 0
                          ? ` · ${stats.usage.thoughtTokens.toLocaleString()} think`
                          : ''}{' '}
                        ·{' '}
                        <span className="text-slate-200">
                          {stats.usage.totalTokens.toLocaleString()} total
                        </span>
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Output Scroll Area */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              {errorBanner && (
                <div className="mb-4 flex flex-wrap items-start justify-between gap-3 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3.5 text-xs text-rose-200">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                    <span className="leading-relaxed">{errorBanner.message}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {(errorBanner.code === 'MISSING_API_KEY' ||
                      errorBanner.code === 'INVALID_API_KEY') && (
                      <button
                        type="button"
                        onClick={() => setSettingsOpen(true)}
                        className="rounded-lg bg-rose-500/20 px-2.5 py-1 font-medium text-rose-100 transition hover:bg-rose-500/30"
                      >
                        Open Settings
                      </button>
                    )}
                    {(errorBanner.code === 'SERVICE_UNAVAILABLE' ||
                      errorBanner.code === 'RATE_LIMIT' ||
                      errorBanner.code === 'MODEL_UNAVAILABLE') && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleExtract()}
                          className="rounded-lg bg-slate-800 px-2.5 py-1 font-medium text-slate-100 transition hover:bg-slate-700"
                        >
                          Retry
                        </button>
                        {!currentModelMeta.freeTier && (
                          <button
                            type="button"
                            onClick={() => {
                              updatePrefs({ model: DEFAULT_MODEL_ID });
                              void startExtraction(images, DEFAULT_MODEL_ID);
                            }}
                            className="rounded-lg bg-sky-500/20 px-2.5 py-1 font-medium text-sky-200 transition hover:bg-sky-500/30"
                          >
                            Switch to Gemini 4 Hydrogen (Free)
                          </button>
                        )}
                        {prefs.model !== 'gemini-3.5-flash-lite' && (
                          <button
                            type="button"
                            onClick={() => {
                              updatePrefs({ model: 'gemini-3.5-flash-lite' });
                              void startExtraction(images, 'gemini-3.5-flash-lite');
                            }}
                            className="rounded-lg bg-emerald-500/20 px-2.5 py-1 font-medium text-emerald-200 transition hover:bg-emerald-500/30"
                          >
                            Run with Flash-Lite (Free)
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* Optional Collapsible Reasoning Trace */}
              {thoughtTrace && (
                <div className="mb-4 rounded-xl border border-slate-800/80 bg-[#0b0e15]">
                  <button
                    type="button"
                    onClick={() => setShowThoughts((v) => !v)}
                    className="flex w-full items-center justify-between px-3.5 py-2 text-left text-[11px] font-medium text-slate-400 transition hover:text-slate-200"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <ChevronRight
                        className={`h-3.5 w-3.5 transition-transform ${
                          showThoughts ? 'rotate-90' : ''
                        }`}
                      />
                      Reasoning Summary
                    </span>
                    <span className="font-mono text-[10px] text-slate-500">
                      {thoughtTrace.length} chars
                    </span>
                  </button>
                  {showThoughts && (
                    <div className="border-t border-slate-800/80 px-3.5 py-2.5 font-mono text-[11px] leading-relaxed text-slate-400 whitespace-pre-wrap">
                      {thoughtTrace}
                    </div>
                  )}
                </div>
              )}

              {/* Streaming Skeleton before first delta arrives */}
              {isStreaming && !markdown ? (
                <div className="space-y-4 py-2">
                  <div className="flex items-center gap-2 text-xs text-sky-300">
                    <span className="h-2 w-2 animate-ping rounded-full bg-sky-400" />
                    <span>{statusMessage || 'Analyzing image with Gemini...'}</span>
                  </div>
                  <div className="space-y-3 rounded-2xl border border-slate-800/80 bg-[#0b0e15] p-5">
                    <div className="skeleton-line h-5 w-48 rounded-md" />
                    <div className="skeleton-line h-3.5 w-full rounded" />
                    <div className="skeleton-line h-3.5 w-11/12 rounded" />
                    <div className="skeleton-line h-3.5 w-4/5 rounded" />
                    <div className="pt-2" />
                    <div className="skeleton-line h-4 w-36 rounded-md" />
                    <div className="skeleton-line h-24 w-full rounded-xl" />
                    <div className="skeleton-line h-3.5 w-5/6 rounded" />
                    <div className="skeleton-line h-3.5 w-2/3 rounded" />
                  </div>
                </div>
              ) : markdown ? (
                <MarkdownOutput
                  markdown={markdown}
                  viewMode={viewMode}
                  isStreaming={isStreaming}
                />
              ) : (
                /* Empty Onboarding State */
                <div className="flex h-full min-h-[340px] flex-col items-center justify-center px-4 text-center">
                  <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-800 bg-[#0d111a] text-sky-400 shadow-inner">
                    <ScanEye className="h-6 w-6" />
                  </div>
                  <h2 className="text-base font-semibold text-slate-100">
                    Lossless Vision-to-Text Handoff
                  </h2>
                  <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-400">
                    Extract every word, stack trace, LaTeX equation, or UI layout token into
                    clean Markdown ready for any text-only LLM.
                  </p>

                  <div className="mt-6 grid w-full max-w-lg grid-cols-1 gap-2.5 text-left sm:grid-cols-3">
                    <div className="rounded-xl border border-slate-800/90 bg-[#0b0e15] p-3">
                      <div className="font-mono text-[10px] font-semibold uppercase text-sky-400">
                        1. Capture
                      </div>
                      <p className="mt-1 text-[11px] text-slate-300">
                        Screenshot on macOS with <span className="font-mono">⌘⌃⇧4</span> and press{' '}
                        <span className="font-mono">⌘V</span> anywhere.
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-800/90 bg-[#0b0e15] p-3">
                      <div className="font-mono text-[10px] font-semibold uppercase text-indigo-400">
                        2. Extract
                      </div>
                      <p className="mt-1 text-[11px] text-slate-300">
                        Choose a preset &amp; press <span className="font-mono">⌘↩</span> to stream
                        via Gemini 4 Hydrogen.
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-800/90 bg-[#0b0e15] p-3">
                      <div className="font-mono text-[10px] font-semibold uppercase text-emerald-400">
                        3. Handoff
                      </div>
                      <p className="mt-1 text-[11px] text-slate-300">
                        Click <strong>Copy Prompt-Ready Text</strong> and paste directly into ChatGPT.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>
        </main>
      </div>

      {/* Settings Modal */}
      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        keyStatus={keyStatus}
        localApiKey={localApiKey}
        compressionPreset={prefs.compressionPreset}
        onChangeCompressionPreset={(compressionPreset) =>
          updatePrefs({ compressionPreset })
        }
        onSaveLocalApiKey={(key) => {
          saveLocalApiKey(key);
          setLocalApiKey(key);
        }}
        onRefreshKeyStatus={refreshKeyStatus}
      />

      {/* Image Lightbox Modal */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="relative max-h-[90vh] max-w-5xl overflow-hidden rounded-2xl border border-slate-800 bg-[#090b10] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5">
              <span className="truncate text-xs font-medium text-slate-200">
                {lightboxImage.name} ({lightboxImage.width}×{lightboxImage.height})
              </span>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex max-h-[82vh] items-center justify-center overflow-auto p-3">
              <img
                src={lightboxImage.previewUrl}
                alt={lightboxImage.name}
                className="max-h-[78vh] w-auto rounded-lg object-contain"
              />
            </div>
          </div>
        </div>
      )}

      {/* Subtle Toast */}
      {toastMessage && (
        <div className="pointer-events-none fixed bottom-4 right-4 z-50 rounded-xl border border-slate-700/80 bg-[#111623]/95 px-3.5 py-2 text-xs font-medium text-slate-100 shadow-xl backdrop-blur">
          {toastMessage}
        </div>
      )}
    </div>
  );
}

export default App;
