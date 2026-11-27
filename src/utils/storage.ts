import type {
  ExtractionModeId,
  HistoryItem,
  ImageCompressionPreset,
  MediaResolution,
  ModelId,
  ThinkingLevel,
} from '../../shared/types.ts';
import { DEFAULT_MODEL_ID } from '../../shared/presets.ts';

const HISTORY_KEY = 'visionbridge.history.v1';
const API_KEY_STORAGE = 'visionbridge.local_api_key.v1';
const PREFS_KEY = 'visionbridge.prefs.v1';
export const MAX_HISTORY_ITEMS = 15;

export interface UserPrefs {
  mode: ExtractionModeId;
  model: ModelId;
  mediaResolution: MediaResolution;
  thinkingLevel: ThinkingLevel;
  compressionPreset: ImageCompressionPreset;
  sidebarOpen: boolean;
  autoExtract: boolean;
}

const DEFAULT_PREFS: UserPrefs = {
  mode: 'general',
  model: DEFAULT_MODEL_ID,
  mediaResolution: 'high',
  thinkingLevel: 'medium',
  compressionPreset: 'high_ocr',
  sidebarOpen: true,
  autoExtract: true,
};

export function loadPrefs(): UserPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<UserPrefs>;
    return { ...DEFAULT_PREFS, ...parsed };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePrefs(prefs: UserPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors on preferences
  }
}

export function loadLocalApiKey(): string {
  try {
    return localStorage.getItem(API_KEY_STORAGE) || '';
  } catch {
    return '';
  }
}

export function saveLocalApiKey(key: string): void {
  try {
    const trimmed = key.trim();
    if (trimmed) {
      localStorage.setItem(API_KEY_STORAGE, trimmed);
    } else {
      localStorage.removeItem(API_KEY_STORAGE);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function loadHistory(): HistoryItem[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as HistoryItem[]).slice(0, MAX_HISTORY_ITEMS) : [];
  } catch {
    return [];
  }
}

export function saveHistory(items: HistoryItem[]): HistoryItem[] {
  const capped = items.slice(0, MAX_HISTORY_ITEMS);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(capped));
    return capped;
  } catch {
    // Prune older thumbnails first if localStorage quota is tight
    let pruned = capped.map((item, idx) =>
      idx >= 5 ? { ...item, thumbnails: [] } : item,
    );
    while (pruned.length > 0) {
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(pruned));
        return pruned;
      } catch {
        pruned = pruned.slice(0, -1);
      }
    }
    return [];
  }
}
