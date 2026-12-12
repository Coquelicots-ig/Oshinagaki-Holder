import { db } from '../db';
import type { CircleRecord, OshinagakiImage } from '../types';
import {
  validateManifest,
  type BackupImageMeta,
  type BackupManifest,
} from './backupManifest';

export { validateManifest };

export async function exportBackupZip(): Promise<Blob> {
  const [{ default: JSZip }, events, circles] = await Promise.all([
    import('jszip'),
    db.events.toArray(),
    db.circles.toArray(),
  ]);

  const zip = new JSZip();
  const imgFolder = zip.folder('images');
  const imageMetas: BackupImageMeta[] = [];

  // Stream images via cursor to avoid holding all full Blobs in an array simultaneously
  await db.images.each((img) => {
    imageMetas.push({
      id: img.id,
      circleId: img.circleId,
      eventId: img.eventId,
      mimeType: img.mimeType,
      width: img.width,
      height: img.height,
      byteSize: img.byteSize ?? (img.fullBlob?.size ?? 0) + (img.thumbBlob?.size ?? 0),
      createdAt: img.createdAt,
    });
    if (imgFolder) {
      imgFolder.file(`${img.id}_full`, img.fullBlob);
      imgFolder.file(`${img.id}_thumb`, img.thumbBlob);
    }
  });

  const manifest: BackupManifest = {
    version: 2,
    exportedAt: Date.now(),
    events,
    circles,
    images: imageMetas,
  };

  zip.file('manifest.json', JSON.stringify(manifest, null, 2));
  return zip.generateAsync({ type: 'blob' });
}

const IMAGE_CHUNK_SIZE = 25;

export async function restoreBackupZip(
  file: Blob,
  mode: 'replace' | 'merge' = 'replace'
): Promise<{
  eventsCount: number;
  circlesCount: number;
  imagesCount: number;
}> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(file);
  const manifestFile = zip.file('manifest.json');
  if (!manifestFile) {
    throw new Error('バックアップファイルに manifest.json が見つかりません。');
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(await manifestFile.async('string'));
  } catch {
    throw new Error('manifest.json の解析に失敗しました。ファイルが破損しています。');
  }
  const manifest = validateManifest(parsedRaw, mode);

  // Determine which image IDs actually exist in the ZIP
  const validImageMetas = manifest.images.filter(
    (meta): meta is BackupImageMeta =>
      Boolean(
        meta &&
          typeof meta.id === 'string' &&
          zip.file(`images/${meta.id}_full`) !== null &&
          zip.file(`images/${meta.id}_thumb`) !== null
      )
  );
  const zipImageIdSet = new Set(validImageMetas.map((m) => m.id));

  if (mode === 'replace') {
    await db.transaction('rw', db.events, db.circles, db.images, db.eventMaps, async () => {
      await db.eventMaps.clear();
      await db.images.clear();
      await db.circles.clear();
      await db.events.clear();
    });
  }

  // Restore images in chunks to keep mobile peak memory low
  let restoredImagesCount = 0;
  for (let i = 0; i < validImageMetas.length; i += IMAGE_CHUNK_SIZE) {
    const slice = validImageMetas.slice(i, i + IMAGE_CHUNK_SIZE);
    const chunk: OshinagakiImage[] = [];
    for (const meta of slice) {
      const fullFile = zip.file(`images/${meta.id}_full`);
      const thumbFile = zip.file(`images/${meta.id}_thumb`);
      if (!fullFile || !thumbFile) continue;
      const [fullBuf, thumbBuf] = await Promise.all([
        fullFile.async('arraybuffer'),
        thumbFile.async('arraybuffer'),
      ]);
      const fullBlob = new Blob([fullBuf], { type: meta.mimeType });
      const thumbBlob = new Blob([thumbBuf], { type: meta.mimeType });
      chunk.push({
        ...meta,
        fullBlob,
        thumbBlob,
        byteSize: fullBlob.size + thumbBlob.size,
      });
    }
    if (chunk.length > 0) {
      await db.images.bulkPut(chunk);
      restoredImagesCount += chunk.length;
    }
  }

  // Restore events & circles; in merge mode preserve local images/memo/collected without orphaning images
  await db.transaction('rw', db.events, db.circles, async () => {
    if (manifest.events.length > 0) {
      await db.events.bulkPut(manifest.events);
    }

    if (mode === 'replace') {
      const cleanedCircles = manifest.circles.map((c) => {
        const validIds = c.imageIds.filter((id) => zipImageIdSet.has(id));
        return {
          ...c,
          imageIds: validIds,
          oshinagakiStatus:
            validIds.length === 0 && c.oshinagakiStatus === 'has_menu'
              ? 'waiting'
              : c.oshinagakiStatus,
        };
      });
      if (cleanedCircles.length > 0) {
        await db.circles.bulkPut(cleanedCircles);
      }
      return;
    }

    // Merge mode: combine imageIds (deduplicated) and memo, keep newer/collected safely
    const existingList = await db.circles.bulkGet(manifest.circles.map((c) => c.id));
    const mergedCircles: CircleRecord[] = manifest.circles.map((incoming, idx) => {
      const incomingValidIds = incoming.imageIds.filter((id) => zipImageIdSet.has(id));
      const existing = existingList[idx];
      if (!existing) {
        return {
          ...incoming,
          imageIds: incomingValidIds,
          oshinagakiStatus:
            incomingValidIds.length === 0 && incoming.oshinagakiStatus === 'has_menu'
              ? 'waiting'
              : incoming.oshinagakiStatus,
        };
      }

      const incomingIsNewer = incoming.updatedAt > existing.updatedAt;
      const mergedImageIds = Array.from(
        new Set(
          incomingIsNewer
            ? [...incomingValidIds, ...existing.imageIds]
            : [...existing.imageIds, ...incomingValidIds]
        )
      );
      const mergedMemo = !existing.memo
        ? incoming.memo
        : !incoming.memo || existing.memo.includes(incoming.memo)
          ? existing.memo
          : `${existing.memo}\n${incoming.memo}`;

      const primary = incomingIsNewer ? incoming : existing;
      const fallback = incomingIsNewer ? existing : incoming;
      return {
        ...primary,
        name: primary.name || fallback.name,
        author: primary.author || fallback.author,
        area: primary.area || fallback.area,
        block: primary.block || fallback.block,
        space: primary.space || fallback.space,
        sourceUrl: primary.sourceUrl || fallback.sourceUrl,
        snsUrl: primary.snsUrl || fallback.snsUrl,
        budget: primary.budget > 0 ? primary.budget : fallback.budget,
        collected: existing.collected || incoming.collected,
        hasMailOrder: Boolean(existing.hasMailOrder || incoming.hasMailOrder),
        memo: mergedMemo,
        imageIds: mergedImageIds,
        oshinagakiStatus:
          mergedImageIds.length === 0 && primary.oshinagakiStatus === 'has_menu'
            ? 'waiting'
            : primary.oshinagakiStatus,
        updatedAt: Math.max(existing.updatedAt, incoming.updatedAt),
      };
    });

    if (mergedCircles.length > 0) {
      await db.circles.bulkPut(mergedCircles);
    }
  });

  return {
    eventsCount: manifest.events.length,
    circlesCount: manifest.circles.length,
    imagesCount: restoredImagesCount,
  };
}
