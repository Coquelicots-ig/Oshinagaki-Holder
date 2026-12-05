import JSZip from 'jszip';
import { db } from '../db';
import type { CircleRecord, EventMapImage, EventRecord, OshinagakiImage } from '../types';

interface BackupImageMeta {
  id: string;
  circleId: string;
  eventId: string;
  mimeType: string;
  width: number;
  height: number;
  createdAt: number;
}

interface BackupMapMeta {
  id: string;
  eventId: string;
  name: string;
  mimeType: string;
  width: number;
  height: number;
  createdAt: number;
}

interface BackupManifest {
  version: 1 | 2;
  exportedAt: number;
  events: EventRecord[];
  circles: CircleRecord[];
  images: BackupImageMeta[];
  eventMaps?: BackupMapMeta[];
}

export async function exportBackupZip(): Promise<Blob> {
  const [events, circles, images, eventMaps] = await Promise.all([
    db.events.toArray(),
    db.circles.toArray(),
    db.images.toArray(),
    db.eventMaps.toArray(),
  ]);

  const zip = new JSZip();
  const manifest: BackupManifest = {
    version: 2,
    exportedAt: Date.now(),
    events,
    circles,
    images: images.map((img) => ({
      id: img.id,
      circleId: img.circleId,
      eventId: img.eventId,
      mimeType: img.mimeType,
      width: img.width,
      height: img.height,
      createdAt: img.createdAt,
    })),
    eventMaps: eventMaps.map((m) => ({
      id: m.id,
      eventId: m.eventId,
      name: m.name,
      mimeType: m.mimeType,
      width: m.width,
      height: m.height,
      createdAt: m.createdAt,
    })),
  };

  zip.file('manifest.json', JSON.stringify(manifest, null, 2));

  const imgFolder = zip.folder('images');
  if (imgFolder) {
    for (const img of images) {
      imgFolder.file(`${img.id}_full`, img.fullBlob);
      imgFolder.file(`${img.id}_thumb`, img.thumbBlob);
    }
  }

  const mapFolder = zip.folder('maps');
  if (mapFolder) {
    for (const m of eventMaps) {
      mapFolder.file(m.id, m.blob);
    }
  }

  return zip.generateAsync({ type: 'blob' });
}

export async function restoreBackupZip(
  file: Blob,
  mode: 'replace' | 'merge' = 'replace'
): Promise<{
  eventsCount: number;
  circlesCount: number;
  imagesCount: number;
  mapsCount: number;
}> {
  const zip = await JSZip.loadAsync(file);
  const manifestFile = zip.file('manifest.json');
  if (!manifestFile) {
    throw new Error('バックアップファイルに manifest.json が見つかりません。');
  }

  const manifest: BackupManifest = JSON.parse(await manifestFile.async('string'));
  if (manifest.version !== 1 && manifest.version !== 2) {
    throw new Error('対応していないバックアップ形式です。');
  }

  const restoredImages: OshinagakiImage[] = [];
  for (const meta of manifest.images) {
    const fullFile = zip.file(`images/${meta.id}_full`);
    const thumbFile = zip.file(`images/${meta.id}_thumb`);
    if (!fullFile || !thumbFile) continue;

    const fullBuf = await fullFile.async('arraybuffer');
    const thumbBuf = await thumbFile.async('arraybuffer');
    restoredImages.push({
      ...meta,
      fullBlob: new Blob([fullBuf], { type: meta.mimeType }),
      thumbBlob: new Blob([thumbBuf], { type: meta.mimeType }),
    });
  }

  const restoredMaps: EventMapImage[] = [];
  for (const meta of manifest.eventMaps ?? []) {
    const mapFile = zip.file(`maps/${meta.id}`);
    if (!mapFile) continue;
    const buf = await mapFile.async('arraybuffer');
    restoredMaps.push({
      ...meta,
      blob: new Blob([buf], { type: meta.mimeType }),
    });
  }

  await db.transaction('rw', db.events, db.circles, db.images, db.eventMaps, async () => {
    if (mode === 'replace') {
      await db.eventMaps.clear();
      await db.images.clear();
      await db.circles.clear();
      await db.events.clear();
    }
    if (manifest.events.length > 0) await db.events.bulkPut(manifest.events);
    if (manifest.circles.length > 0) await db.circles.bulkPut(manifest.circles);
    if (restoredImages.length > 0) await db.images.bulkPut(restoredImages);
    if (restoredMaps.length > 0) await db.eventMaps.bulkPut(restoredMaps);
  });

  return {
    eventsCount: manifest.events.length,
    circlesCount: manifest.circles.length,
    imagesCount: restoredImages.length,
    mapsCount: restoredMaps.length,
  };
}
