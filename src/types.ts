export type OshinagakiStatus = 'has_menu' | 'waiting' | 'none';
export type Priority = 'high' | 'medium' | 'low';
export type AssigneeType = 'self' | 'errand';
export type SortMode = 'space' | 'priority' | 'updated' | 'name';

export interface EventRecord {
  id: string;
  name: string;
  days: string[];
  /** Event-specific area/hall list. undefined = Comiket default; [] = no area (single-hall event). */
  areas?: string[];
  createdAt: number;
}

export interface CircleRecord {
  id: string;
  eventId: string;
  name: string;
  author: string;
  day: string;
  area: string;
  block: string;
  space: string;
  oshinagakiStatus: OshinagakiStatus;
  priority: Priority;
  collected: boolean;
  hasMailOrder?: boolean;
  assigneeType: AssigneeType;
  assigneeNote: string;
  budget: number;
  spent: number;
  memo: string;
  sourceUrl: string;
  snsUrl: string;
  imageIds: string[];
  mapId?: string;
  mapX?: number; // 0..100 (%)
  mapY?: number; // 0..100 (%)
  createdAt: number;
  updatedAt: number;
}

export interface OshinagakiImage {
  id: string;
  circleId: string;
  eventId: string;
  fullBlob: Blob;
  thumbBlob: Blob;
  mimeType: string;
  width: number;
  height: number;
  createdAt: number;
}

export interface EventMapImage {
  id: string;
  eventId: string;
  name: string;
  blob: Blob;
  mimeType: string;
  width: number;
  height: number;
  createdAt: number;
}

export interface FilterState {
  day: string; // 'all' | '1日目' | ...
  area: string; // 'all' | '東' | '西' | '南' | '企業' | 'other'
  oshinagaki: 'all' | OshinagakiStatus;
  collected: 'all' | 'uncollected' | 'collected';
  priority: 'all' | Priority;
  mailOrder: 'all' | 'yes';
  assignee: 'all' | AssigneeType;
  query: string;
  sort: SortMode;
}

export const DEFAULT_FILTER: FilterState = {
  day: 'all',
  area: 'all',
  oshinagaki: 'all',
  collected: 'all',
  priority: 'all',
  mailOrder: 'all',
  assignee: 'all',
  query: '',
  sort: 'space',
};
