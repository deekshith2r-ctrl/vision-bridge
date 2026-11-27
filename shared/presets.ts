import type { ExtractionModeId, ExtractionModeMeta, ModelMeta } from './types.ts';

export const EXTRACTION_MODES: ExtractionModeMeta[] = [
  {
    id: 'general',
    label: 'Extreme General Detail',
    shortLabel: 'General Detail',
    description:
      'Exhaustive spatial breakdown, colors, every visible word verbatim, charts, tables, and implied context.',
    focusSuggestions: [
      'Transcribe all tiny footer & badge text verbatim',
      'Focus on the main chart values & trend',
      'Describe spatial relationships & exact labels',
    ],
  },
  {
    id: 'code',
    label: 'Code, Terminal & Error Debugger',
    shortLabel: 'Code & Debug',
    description:
      'Character-for-character transcription of code, file paths, line numbers, CLI output, and stack traces.',
    focusSuggestions: [
      'Focus on the red error box at the bottom',
      'Extract exact file paths, line numbers & stack trace',
      'Transcribe terminal commands and env/config values',
    ],
  },
  {
    id: 'math',
    label: 'Math, Equations & Diagrams',
    shortLabel: 'Math & Diagrams',
    description:
      'Clean LaTeX equations ($...$ / $$...$$), circuit & engineering topology, axes, and step-by-step structure.',
    focusSuggestions: [
      'Convert all handwritten equations to clean LaTeX',
      'Map every node, arrow, and label in the diagram',
      'Extract graph axes, units, and boundary conditions',
    ],
  },
  {
    id: 'ui',
    label: 'UI / Design Spec',
    shortLabel: 'UI / Design Spec',
    description:
      'Exact layout hierarchy, typography, spacing, hex colors, and component inventory for LLM recreation.',
    focusSuggestions: [
      'Specify exact Tailwind/CSS layout & grid proportions',
      'Extract hex color palette, typography & spacing',
      'Document interactive states and component hierarchy',
    ],
  },
];

export const MODE_MAP: Record<ExtractionModeId, ExtractionModeMeta> = Object.fromEntries(
  EXTRACTION_MODES.map((m) => [m.id, m]),
) as Record<ExtractionModeId, ExtractionModeMeta>;

export const MODELS: ModelMeta[] = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    tierLabel: 'Free Tier · Default',
    freeTier: true,
    replaces: 'gemini-2.5-flash',
    description:
      'Ultra-fast 1M multimodal vision & balanced reasoning. Free-tier successor to deprecated gemini-2.5-flash.',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    tierLabel: 'Free Tier · Fastest',
    freeTier: true,
    description: 'Lowest-latency free-tier model for rapid OCR and straightforward screenshots.',
  },
  {
    id: 'gemini-4-argon',
    label: 'Gemini 4 Argon',
    tierLabel: 'Paid Tier · Pro Reasoning',
    freeTier: false,
    replaces: 'gemini-2.5-pro',
    description:
      'Efficient frontier reasoning for dense multi-pane codebases, complex charts, and architecture diagrams.',
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon',
    tierLabel: 'Paid Tier · Max Depth',
    freeTier: false,
    replaces: 'gemini-2.5-pro',
    description:
      'Maximum reasoning depth for intricate math proofs, schematics, and multi-image debugging.',
  },
];

export const DEFAULT_MODEL_ID = 'gemini-4-hydrogen';

export function formatPromptReadyText(params: {
  markdown: string;
  mode: ExtractionModeId;
  model: string;
  imageCount: number;
  extraFocus?: string;
}): string {
  const modeLabel = MODE_MAP[params.mode]?.label ?? params.mode;
  const headerParts = [
    'Image Context Extracted via VisionBridge',
    `Mode: ${modeLabel}`,
    `Images: ${params.imageCount}`,
    `Model: ${params.model}`,
  ];
  if (params.extraFocus?.trim()) {
    headerParts.push(`Focus: ${params.extraFocus.trim()}`);
  }
  const header = `[${headerParts.join(' | ')}]`;
  return `${header}\n\n${params.markdown.trim()}\n\n[End of Extracted Image Context]`;
}
