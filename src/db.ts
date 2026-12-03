import Dexie, { type EntityTable } from 'dexie';
import type { CircleRecord, EventMapImage, EventRecord, OshinagakiImage } from './types';

class OshinagakiDB extends Dexie {
  events!: EntityTable<EventRecord, 'id'>;
  circles!: EntityTable<CircleRecord, 'id'>;
  images!: EntityTable<OshinagakiImage, 'id'>;
  eventMaps!: EntityTable<EventMapImage, 'id'>;

  constructor() {
    super('ComiketOshinagakiDB');
    this.version(1).stores({
      events: 'id, createdAt',
      circles: 'id, eventId, day, area, oshinagakiStatus, priority, collected, assigneeType, updatedAt',
      images: 'id, circleId, eventId, createdAt',
    });
    this.version(2).stores({
      events: 'id, createdAt',
      circles: 'id, eventId, day, area, oshinagakiStatus, priority, collected, assigneeType, updatedAt',
      images: 'id, circleId, eventId, createdAt',
      eventMaps: 'id, eventId, createdAt',
    });
  }
}

export const db = new OshinagakiDB();

export function createId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export const DEFAULT_COMIKET_AREAS = ['東', '西', '南', '企業'];

export interface EventPreset {
  id: string;
  label: string;
  placeholder: string;
  dayCount: 1 | 2 | 3 | 4;
  areas: string[];
}

export const EVENT_PRESETS: EventPreset[] = [
  {
    id: 'comiket',
    label: 'コミケ',
    placeholder: '例: C109',
    dayCount: 3,
    areas: ['東', '西', '南', '企業'],
  },
  {
    id: 'comitia',
    label: 'COMITIA',
    placeholder: '例: COMITIA155',
    dayCount: 1,
    areas: ['東1', '東2', '東3', '東4', '東5', '東6'],
  },
  {
    id: 'only',
    label: 'オンリー・単一会場',
    placeholder: '例: 例大祭 / 文学フリマ',
    dayCount: 1,
    areas: [],
  },
];

export function buildDaysArray(count: 1 | 2 | 3 | 4): string[] {
  return Array.from({ length: count }, (_, i) => `${i + 1}日目`);
}

export function getEventAreas(event: EventRecord | null | undefined): string[] {
  if (!event) return DEFAULT_COMIKET_AREAS;
  return event.areas !== undefined ? event.areas : DEFAULT_COMIKET_AREAS;
}

export async function ensureDefaultEvent(): Promise<EventRecord> {
  const existing = await db.events.orderBy('createdAt').reverse().toArray();
  if (existing.length > 0) {
    return existing[0];
  }
  const initial: EventRecord = {
    id: createId(),
    name: 'C108',
    days: buildDaysArray(3),
    areas: [...DEFAULT_COMIKET_AREAS],
    createdAt: Date.now(),
  };
  await db.events.add(initial);
  return initial;
}

export async function deleteCircleWithImages(circleId: string): Promise<void> {
  await db.transaction('rw', db.circles, db.images, async () => {
    await db.images.where('circleId').equals(circleId).delete();
    await db.circles.delete(circleId);
  });
}

export async function clearEventCircles(eventId: string): Promise<{
  deletedCircles: number;
  deletedImages: number;
  deletedMaps: number;
}> {
  return db.transaction('rw', db.circles, db.images, db.eventMaps, async () => {
    const deletedImages = await db.images.where('eventId').equals(eventId).delete();
    const deletedCircles = await db.circles.where('eventId').equals(eventId).delete();
    const deletedMaps = await db.eventMaps.where('eventId').equals(eventId).delete();
    return { deletedCircles, deletedImages, deletedMaps };
  });
}

export async function getEventStorageStats(eventId: string): Promise<{
  circlesCount: number;
  imagesCount: number;
  mapsCount: number;
  totalBytes: number;
}> {
  const [circlesCount, images, maps] = await Promise.all([
    db.circles.where('eventId').equals(eventId).count(),
    db.images.where('eventId').equals(eventId).toArray(),
    db.eventMaps.where('eventId').equals(eventId).toArray(),
  ]);
  const imagesBytes = images.reduce(
    (sum, img) => sum + (img.fullBlob?.size ?? 0) + (img.thumbBlob?.size ?? 0),
    0
  );
  const mapsBytes = maps.reduce((sum, m) => sum + (m.blob?.size ?? 0), 0);
  return {
    circlesCount,
    imagesCount: images.length,
    mapsCount: maps.length,
    totalBytes: imagesBytes + mapsBytes,
  };
}

export async function deleteEventWithData(eventId: string): Promise<void> {
  await db.transaction('rw', db.events, db.circles, db.images, db.eventMaps, async () => {
    await db.images.where('eventId').equals(eventId).delete();
    await db.circles.where('eventId').equals(eventId).delete();
    await db.eventMaps.where('eventId').equals(eventId).delete();
    await db.events.delete(eventId);
  });
}
