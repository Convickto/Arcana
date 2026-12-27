import type { CardDef } from '../data/cards';
import { resolveAssetUrl } from '../utils/assets';

const blobUrlCache = new Map<string, string>();
const inflightCache = new Map<string, Promise<string>>();
const warmedElements = new Map<string, HTMLVideoElement>();

/**
 * Pure helper returning unique MP4 videoPath URLs for cards currently on either board or in hand.
 * Prioritizes board creatures first (most likely to attack next).
 */
export function collectMatchVideoPaths(
  boardCardIds: string[],
  handCardIds: string[],
  cardMap: Record<string, CardDef>
): string[] {
  const seen = new Set<string>();
  const paths: string[] = [];
  for (const id of [...boardCardIds, ...handCardIds]) {
    const vp = cardMap[id]?.videoPath;
    if (vp && !seen.has(vp)) {
      seen.add(vp);
      paths.push(vp);
    }
  }
  for (const id of boardCardIds) {
    const evolutions = cardMap[id]?.evolutions ?? [];
    for (const evoId of evolutions) {
      const evp = cardMap[evoId]?.evolutionVideoPath;
      if (evp && !seen.has(evp)) {
        seen.add(evp);
        paths.push(evp);
      }
    }
  }
  return paths;
}

/**
 * Returns the cached in-memory Blob URL for an MP4 if preloaded, otherwise the original path.
 */
export function getPreloadedVideoSrc(videoPath: string): string {
  return blobUrlCache.get(videoPath) ?? videoPath;
}

/**
 * Returns true if the MP4 has already been cached in memory as a Blob URL.
 */
export function isVideoPreloaded(videoPath: string): boolean {
  return blobUrlCache.has(videoPath);
}

/**
 * Fetches an MP4 once into a Blob URL and warms a muted hidden <video> element
 * so playback can begin instantly with zero network stall when an attack triggers.
 */
export function preloadVideo(videoPath: string): Promise<string> {
  if (!videoPath) return Promise.resolve('');
  const cached = blobUrlCache.get(videoPath);
  if (cached) return Promise.resolve(cached);

  const existing = inflightCache.get(videoPath);
  if (existing) return existing;

  if (typeof window === 'undefined' || typeof fetch !== 'function' || typeof URL?.createObjectURL !== 'function') {
    return Promise.resolve(videoPath);
  }

  const task = fetch(resolveAssetUrl(videoPath), { cache: 'force-cache' })
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.blob();
    })
    .then((blob) => {
      const objectUrl = URL.createObjectURL(blob);
      blobUrlCache.set(videoPath, objectUrl);
      warmHiddenVideoElement(videoPath, objectUrl);
      return objectUrl;
    })
    .catch(() => videoPath)
    .finally(() => {
      inflightCache.delete(videoPath);
    });

  inflightCache.set(videoPath, task);
  return task;
}

function warmHiddenVideoElement(originalPath: string, objectUrl: string): void {
  if (typeof document === 'undefined' || warmedElements.has(originalPath)) return;
  try {
    const el = document.createElement('video');
    el.muted = true;
    el.playsInline = true;
    el.preload = 'auto';
    el.src = objectUrl;
    el.load();
    warmedElements.set(originalPath, el);
  } catch {
    // Ignore in constrained browser contexts
  }
}

/**
 * Preloads a batch of MP4 paths quietly in the background without blocking UI.
 */
export function preloadVideoUrls(paths: string[]): void {
  for (const path of paths) {
    if (path && !blobUrlCache.has(path) && !inflightCache.has(path)) {
      void preloadVideo(path);
    }
  }
}

/**
 * Test helper to clear the internal cache state.
 */
export function __resetVideoPreloadCacheForTest(): void {
  blobUrlCache.clear();
  inflightCache.clear();
  warmedElements.clear();
}
