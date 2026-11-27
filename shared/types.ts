export type ExtractionModeId = 'general' | 'code' | 'math' | 'ui';

export type ModelId =
  | 'gemini-4-hydrogen'
  | 'gemini-3.5-flash-lite'
  | 'gemini-4-argon'
  | 'gemini-4-carbon';

export type MediaResolution = 'medium' | 'high' | 'ultra_high';

export type ThinkingLevel = 'low' | 'medium' | 'high';

export type ImageCompressionPreset = 'high_ocr' | 'balanced' | 'original';

export interface ExtractionModeMeta {
  id: ExtractionModeId;
  label: string;
  shortLabel: string;
  description: string;
  focusSuggestions: string[];
}

export interface ModelMeta {
  id: ModelId;
  label: string;
  tierLabel: string;
  freeTier: boolean;
  description: string;
  replaces?: string;
}

export interface ImagePayload {
  id: string;
  name: string;
  mimeType: string;
  dataBase64: string;
  width: number;
  height: number;
  originalSizeBytes: number;
  processedSizeBytes: number;
}

export interface ExtractionRequest {
  images: ImagePayload[];
  mode: ExtractionModeId;
  model: ModelId;
  extraFocus?: string;
  mediaResolution?: MediaResolution;
  thinkingLevel?: ThinkingLevel;
}

export interface ExtractionUsage {
  inputTokens: number;
  outputTokens: number;
  thoughtTokens: number;
  totalTokens: number;
}

export interface ExtractionStats {
  model: ModelId;
  latencyMs: number;
  firstTokenMs: number | null;
  usage: ExtractionUsage | null;
}

export interface HistoryThumbnail {
  name: string;
  dataUrl: string;
  width: number;
  height: number;
}

export interface HistoryItem {
  id: string;
  createdAt: number;
  mode: ExtractionModeId;
  model: ModelId;
  extraFocus: string;
  imageCount: number;
  thumbnails: HistoryThumbnail[];
  markdown: string;
  stats: ExtractionStats | null;
}

export interface KeyStatusResponse {
  hasEnvKey: boolean;
  maskedEnvKey: string | null;
  envFilePath: string;
}

export type ExtractSSEEvent =
  | { type: 'status'; stage: 'connecting' | 'thinking' | 'streaming'; message: string }
  | { type: 'thought'; text: string }
  | { type: 'delta'; text: string }
  | { type: 'done'; stats: ExtractionStats }
  | { type: 'error'; message: string; code?: string };
