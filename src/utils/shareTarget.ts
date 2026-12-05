export const SHARE_CACHE_NAME = 'oshinagaki-share-target-v1';

export interface IncomingSharePayload {
  title: string;
  text: string;
  url: string;
  files: File[];
  source: 'web-share-target' | 'query';
}

interface StoredShareMeta {
  title?: string;
  text?: string;
  url?: string;
  files?: Array<{ key: string; name: string; type: string }>;
}

function cleanShareQueryParams(): void {
  const url = new URL(window.location.href);
  const keys = ['shared', 'shareUrl', 'shareText', 'shareTitle', 'url', 'text', 'title'];
  let changed = false;
  for (const key of keys) {
    if (url.searchParams.has(key)) {
      url.searchParams.delete(key);
      changed = true;
    }
  }
  if (changed) {
    window.history.replaceState({}, '', url.pathname + url.search + url.hash);
  }
}

/**
 * Consumes either:
 * 1) A POST payload cached by the Service Worker Web Share Target (`?shared=1`), or
 * 2) Direct query parameters (`?shareUrl=...&shareText=...&shareTitle=...`) used by iOS Shortcuts.
 */
export async function consumePendingShare(): Promise<IncomingSharePayload | null> {
  const params = new URLSearchParams(window.location.search);

  // 1. Android Web Share Target (POST -> SW Cache -> ?shared=1)
  if (params.get('shared') === '1' && 'caches' in window) {
    cleanShareQueryParams();
    try {
      const cache = await caches.open(SHARE_CACHE_NAME);
      const metaRes = await cache.match('/__share_meta');
      if (!metaRes) {
        await caches.delete(SHARE_CACHE_NAME);
        return null;
      }
      const meta = (await metaRes.json()) as StoredShareMeta;
      const files: File[] = [];
      for (const f of meta.files ?? []) {
        const fileRes = await cache.match(f.key);
        if (!fileRes) continue;
        const blob = await fileRes.blob();
        files.push(new File([blob], f.name || 'shared.jpg', { type: f.type || blob.type || 'image/jpeg' }));
      }
      await caches.delete(SHARE_CACHE_NAME);
      if (!meta.title && !meta.text && !meta.url && files.length === 0) {
        return null;
      }
      return {
        title: (meta.title ?? '').trim(),
        text: (meta.text ?? '').trim(),
        url: (meta.url ?? '').trim(),
        files,
        source: 'web-share-target',
      };
    } catch {
      return null;
    }
  }

  // 2. iOS Shortcut / direct query handoff
  const shareUrl = (params.get('shareUrl') ?? params.get('url') ?? '').trim();
  const shareText = (params.get('shareText') ?? params.get('text') ?? '').trim();
  const shareTitle = (params.get('shareTitle') ?? params.get('title') ?? '').trim();

  if (shareUrl || shareText || shareTitle) {
    cleanShareQueryParams();
    return {
      title: shareTitle,
      text: shareText,
      url: shareUrl,
      files: [],
      source: 'query',
    };
  }

  return null;
}
