import {
  Check,
  Clock,
  Copy,
  History,
  Image as ImageIcon,
  PanelLeftClose,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import type { HistoryItem } from '../../shared/types.ts';
import { formatPromptReadyText, MODE_MAP } from '../../shared/presets.ts';

interface HistorySidebarProps {
  isOpen: boolean;
  items: HistoryItem[];
  activeId: string | null;
  onToggle: () => void;
  onSelect: (item: HistoryItem) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
}

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

export function HistorySidebar({
  isOpen,
  items,
  activeId,
  onToggle,
  onSelect,
  onDelete,
  onClearAll,
}: HistorySidebarProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleQuickCopy = async (e: React.MouseEvent, item: HistoryItem) => {
    e.stopPropagation();
    const text = formatPromptReadyText({
      markdown: item.markdown,
      mode: item.mode,
      model: item.model,
      imageCount: item.imageCount,
      extraFocus: item.extraFocus,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 1500);
    } catch {
      // Ignore clipboard error
    }
  };

  return (
    <aside className="flex h-full w-72 shrink-0 flex-col border-r border-slate-800/80 bg-[#0b0e15]">
      <div className="flex items-center justify-between border-b border-slate-800/80 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <History className="h-3.5 w-3.5 text-sky-400" />
          <span className="text-xs font-semibold tracking-wide text-slate-200">
            Session History
          </span>
          <span className="rounded-full bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
            {items.length}/15
          </span>
        </div>
        <div className="flex items-center gap-1">
          {items.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="rounded px-1.5 py-1 text-[11px] text-slate-500 transition hover:bg-rose-500/10 hover:text-rose-400"
              title="Clear all history"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={onToggle}
            className="rounded p-1 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
            title="Collapse sidebar"
          >
            <PanelLeftClose className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-800/90 px-4 py-10 text-center">
            <Clock className="mb-2 h-5 w-5 text-slate-600" />
            <p className="text-xs font-medium text-slate-400">No extractions yet</p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
              Your last 15 image descriptions are saved locally for instant re-copying.
            </p>
          </div>
        ) : (
          items.map((item) => {
            const isActive = item.id === activeId;
            const modeMeta = MODE_MAP[item.mode];
            const firstThumb = item.thumbnails[0]?.dataUrl;

            return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => onSelect(item)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelect(item);
                  }
                }}
                className={`group relative cursor-pointer rounded-xl border p-2.5 transition ${
                  isActive
                    ? 'border-sky-500/50 bg-sky-500/10'
                    : 'border-slate-800/80 bg-[#090b10]/80 hover:border-slate-700 hover:bg-[#0f1420]'
                }`}
              >
                <div className="flex gap-2.5">
                  <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-slate-800 bg-slate-900">
                    {firstThumb ? (
                      <img
                        src={firstThumb}
                        alt={item.thumbnails[0]?.name || 'History thumbnail'}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-slate-600">
                        <ImageIcon className="h-4 w-4" />
                      </div>
                    )}
                    {item.imageCount > 1 && (
                      <span className="absolute bottom-0.5 right-0.5 rounded bg-black/80 px-1 font-mono text-[9px] font-semibold text-sky-300">
                        ×{item.imageCount}
                      </span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-[11px] font-semibold text-sky-300">
                        {modeMeta?.shortLabel || item.mode}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-slate-500">
                        {formatRelativeTime(item.createdAt)}
                      </span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-slate-400">
                      {item.markdown.replace(/[#`*>\n]+/g, ' ').trim().slice(0, 110) ||
                        'Empty output'}
                    </p>
                  </div>
                </div>

                <div className="mt-2 flex items-center justify-between border-t border-slate-800/70 pt-1.5">
                  <span className="truncate font-mono text-[10px] text-slate-500">
                    {item.stats?.latencyMs
                      ? `${(item.stats.latencyMs / 1000).toFixed(2)}s`
                      : item.model}
                    {item.stats?.usage?.totalTokens
                      ? ` · ${item.stats.usage.totalTokens.toLocaleString()} tok`
                      : ''}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={(e) => handleQuickCopy(e, item)}
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-300 transition hover:bg-slate-800 hover:text-sky-300"
                      title="Copy prompt-ready text"
                    >
                      {copiedId === item.id ? (
                        <>
                          <Check className="h-2.5 w-2.5 text-emerald-400" />
                          <span className="text-emerald-400">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-2.5 w-2.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDelete(item.id);
                      }}
                      className="rounded p-0.5 text-slate-500 opacity-0 transition hover:text-rose-400 group-hover:opacity-100"
                      title="Remove from history"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
