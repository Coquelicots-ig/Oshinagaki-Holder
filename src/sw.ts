import { clientsClaim } from 'workbox-core';
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching';

interface SWManifestEntry {
  url: string;
  revision: string | null;
}

declare global {
  interface Window {
    __WB_MANIFEST: Array<SWManifestEntry | string>;
  }
}

interface SWGlobal {
  skipWaiting: () => Promise<void>;
  registration: { scope: string };
  addEventListener: (
    type: 'fetch',
    listener: (event: {
      request: Request;
      respondWith: (response: Promise<Response> | Response) => void;
    }) => void
  ) => void;
}

const sw = self as unknown as SWGlobal;

const SHARE_CACHE_NAME = 'oshinagaki-share-target-v1';

void sw.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

sw.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'POST' || !url.pathname.endsWith('/share-target')) {
    return;
  }

  event.respondWith(
    (async () => {
      try {
        const formData = await event.request.formData();
        const title = String(formData.get('title') ?? '');
        const text = String(formData.get('text') ?? '');
        const sharedUrl = String(formData.get('url') ?? '');
        const rawFiles = formData.getAll('images');
        const files = rawFiles.filter((item): item is File => item instanceof File && item.size > 0);

        await caches.delete(SHARE_CACHE_NAME);
        const cache = await caches.open(SHARE_CACHE_NAME);

        const fileMetas: Array<{ key: string; name: string; type: string }> = [];
        for (let i = 0; i < files.length; i += 1) {
          const file = files[i];
          const key = `/__share_file_${i}`;
          await cache.put(
            key,
            new Response(file, {
              headers: {
                'Content-Type': file.type || 'application/octet-stream',
              },
            })
          );
          fileMetas.push({
            key,
            name: file.name || `shared-${i + 1}.jpg`,
            type: file.type || 'image/jpeg',
          });
        }

        await cache.put(
          '/__share_meta',
          new Response(
            JSON.stringify({
              title,
              text,
              url: sharedUrl,
              files: fileMetas,
              receivedAt: Date.now(),
            }),
            {
              headers: { 'Content-Type': 'application/json' },
            }
          )
        );
      } catch {
        // Fallback: still redirect into the app so the user isn't stuck on a dead POST route
      }

      const redirectUrl = new URL('./?shared=1', sw.registration.scope).toString();
      return Response.redirect(redirectUrl, 303);
    })()
  );
});
