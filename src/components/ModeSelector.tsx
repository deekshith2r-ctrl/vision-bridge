import { Code2, Eye, LayoutTemplate, Sigma, Sparkles } from 'lucide-react';
import type { ExtractionModeId, MediaResolution, ThinkingLevel } from '../../shared/types.ts';
import { EXTRACTION_MODES, MODE_MAP } from '../../shared/presets.ts';

interface ModeSelectorProps {
  mode: ExtractionModeId;
  extraFocus: string;
  mediaResolution: MediaResolution;
  thinkingLevel: ThinkingLevel;
  onChangeMode: (mode: ExtractionModeId) => void;
  onChangeExtraFocus: (value: string) => void;
  onChangeMediaResolution: (res: MediaResolution) => void;
  onChangeThinkingLevel: (level: ThinkingLevel) => void;
}

const MODE_ICONS: Record<ExtractionModeId, React.ComponentType<{ className?: string }>> = {
  general: Eye,
  code: Code2,
  math: Sigma,
  ui: LayoutTemplate,
};

export function ModeSelector({
  mode,
  extraFocus,
  mediaResolution,
  thinkingLevel,
  onChangeMode,
  onChangeExtraFocus,
  onChangeMediaResolution,
  onChangeThinkingLevel,
}: ModeSelectorProps) {
  const activeMode = MODE_MAP[mode];

  return (
    <div className="space-y-4">
      {/* Mode Presets */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Extraction Mode Preset
          </span>
          <span className="text-[11px] text-slate-500">
            Switch before or after upload
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {EXTRACTION_MODES.map((item) => {
            const Icon = MODE_ICONS[item.id];
            const isSelected = item.id === mode;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeMode(item.id)}
                className={`flex flex-col items-start rounded-xl border p-3 text-left transition-all ${
                  isSelected
                    ? 'border-sky-500/60 bg-sky-500/10 shadow-[0_0_0_1px_rgba(56,189,248,0.2)]'
                    : 'border-slate-800/90 bg-[#0d111a]/75 hover:border-slate-700 hover:bg-[#111623]'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div
                      className={`flex h-6 w-6 items-center justify-center rounded-md ${
                        isSelected
                          ? 'bg-sky-500/20 text-sky-300'
                          : 'bg-slate-800/80 text-slate-400'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </div>
                    <span
                      className={`text-xs font-semibold ${
                        isSelected ? 'text-slate-50' : 'text-slate-200'
                      }`}
                    >
                      {item.label}
                    </span>
                  </div>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">
                  {item.description}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Extra Focus */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label
            htmlFor="extra-focus-input"
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400"
          >
            <Sparkles className="h-3 w-3 text-sky-400" />
            Extra Focus (Optional)
          </label>
          {extraFocus && (
            <button
              type="button"
              onClick={() => onChangeExtraFocus('')}
              className="text-[11px] text-slate-500 transition hover:text-slate-300"
            >
              Clear
            </button>
          )}
        </div>
        <input
          id="extra-focus-input"
          type="text"
          value={extraFocus}
          onChange={(e) => onChangeExtraFocus(e.target.value)}
          placeholder='e.g. "Focus on the red error box at the bottom"'
          className="w-full rounded-xl border border-slate-800 bg-[#0d111a] px-3.5 py-2.5 text-xs text-slate-100 placeholder-slate-500 outline-none transition focus:border-sky-500/60 focus:ring-1 focus:ring-sky-500/35"
        />
        <div className="flex flex-wrap gap-1.5">
          {activeMode.focusSuggestions.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => onChangeExtraFocus(chip)}
              className="rounded-lg border border-slate-800/90 bg-[#0d111a]/70 px-2 py-1 text-[10.5px] text-slate-400 transition hover:border-sky-500/40 hover:text-sky-300"
            >
              + {chip}
            </button>
          ))}
        </div>
      </div>

      {/* Fine-tuning Vision & Thinking Controls */}
      <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-slate-800/80 bg-[#0d111a]/60 p-3 sm:grid-cols-2">
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[10.5px] font-medium text-slate-400">
              Vision Resolution
            </span>
            <span className="font-mono text-[10px] text-slate-500">
              {mediaResolution}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#090b10] p-1">
            {(
              [
                { id: 'medium', label: 'Med' },
                { id: 'high', label: 'High' },
                { id: 'ultra_high', label: 'Ultra' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeMediaResolution(opt.id)}
                className={`rounded-md py-1 text-[11px] font-medium transition ${
                  mediaResolution === opt.id
                    ? 'bg-sky-500/20 text-sky-300 shadow-xs'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[10.5px] font-medium text-slate-400">
              Thinking Depth
            </span>
            <span className="font-mono text-[10px] text-slate-500">
              {thinkingLevel}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#090b10] p-1">
            {(
              [
                { id: 'low', label: 'Fast' },
                { id: 'medium', label: 'Balanced' },
                { id: 'high', label: 'Deep' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeThinkingLevel(opt.id)}
                className={`rounded-md py-1 text-[11px] font-medium transition ${
                  thinkingLevel === opt.id
                    ? 'bg-indigo-500/20 text-indigo-300 shadow-xs'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
