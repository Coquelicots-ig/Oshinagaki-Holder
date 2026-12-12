import type { CircleRecord, EventRecord } from '../types';

export interface BackupImageMeta {
  id: string;
  circleId: string;
  eventId: string;
  mimeType: string;
  width: number;
  height: number;
  byteSize?: number;
  createdAt: number;
}

export interface BackupManifest {
  version: 1 | 2;
  exportedAt: number;
  events: EventRecord[];
  circles: CircleRecord[];
  images: BackupImageMeta[];
}

export function validateManifest(raw: unknown, mode: 'replace' | 'merge'): BackupManifest {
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

  const normalizedEvents: EventRecord[] = m.events.map((ev) => {
    if (!ev || typeof ev.id !== 'string' || !ev.id) {
      throw new Error('バックアップ内のイベントデータにID欠損があります。');
    }
    return {
      id: ev.id,
      name: typeof ev.name === 'string' && ev.name.trim() ? ev.name : '無題のイベント',
      days: Array.isArray(ev.days) && ev.days.length > 0 ? ev.days.map(String) : ['1日目'],
      areas: Array.isArray(ev.areas) ? ev.areas.map(String) : ev.areas,
      createdAt: typeof ev.createdAt === 'number' ? ev.createdAt : Date.now(),
    };
  });

  const normalizedCircles: CircleRecord[] = m.circles.map((c) => {
    if (!c || typeof c.id !== 'string' || !c.id || typeof c.eventId !== 'string' || !c.eventId) {
      throw new Error('バックアップ内のサークルデータにID欠損があります。');
    }
    return {
      id: c.id,
      eventId: c.eventId,
      name: typeof c.name === 'string' ? c.name : '名称未設定',
      author: typeof c.author === 'string' ? c.author : '',
      day: typeof c.day === 'string' ? c.day : '1日目',
      area: typeof c.area === 'string' ? c.area : '',
      block: typeof c.block === 'string' ? c.block : '',
      space: typeof c.space === 'string' ? c.space : '',
      oshinagakiStatus:
        c.oshinagakiStatus === 'has_menu' ||
        c.oshinagakiStatus === 'waiting' ||
        c.oshinagakiStatus === 'none'
          ? c.oshinagakiStatus
          : 'waiting',
      priority:
        c.priority === 'high' || c.priority === 'medium' || c.priority === 'low'
          ? c.priority
          : 'medium',
      collected: Boolean(c.collected),
      hasMailOrder: Boolean(c.hasMailOrder),
      budget: typeof c.budget === 'number' && Number.isFinite(c.budget) ? c.budget : 0,
      memo: typeof c.memo === 'string' ? c.memo : '',
      sourceUrl: typeof c.sourceUrl === 'string' ? c.sourceUrl : '',
      snsUrl: typeof c.snsUrl === 'string' ? c.snsUrl : '',
      imageIds: Array.isArray(c.imageIds)
        ? c.imageIds.filter((id): id is string => typeof id === 'string')
        : [],
      createdAt: typeof c.createdAt === 'number' ? c.createdAt : Date.now(),
      updatedAt: typeof c.updatedAt === 'number' ? c.updatedAt : Date.now(),
    };
  });

  const normalizedImages: BackupImageMeta[] = m.images.map((img) => {
    if (
      !img ||
      typeof img.id !== 'string' ||
      !img.id ||
      typeof img.circleId !== 'string' ||
      !img.circleId ||
      typeof img.eventId !== 'string' ||
      !img.eventId
    ) {
      throw new Error('バックアップ内の画像メタデータにID欠損があります。');
    }
    return {
      id: img.id,
      circleId: img.circleId,
      eventId: img.eventId,
      mimeType: typeof img.mimeType === 'string' && img.mimeType ? img.mimeType : 'image/webp',
      width: typeof img.width === 'number' && Number.isFinite(img.width) ? img.width : 0,
      height: typeof img.height === 'number' && Number.isFinite(img.height) ? img.height : 0,
      byteSize:
        typeof img.byteSize === 'number' && Number.isFinite(img.byteSize)
          ? img.byteSize
          : undefined,
      createdAt: typeof img.createdAt === 'number' ? img.createdAt : Date.now(),
    };
  });

  return {
    version: m.version,
    exportedAt: typeof m.exportedAt === 'number' ? m.exportedAt : Date.now(),
    events: normalizedEvents,
    circles: normalizedCircles,
    images: normalizedImages,
  };
}
