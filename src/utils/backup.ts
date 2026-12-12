import { db } from '../db';
import type { CircleRecord, EventMapImage, EventRecord, OshinagakiImage } from '../types';

interface BackupImageMeta {
  id: string;
  circleId: string;
  eventId: string;
  mimeType: string;
  width: number;
  height: number;
  byteSize?: number;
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

function validateManifest(raw: unknown, mode: 'replace' | 'merge'): BackupManifest {
  if (!raw || typeof raw !== 'object') {
    throw new Error('バックアップの manifest.json の形式が不正です。');
  }
  const m = raw as Partial<BackupManifest>;
  if (m.version !== 1 && m.version !== 2) {
    throw new Error('対応していないバックアップ形式です。');
  }
  if (!Array.isArray(m.events) || !Array.isArray(m.circles) || !Array.isArray(m.images)) {
    throw new Error('バックアップデータが破損しています（events / circles / images が不正）。');
  }
  if (mode === 'replace' && m.events.length === 0) {
    throw new Error('イベントが0件のバックアップでは丸ごと置換できません。');
  }
  for (const ev of m.events) {
    if (!ev || typeof ev.id !== 'string' || !ev.id) {
      throw new Error('バックアップ内のイベントデータにID欠損があります。');
    }
  }
  for (const c of m.circles) {
    if (!c || typeof c.id !== 'string' || !c.id || typeof c.eventId !== 'string') {
      throw new Error('バックアップ内のサークルデータにID欠損があります。');
    }
  }
  return m as BackupManifest;
}

export async function exportBackupZip(): Promise<Blob> {
  const [{ default: JSZip }, events, circles, images] = await Promise.all([
    import('jszip'),
    db.events.toArray(),
    db.circles.toArray(),
    db.images.toArray(),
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
      byteSize: img.byteSize ?? (img.fullBlob?.size ?? 0) + (img.thumbBlob?.size ?? 0),
      createdAt: img.createdAt,
    })),
    eventMaps: [],
  };

  zip.file('manifest.json', JSON.stringify(manifest, null, 2));

  const imgFolder = zip.folder('images');
  if (imgFolder) {
    for (const img of images) {
      imgFolder.file(`${img.id}_full`, img.fullBlob);
      imgFolder.file(`${img.id}_thumb`, img.thumbBlob);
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

  const restoredImages: OshinagakiImage[] = [];
  for (const meta of manifest.images) {
    if (!meta || typeof meta.id !== 'string') continue;
    const fullFile = zip.file(`images/${meta.id}_full`);
    const thumbFile = zip.file(`images/${meta.id}_thumb`);
    if (!fullFile || !thumbFile) continue;

    const fullBuf = await fullFile.async('arraybuffer');
    const thumbBuf = await thumbFile.async('arraybuffer');
    const fullBlob = new Blob([fullBuf], { type: meta.mimeType });
    const thumbBlob = new Blob([thumbBuf], { type: meta.mimeType });
    restoredImages.push({
      ...meta,
      fullBlob,
      thumbBlob,
      byteSize: fullBlob.size + thumbBlob.size,
    });
  }

  const restoredMaps: EventMapImage[] = [];
  for (const meta of Array.isArray(manifest.eventMaps) ? manifest.eventMaps : []) {
    if (!meta || typeof meta.id !== 'string') continue;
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
