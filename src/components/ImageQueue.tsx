import {
  ClipboardPaste,
  FileImage,
  Loader2,
  Maximize2,
  Plus,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import type { ProcessedImage } from '../utils/imageProcessor.ts';
import { formatBytes } from '../utils/imageProcessor.ts';

export type AddFilesSource = 'drop' | 'file_picker' | 'paste';

interface ImageQueueProps {
  images: ProcessedImage[];
  isProcessingFiles: boolean;
  onAddFiles: (files: File[], source: AddFilesSource) => void;
  onRemoveImage: (id: string) => void;
  onClearAll: () => void;
  onInspectImage: (image: ProcessedImage) => void;
}

const GEMINI_INLINE_BYTE_LIMIT = 19 * 1024 * 1024; // Leave headroom under 20MB inline cap

export function ImageQueue({
  images,
  isProcessingFiles,
  onAddFiles,
  onRemoveImage,
  onClearAll,
  onInspectImage,
}: ImageQueueProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const totalBytes = images.reduce((sum, img) => sum + img.processedSizeBytes, 0);
  const payloadPct = Math.min(100, Math.round((totalBytes / GEMINI_INLINE_BYTE_LIMIT) * 100));

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length > 0) {
      onAddFiles(files, 'drop');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 0) {
      onAddFiles(files, 'file_picker');
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-3">
      <input
        ref={inputRef}
        type="file"
        multiple
        accept="image/png,image/jpeg,image/webp,image/heic,image/heif,.png,.jpg,.jpeg,.webp,.heic,.heif"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Drop / Paste Zone */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(false);
        }}
        onDrop={handleDrop}
        className={`group relative cursor-pointer overflow-hidden rounded-2xl border border-dashed transition-all ${
          images.length === 0 ? 'px-5 py-7' : 'px-4 py-3.5'
        } ${
          isDragging
            ? 'border-sky-400 bg-sky-500/10 shadow-[0_0_0_4px_rgba(56,189,248,0.12)]'
            : 'border-slate-700/80 bg-[#0d111a]/70 hover:border-sky-500/50 hover:bg-[#101624]'
        }`}
      >
        <div className="flex flex-col items-center text-center">
          {images.length === 0 ? (
            <>
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-900/90 text-sky-400 shadow-inner transition group-hover:scale-105 group-hover:border-sky-500/40">
                {isProcessingFiles ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <UploadCloud className="h-5 w-5" />
                )}
              </div>
              <p className="text-sm font-medium text-slate-100">
                Drop screenshots, paste with{' '}
                <kbd className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-sky-300">
                  ⌘V
                </kbd>{' '}
                or click to browse
              </p>
              <p className="mt-1.5 text-xs text-slate-400">
                macOS tip: press{' '}
                <kbd className="rounded border border-slate-800 bg-slate-900 px-1 font-mono text-[10px] text-slate-300">
                  ⌘⌃⇧4
                </kbd>{' '}
                then paste directly anywhere on this page
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
                {['PNG', 'JPG', 'WEBP', 'HEIC', 'Batch Multi-Image'].map((tag) => (
                  <span
                    key={tag}
                    className="rounded-md border border-slate-800 bg-[#090b10] px-2 py-0.5 font-mono text-[10px] text-slate-400"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </>
          ) : (
            <div className="flex w-full items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-left">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-900 text-sky-400">
                  {isProcessingFiles ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Plus className="h-4 w-4" />
                  )}
                </div>
                <div>
                  <div className="text-xs font-medium text-slate-200">
                    Add more images to batch
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Drop PNG/JPG/WEBP/HEIC or press <span className="font-mono text-sky-300">⌘V</span>
                  </div>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-300 transition group-hover:border-sky-500/40 group-hover:text-sky-300">
                <ClipboardPaste className="h-3 w-3" />
                Browse
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Queued Batch Cards */}
      {images.length > 0 && (
        <div className="rounded-2xl border border-slate-800/90 bg-[#0d111a]/75 p-3">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileImage className="h-3.5 w-3.5 text-sky-400" />
              <span className="text-xs font-semibold text-slate-200">
                {images.length === 1 ? '1 Image Queued' : `Batch Mode · ${images.length} Images`}
              </span>
              <span className="font-mono text-[11px] text-slate-400">
                ({formatBytes(totalBytes)})
              </span>
            </div>
            <div className="flex items-center gap-2">
              {totalBytes > 0 && (
                <div className="hidden items-center gap-1.5 sm:flex" title="Inline API payload budget">
                  <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all ${
                        payloadPct > 85 ? 'bg-amber-400' : 'bg-sky-400'
                      }`}
                      style={{ width: `${Math.max(4, payloadPct)}%` }}
                    />
                  </div>
                  <span className="font-mono text-[10px] text-slate-500">{payloadPct}%</span>
                </div>
              )}
              <button
                type="button"
                onClick={onClearAll}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-slate-400 transition hover:bg-rose-500/10 hover:text-rose-300"
              >
                <Trash2 className="h-3 w-3" />
                Clear
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {images.map((img, idx) => {
              const savedPct =
                img.originalSizeBytes > img.processedSizeBytes
                  ? Math.round(
                      ((img.originalSizeBytes - img.processedSizeBytes) /
                        img.originalSizeBytes) *
                        100,
                    )
                  : 0;

              return (
                <div
                  key={img.id}
                  className="group relative flex items-center gap-2.5 rounded-xl border border-slate-800 bg-[#090b10] p-2 transition hover:border-slate-700"
                >
                  <button
                    type="button"
                    onClick={() => onInspectImage(img)}
                    className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-slate-800 bg-slate-950"
                    title="Inspect full image"
                  >
                    <img
                      src={img.thumbnailUrl || img.previewUrl}
                      alt={img.name}
                      className="h-full w-full object-cover transition group-hover:scale-105"
                    />
                    <span className="absolute left-1 top-1 rounded bg-black/75 px-1 font-mono text-[9px] font-semibold text-sky-300">
                      #{idx + 1}
                    </span>
                    <span className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition group-hover:opacity-100">
                      <Maximize2 className="h-3.5 w-3.5 text-white" />
                    </span>
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-medium text-slate-200" title={img.name}>
                      {img.name}
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                      {img.width > 0 ? `${img.width}×${img.height}` : 'Native HEIC'} ·{' '}
                      {formatBytes(img.processedSizeBytes)}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      <span className="rounded bg-slate-800/90 px-1.5 py-0.5 font-mono text-[9px] uppercase text-slate-300">
                        {img.mimeType.replace('image/', '')}
                      </span>
                      {savedPct >= 5 && (
                        <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[9px] text-emerald-300">
                          -{savedPct}%
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onRemoveImage(img.id)}
                    className="self-start rounded-md p-1 text-slate-500 transition hover:bg-slate-800 hover:text-rose-400"
                    title="Remove image"
                    aria-label={`Remove ${img.name}`}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
