import type { CardDef } from '../data/cards';
import { resolveAssetUrl } from '../utils/assets';

export const MAX_BLOB_CACHE = 16;
export const MAX_WARMED_ELEMENTS = 4;

const blobUrlCache = new Map<string, string>();
const inflightCache = new Map<string, Promise<string>>();
const warmedElements = new Map<string, HTMLVideoElement>();

function touchEntry<T>(map: Map<string, T>, key: string, value: T): void {
  map.delete(key);
  map.set(key, value);
}

function releaseVideoElement(el: HTMLVideoElement): void {
  try {
    el.pause();
    el.removeAttribute('src');
    el.load();
  } catch {
    // Ignore in constrained browser contexts
  }
}

function revokeBlobUrl(url: string): void {
  if (typeof URL?.revokeObjectURL === 'function' && url.startsWith('blob:')) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore revoke errors
    }
  }
}

function setBlobCacheEntry(videoPath: string, objectUrl: string): void {
  const previous = blobUrlCache.get(videoPath);
  if (previous && previous !== objectUrl) {
    revokeBlobUrl(previous);
  }
  touchEntry(blobUrlCache, videoPath, objectUrl);

  while (blobUrlCache.size > MAX_BLOB_CACHE) {
    const oldestKey = blobUrlCache.keys().next().value as string | undefined;
    if (!oldestKey) break;
    const oldestUrl = blobUrlCache.get(oldestKey);
    blobUrlCache.delete(oldestKey);
    const warmed = warmedElements.get(oldestKey);
    if (warmed) {
      warmedElements.delete(oldestKey);
      releaseVideoElement(warmed);
    }
    if (oldestUrl) revokeBlobUrl(oldestUrl);
  }
}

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
      const evoCard = cardMap[evoId];
      const variantVp = evoCard?.evolutionVideoVariants?.[id]?.videoPath;
      if (variantVp && !seen.has(variantVp)) {
        seen.add(variantVp);
        paths.push(variantVp);
      }
      const evp = evoCard?.evolutionVideoPath;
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
  const cached = blobUrlCache.get(videoPath);
  if (!cached) return videoPath;
  touchEntry(blobUrlCache, videoPath, cached);
  return cached;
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
  if (cached) {
    touchEntry(blobUrlCache, videoPath, cached);
    const warmed = warmedElements.get(videoPath);
    if (warmed) touchEntry(warmedElements, videoPath, warmed);
    return Promise.resolve(cached);
  }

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
      setBlobCacheEntry(videoPath, objectUrl);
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
  if (typeof document === 'undefined') return;
  const existing = warmedElements.get(originalPath);
  if (existing) {
    touchEntry(warmedElements, originalPath, existing);
    return;
  }
  try {
    while (warmedElements.size >= MAX_WARMED_ELEMENTS) {
      const oldestKey = warmedElements.keys().next().value as string | undefined;
      if (!oldestKey) break;
      const oldestEl = warmedElements.get(oldestKey);
      warmedElements.delete(oldestKey);
      if (oldestEl) releaseVideoElement(oldestEl);
    }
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
 * Test helper to populate the blob cache directly for LRU eviction tests.
 */
export function __seedVideoBlobForTest(videoPath: string, objectUrl: string): void {
  setBlobCacheEntry(videoPath, objectUrl);
}

/**
 * Test helper returning current cache sizes.
 */
export function __getVideoPreloadStatsForTest(): { blobCount: number; warmedCount: number; inflightCount: number } {
  return {
    blobCount: blobUrlCache.size,
    warmedCount: warmedElements.size,
    inflightCount: inflightCache.size
  };
}

/**
 * Test helper to clear the internal cache state.
 */
export function __resetVideoPreloadCacheForTest(): void {
  for (const el of warmedElements.values()) {
    releaseVideoElement(el);
  }
  warmedElements.clear();
  for (const url of blobUrlCache.values()) {
    revokeBlobUrl(url);
  }
  blobUrlCache.clear();
  inflightCache.clear();
}
