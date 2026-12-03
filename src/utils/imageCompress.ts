export interface CompressedImageResult {
  fullBlob: Blob;
  thumbBlob: Blob;
  mimeType: string;
  width: number;
  height: number;
}

function loadImageElement(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

function renderResizedBlob(
  img: HTMLImageElement,
  maxSide: number,
  quality: number,
  preferredMime: string
): Promise<{ blob: Blob; width: number; height: number; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      reject(new Error('Canvas context unavailable'));
      return;
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);

    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve({ blob, width, height, mimeType: blob.type || preferredMime });
        } else {
          canvas.toBlob(
            (fallback) => {
              if (!fallback) {
                reject(new Error('Failed to encode image'));
                return;
              }
              resolve({ blob: fallback, width, height, mimeType: 'image/jpeg' });
            },
            'image/jpeg',
            quality
          );
        }
      },
      preferredMime,
      quality
    );
  });
}

/**
 * Compresses an uploaded oshinagaki image into:
 * - fullBlob: max 2000px (crisp text readability when zoomed)
 * - thumbBlob: max 440px (fast 60fps grid rendering)
 */
export async function compressOshinagakiImage(file: Blob): Promise<CompressedImageResult> {
  const img = await loadImageElement(file);
  const full = await renderResizedBlob(img, 2000, 0.85, 'image/webp');
  const thumb = await renderResizedBlob(img, 440, 0.78, 'image/webp');

  return {
    fullBlob: full.blob,
    thumbBlob: thumb.blob,
    mimeType: full.mimeType,
    width: full.width,
    height: full.height,
  };
}

/**
 * Compresses a venue map image keeping high resolution (max 4096px)
 * so tiny booth numbers remain crisp when zoomed in.
 */
export async function compressMapImage(
  file: Blob
): Promise<{ blob: Blob; mimeType: string; width: number; height: number }> {
  const img = await loadImageElement(file);
  return renderResizedBlob(img, 4096, 0.88, 'image/webp');
}
