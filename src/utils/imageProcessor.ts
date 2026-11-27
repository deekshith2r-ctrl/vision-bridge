import type { ImageCompressionPreset, ImagePayload } from '../../shared/types.ts';

export interface ProcessedImage extends ImagePayload {
  previewUrl: string;
  thumbnailUrl: string;
  originalWidth: number;
  originalHeight: number;
}

const SUPPORTED_EXT_RE = /\.(png|jpe?g|webp|heic|heif)$/i;
const HEIC_EXT_RE = /\.(heic|heif)$/i;

export function isSupportedImageFile(file: File): boolean {
  const type = file.type.toLowerCase();
  if (
    type === 'image/png' ||
    type === 'image/jpeg' ||
    type === 'image/jpg' ||
    type === 'image/webp' ||
    type === 'image/heic' ||
    type === 'image/heif'
  ) {
    return true;
  }
  return SUPPORTED_EXT_RE.test(file.name);
}

function isHeicFile(file: File): boolean {
  const type = file.type.toLowerCase();
  return type === 'image/heic' || type === 'image/heif' || HEIC_EXT_RE.test(file.name);
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to read file bytes'));
    reader.readAsDataURL(blob);
  });
}

function loadBitmap(blob: Blob): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; dispose: () => void }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth,
        height: img.naturalHeight,
        draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
        dispose: () => URL.revokeObjectURL(url),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Browser could not decode image'));
    };
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Canvas encoding failed'));
      },
      mimeType,
      quality,
    );
  });
}

function createThumbnailDataUrl(
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  srcW: number,
  srcH: number,
): string {
  const maxThumb = 168;
  const scale = Math.min(1, maxThumb / Math.max(srcW, srcH));
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  draw(ctx, w, h);
  return canvas.toDataURL('image/jpeg', 0.78);
}

function createFallbackHeicThumbnail(label: string): string {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 120;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.fillStyle = '#111622';
  ctx.fillRect(0, 0, 160, 120);
  ctx.strokeStyle = '#2b3448';
  ctx.lineWidth = 2;
  ctx.strokeRect(4, 4, 152, 112);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 16px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('HEIC', 80, 56);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillText(label.slice(0, 18), 80, 78);
  return canvas.toDataURL('image/jpeg', 0.8);
}

async function decodeHeicBlob(file: File): Promise<Blob | null> {
  try {
    const { default: heic2any } = await import('heic2any');
    const converted = await heic2any({
      blob: file,
      toType: 'image/png',
      quality: 0.94,
    });
    return Array.isArray(converted) ? converted[0] : converted;
  } catch {
    // Fallback to local macOS sips converter on Express server if available
    try {
      const rawBase64 = await blobToBase64(file);
      const resp = await fetch('/api/heic-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataBase64: rawBase64 }),
      });
      if (!resp.ok) return null;
      const json = (await resp.json()) as { ok: boolean; mimeType?: string; dataBase64?: string };
      if (!json.ok || !json.dataBase64) return null;
      const bin = atob(json.dataBase64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      return new Blob([bytes], { type: json.mimeType || 'image/jpeg' });
    } catch {
      return null;
    }
  }
}

export async function processImageFile(
  file: File,
  preset: ImageCompressionPreset = 'high_ocr',
): Promise<ProcessedImage> {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const rawName = file.name || `screenshot-${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}.png`;
  const originalSizeBytes = file.size;

  let workingBlob: Blob = file;
  let workingMime = file.type.toLowerCase();
  if (!workingMime || workingMime === 'image/jpg') {
    if (workingMime === 'image/jpg') workingMime = 'image/jpeg';
    else if (HEIC_EXT_RE.test(rawName)) workingMime = 'image/heic';
    else if (/\.webp$/i.test(rawName)) workingMime = 'image/webp';
    else if (/\.jpe?g$/i.test(rawName)) workingMime = 'image/jpeg';
    else workingMime = 'image/png';
  }

  if (isHeicFile(file)) {
    const converted = await decodeHeicBlob(file);
    if (converted) {
      workingBlob = converted;
      workingMime = converted.type || 'image/jpeg';
    } else {
      // Send native image/heic straight to Gemini if browser + local preview converter failed
      const dataBase64 = await blobToBase64(file);
      const thumb = createFallbackHeicThumbnail(rawName);
      return {
        id,
        name: rawName,
        mimeType: 'image/heic',
        dataBase64,
        previewUrl: thumb,
        thumbnailUrl: thumb,
        width: 0,
        height: 0,
        originalWidth: 0,
        originalHeight: 0,
        originalSizeBytes,
        processedSizeBytes: file.size,
      };
    }
  }

  const bitmap = await loadBitmap(workingBlob);
  try {
    const origW = bitmap.width;
    const origH = bitmap.height;
    const thumbnailUrl = createThumbnailDataUrl(bitmap.draw, origW, origH);

    const maxEdgeLimit = preset === 'high_ocr' ? 2400 : preset === 'balanced' ? 1600 : Infinity;
    const maxByteTarget = preset === 'high_ocr' ? 3.5 * 1024 * 1024 : preset === 'balanced' ? 1.5 * 1024 * 1024 : Infinity;

    const longestEdge = Math.max(origW, origH);
    const needsResize = longestEdge > maxEdgeLimit;
    const needsCompress = workingBlob.size > maxByteTarget;

    if (preset === 'original' || (!needsResize && !needsCompress)) {
      const dataBase64 = await blobToBase64(workingBlob);
      const previewUrl = `data:${workingMime};base64,${dataBase64}`;
      return {
        id,
        name: rawName,
        mimeType: workingMime,
        dataBase64,
        previewUrl,
        thumbnailUrl,
        width: origW,
        height: origH,
        originalWidth: origW,
        originalHeight: origH,
        originalSizeBytes,
        processedSizeBytes: workingBlob.size,
      };
    }

    const scale = needsResize ? maxEdgeLimit / longestEdge : 1;
    const targetW = Math.max(1, Math.round(origW * scale));
    const targetH = Math.max(1, Math.round(origH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to acquire 2D canvas context');
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    bitmap.draw(ctx, targetW, targetH);

    // Preserve crisp text edges: WebP 0.94 for PNG/WebP screenshots; JPEG 0.91 for photos
    let targetMime = workingMime === 'image/jpeg' ? 'image/jpeg' : 'image/webp';
    let quality = preset === 'high_ocr' ? (targetMime === 'image/jpeg' ? 0.92 : 0.94) : 0.86;

    let outBlob = await canvasToBlob(canvas, targetMime, quality);
    if (!outBlob.type) {
      // Safari fallback if image/webp encoding isn't supported
      targetMime = workingMime === 'image/png' ? 'image/png' : 'image/jpeg';
      outBlob = await canvasToBlob(canvas, targetMime, quality);
    }

    // If PNG stayed too large (> 4MB), drop to high-quality JPEG
    if (outBlob.size > 4 * 1024 * 1024 && targetMime === 'image/png') {
      targetMime = 'image/jpeg';
      quality = 0.92;
      outBlob = await canvasToBlob(canvas, targetMime, quality);
    }

    // If we didn't save bytes and didn't resize, keep original crisp buffer
    const finalBlob = !needsResize && outBlob.size >= workingBlob.size ? workingBlob : outBlob;
    const finalMime = finalBlob === workingBlob ? workingMime : targetMime;
    const dataBase64 = await blobToBase64(finalBlob);
    const previewUrl = `data:${finalMime};base64,${dataBase64}`;

    return {
      id,
      name: rawName,
      mimeType: finalMime,
      dataBase64,
      previewUrl,
      thumbnailUrl,
      width: targetW,
      height: targetH,
      originalWidth: origW,
      originalHeight: origH,
      originalSizeBytes,
      processedSizeBytes: finalBlob.size,
    };
  } finally {
    bitmap.dispose();
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function toPayload(images: ProcessedImage[]): ImagePayload[] {
  return images.map((img) => ({
    id: img.id,
    name: img.name,
    mimeType: img.mimeType,
    dataBase64: img.dataBase64,
    width: img.width,
    height: img.height,
    originalSizeBytes: img.originalSizeBytes,
    processedSizeBytes: img.processedSizeBytes,
  }));
}
